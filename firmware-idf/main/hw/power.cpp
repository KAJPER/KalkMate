// hw/power.cpp — auto-sleep OLED + ESP32 light sleep, watchdog VBAT
// Port 1:1 z src/power.h (opis faz uspienia — tam i w hw/power.h).
#include "hw/power.h"

#include "app/i18n_extra.h"     // kalkTrExtra — _powT dla jezykow 4..10
#include "app/settings.h"       // kalkSettings
#include "hw/battery.h"         // VBAT watchdog w trybie kalkulatora i w uspieniu
#include "hw/input.h"
#include "net/wifi_persist.h"   // wifiLoadSaved / wifiFastBegin / wifiStaOnLimited — reconnect po wybudzeniu
#include "ui/panic.h"
#include "ui/ui_kit.h"          // uiCenter / fonty UI (ekran niskiej baterii)

#include "kalk/core.h"
#include "kalk/display.h"
#include "kalk/wifi.h"

#include "esp_sleep.h"
#include "soc/rtc.h"

// TODO(platform): getCpuFrequencyMhz/setCpuFrequencyMhz nie ma w kalk/core.h —
// lokalny odpowiednik esp32-hal-cpu.c (Arduino 3.x) dla ESP32-S3: bez
// CONFIG_PM_ENABLE, systick z SYSTIMER (nie zalezy od CPU), APB zostaje 80 MHz
// dla 80/160/240 MHz (PLL), wiec nie trzeba rtc_clk_apb_freq_update ani
// przeliczania dzielnika ticka (TARGET_HAS_XTENSA_TICK = tylko ESP32/S2).
static uint32_t getCpuFrequencyMhz() {
    rtc_cpu_freq_config_t conf;
    rtc_clk_cpu_freq_get_config(&conf);
    return conf.freq_mhz;
}

static bool setCpuFrequencyMhz(uint32_t cpu_freq_mhz) {
    rtc_cpu_freq_config_t conf, cconf;
    rtc_clk_cpu_freq_get_config(&cconf);
    if (cconf.freq_mhz == cpu_freq_mhz) return true;
    if (!rtc_clk_cpu_freq_mhz_to_config(cpu_freq_mhz, &conf)) return false;
    // TODO(hw): sprawdzic na plytce, ze UART/USB-JTAG, I2C (Wire) i WiFi w modem
    // sleep dzialaja po zejsciu na 80 MHz (Arduino robilo to samo wywolanie).
    rtc_clk_cpu_freq_set_config_fast(&conf);
    return true;
}

static bool     _powerInhibit    = false;
U8G2*    _powerU8g2       = nullptr;
static bool     _powerCalcMode   = false;   // tryb kalkulatora: po wybudzeniu bez WiFi
static uint32_t _powerMinTimeout = 0;       // >0: ekran "do czytania" — dluzszy timeout snu

// Indeks 0-10 → czas w ms (zgodnie z kalkSettings.sleepMinutes)
static const uint32_t _PWR_SLEEP_TIMES_MS[] = {
    30000UL, 60000UL, 120000UL, 180000UL, 240000UL, 300000UL,
    600000UL, 900000UL, 1200000UL, 1500000UL, 1800000UL
};

// Co 80ms budzimy sie z light sleep i odpytujemy MCP23017 przez I2C.
// 80ms = 12.5 sondowan/s — opoznienie wejscia praktycznie niezauwazalne.
static const uint64_t _PWR_POLL_US = 80000ULL;

// "WiFi w uspieniu" (kalkSettings.wifiKeep 0..3) → jak dlugo trzymac
// polaczenie po zgaszeniu ekranu. UINT32_MAX = do wybudzenia.
static const uint32_t _PWR_WIFI_KEEP_MS[] = { 0, 15UL * 60000UL, 60UL * 60000UL, UINT32_MAX };
// Siec zniknela (np. hotspot wylaczony recznie) — po tym czasie przestajemy
// czekac na auto-reconnect i idziemy w zwykly light sleep.
static const uint32_t _PWR_WIFI_LOST_MS = 30000UL;

// Ustaw globalny pointer do OLED — wolane raz w main.cpp setup()
void powerSetU8g2(U8G2 *p) { _powerU8g2 = p; }

// Wylacz/wlacz auto-sleep w ramach biezacego ekranu (np. wyswietlanie
// dlugiej odpowiedzi AI gdzie user czyta dluzszy czas bez klikania)
void powerSetInhibit(bool b) {
    _powerInhibit = b;
    if (!b) inputActivityReset();
}

// Tryb kalkulatora (wolane z calculator.h przy wejsciu/wyjsciu z
// runCalculator). W trybie kalkulatora wybudzenie NIE wlacza WiFi —
// kalkulator go nie potrzebuje, a radio to ~80mA i peak pradu (brownout).
void powerSetCalculatorMode(bool on) { _powerCalcMode = on; }

// Minimalny czas bezczynnosci przed snem dla ekranow "do czytania"
// (notatki, sprawdziany) — zamiast trwalej blokady snu (powerSetInhibit),
// ktora przy zapomnianym urzadzeniu rozladowywala baterie. 0 = wylacz.
// Efektywny timeout = max(ustawienie uzytkownika, ms).
void powerSetMinTimeout(uint32_t ms) {
    _powerMinTimeout = ms;
    inputActivityReset();
}

// =====================================================================
//  VBAT watchdog (PCB v4). main.cpp ma _vbatWatchdogLoop(), ale dziala on
//  tylko w loop() menu AI — w trybie kalkulatora (gdzie urzadzenie spedza
//  wiekszosc czasu) i w petli uspienia nikt nie sprawdzal baterii, a
//  brownout detector jest wylaczony w setup(). Tu: co _PWR_VBAT_CHECK_MS,
//  przy 2 kolejnych odczytach < BATTERY_SHUTDOWN_MV -> bezpieczne wylaczenie
//  (ta sama sekwencja co w main.cpp: OLED off -> boost off -> deep sleep).
// =====================================================================
#define _PWR_VBAT_CHECK_MS    30000UL
#define _PWR_VBAT_CONFIRM_MS  6000UL    // > BATTERY_CACHE_MS, zeby drugi odczyt byl swiezy
static uint32_t _powerVbatLast     = 0;
static uint8_t  _powerVbatLowCount = 0;

// 0=PL, 1=EN, 2=DE, 3=CS (bez diakrytykow); 4..10 -> i18n_extra.h po tekscie EN
static const char* _powT(const char* pl, const char* en, const char* de, const char* cs) {
    if (kalkSettings.language >= KALK_TR_EXTRA_FIRST) return kalkTrExtra(en, kalkSettings.language);
    switch (kalkSettings.language) {
        case 0:  return pl;
        case 2:  return de;
        case 3:  return cs;
        default: return en;
    }
}

// Ekran "niska bateria" (wspolny: wylaczenie krytyczne tutaj + ekran przy
// starcie / watchdog VBAT w main.cpp). Ikona pustej baterii + tytul duzym
// fontem, pod linia napiecie i podpowiedz. Rysuje caly ekran (z sendBuffer).
void powerDrawLowBatteryScreen(U8G2 &d, uint16_t mv, const char* title, const char* hint) {
    d.clearBuffer();
    d.setDrawColor(1);
    d.setFont(UI_FONT_BIG);
    const int tw = d.getStrWidth(title);
    const int x0 = (UI_W - (40 + 12 + tw)) / 2;
    d.drawRFrame(x0, 8, 36, 20, 3);      // obudowa baterii
    d.drawBox(x0 + 36, 14, 3, 8);        // biegun
    d.drawBox(x0 + 3, 11, 5, 14);        // resztka naladowania
    d.drawStr(x0 + 52, 25, title);
    d.drawHLine(0, 34, UI_W);
    d.setFont(UI_FONT);
    char buf[40];
    snprintf(buf, sizeof(buf), "VBAT = %u.%02u V", mv / 1000, (mv % 1000) / 10);
    uiCenter(d, 46, buf);
    uiCenter(d, 58, hint);
    d.sendBuffer();
}

static void _powerCriticalShutdown(uint16_t mv, bool displayOn) {
    Serial.printf("[POWER] VBAT=%u mV - CRITICAL, shutdown\n", mv);
    Serial.flush();

    if (displayOn && _powerU8g2) {
        powerDrawLowBatteryScreen(*_powerU8g2, mv,
                                  _powT("NISKA BATERIA", "LOW BATTERY", "AKKU SCHWACH", "SLABA BATERIE"),
                                  _powT("Podlacz ladowarke USB-C", "Connect a USB-C charger",
                                        "USB-C-Ladegeraet anschliessen", "Pripojte nabijecku USB-C"));
        delay(3000);
    }

    if (_powerU8g2) _powerU8g2->setPowerSave(1);
    delay(20);
    digitalWrite(_PWR_BOOST_EN_PIN, LOW);
    delay(20);
    // Timer z petli light sleep jest nadal uzbrojony — bez tego deep sleep
    // obudzilby uklad po 80 ms (restart zamiast wylaczenia).
    esp_sleep_disable_wakeup_source(ESP_SLEEP_WAKEUP_ALL);
    esp_deep_sleep_start();
}

// displayOn: czy OLED + boost sa wlaczone (komunikat na ekranie).
static void _powerVbatTick(bool displayOn) {
    uint32_t now = millis();
    uint32_t interval = _powerVbatLowCount ? _PWR_VBAT_CONFIRM_MS : _PWR_VBAT_CHECK_MS;
    if (_powerVbatLast != 0 && now - _powerVbatLast < interval) return;
    _powerVbatLast = now;

    uint16_t mv = batteryReadMillivolts();
    // < BATTERY_PRESENT_MV = brak baterii / nieznany odczyt (USB-only) — ignoruj
    if (mv >= BATTERY_PRESENT_MV && mv < BATTERY_SHUTDOWN_MV) {
        if (++_powerVbatLowCount >= 2) _powerCriticalShutdown(mv, displayOn);
        Serial.printf("[POWER] VBAT=%u mV nisko — potwierdzam za %lu s\n",
                      mv, (unsigned long)(_PWR_VBAT_CONFIRM_MS / 1000));
    } else {
        _powerVbatLowCount = 0;
    }
}

// Sprawdza czy nadszedl czas snu. Jesli tak:
//   - Wylacza OLED (+ boost na PCB v4) i WiFi
//   - Wchodzi w petle light sleep (ESP32 spi co 80ms, sprawdza klawiature)
//   - Po klawiszu: budzi OLED, zwraca true (caller przerysowuje ekran)
bool powerCheckSleep() {
    panicCheck();
    _powerVbatTick(true);   // takze gdy auto-sleep wylaczony / zablokowany
    batteryTick();          // probki do detekcji ladowania (wariant ADC)
    if (!_powerU8g2) return false;
    if (!kalkSettings.autoSleep) return false;
    if (_powerInhibit) return false;
    // Bez klawiatury nie byloby czym wybudzic — nie usypiaj (input.h
    // probuje ponownie wykryc MCP23017 co ~1 s).
    if (!inputIsReady()) return false;

    uint8_t idx = kalkSettings.sleepMinutes;
    if (idx > 10) idx = 10;
    uint32_t limit = _PWR_SLEEP_TIMES_MS[idx];
    if (limit < _powerMinTimeout) limit = _powerMinTimeout;
    if (millis() - inputLastActivity() < limit) return false;

    // === Wejscie w tryb czuwania ===
    Serial.println("[POWER] sleep: OLED off + boost off");

    // WiFi wznawiamy po wybudzeniu tylko jesli bylo wlaczone (STA) teraz.
    const bool wifiWasOn = (WiFi.getMode() & WIFI_STA) != 0;

    _powerU8g2->setPowerSave(1);   // AEh: display OFF (RAM ekranu zostaje)
    // Ta sama kolejnosc co sprawdzona sekwencja w main.cpp (niska bateria):
    // najpierw display OFF, potem odciecie VCC (boost EN LOW).
    delay(20);
    digitalWrite(_PWR_BOOST_EN_PIN, LOW);

    // === Faza czuwania z WiFi ("WiFi w uspieniu") ===
    // Hotspot w telefonie wylacza sie sam, gdy nikt nie jest podlaczony
    // (iPhone ~1,5 min, Android 5-10 min) — po wybudzeniu kalkulator nie
    // mial sie do czego polaczyc. Trzymamy skojarzenie: radio w modem sleep
    // (budzi sie na beacony, nic nie wysyla), CPU 80 MHz. Light sleep
    // zerwalby polaczenie, wiec tu tylko delay.
    const uint8_t keepIdx = kalkSettings.wifiKeep <= 3 ? kalkSettings.wifiKeep : 1;
    const uint32_t keepMs = _PWR_WIFI_KEEP_MS[keepIdx];
    bool woke = false;
    if (keepMs && WiFi.status() == WL_CONNECTED) {
        Serial.println("[POWER] sleep: WiFi utrzymane (modem sleep)");
        const uint32_t cpuMhz = getCpuFrequencyMhz();
        WiFi.setSleep(WIFI_PS_MAX_MODEM);
        setCpuFrequencyMhz(80);
        const uint32_t t0 = millis();
        uint32_t lostAt = 0;
        while (true) {
            delay(_PWR_POLL_US / 1000);
            if (inputWakeScan() || panicTriggered()) { woke = true; break; }
            _powerVbatTick(false);
            if (WiFi.status() == WL_CONNECTED) lostAt = 0;
            else if (!lostAt) lostAt = millis() | 1;
            else if (millis() - lostAt > _PWR_WIFI_LOST_MS) break;
            if (keepMs != UINT32_MAX && millis() - t0 >= keepMs) break;
        }
        setCpuFrequencyMhz(cpuMhz);
        WiFi.setSleep(WIFI_PS_MIN_MODEM);
        if (!woke) Serial.println("[POWER] sleep: koniec czuwania z WiFi");
    }

    if (!woke) {
        // WiFi off — oszczednosc ~80mA.
        if (WiFi.getMode() != WIFI_OFF) {
            WiFi.disconnect(true);
            WiFi.mode(WIFI_OFF);
        }

        // Krotka chwila na dokonczenie transakcji I2C/SPI zanim ESP32 zasnie
        delay(5);

        // === Petla light sleep ===
        // ESP32 w light sleep: CPU stop, I2C/SPI zachowane, RAM OK.
        // Pobor pradu: ~0.8mA (vs ~20mA active bez WiFi).
        // I2C (Wire) dziala normalnie po wybudzeniu z light sleep.
        while (true) {
            // TODO(hw): potwierdzic, ze magistrala i2c_master (Wire/MCP23017) i USB-JTAG
            // dzialaja po light sleep na IDF (Arduino: ta sama sekwencja).
            esp_sleep_enable_timer_wakeup(_PWR_POLL_US);
            esp_light_sleep_start();
            // Kontynuacja tu po ~80ms (timer wakeup)

            // Pojedynczy surowy skan (bez debounce) — krotkie tapniecie tez budzi,
            // a klawisz budzacy jest polykany (nie wykona akcji).
            if (inputWakeScan()) break;
            if (panicTriggered()) break;
            _powerVbatTick(false);   // ekran wylaczony — bez komunikatu
        }

        // Uspienie trwalo — timer budzacy nie jest juz potrzebny.
        esp_sleep_disable_wakeup_source(ESP_SLEEP_WAKEUP_TIMER);
    }

    // === Wybudzenie ===
    digitalWrite(_PWR_BOOST_EN_PIN, HIGH);
    delay(30);   // MT3608 soft-start — VCC OLED stabilne zanim AFh (display ON)
    _powerU8g2->setPowerSave(0);
    inputActivityReset();

    // Auto-reconnect WiFi do zapisanej sieci (creds w NVS) — tylko gdy radio
    // bylo wlaczone przed snem i nie jestesmy w kalkulatorze. TxPower
    // ograniczony (anty-brownout, jak przy boot). Po czuwaniu z WiFi radio
    // jest dalej skojarzone — nie ma czego wznawiac.
    if (wifiWasOn && !_powerCalcMode && !woke) {
        char ssid[33] = "", pass[64] = "";
        if (wifiLoadSaved(ssid, sizeof(ssid), pass, sizeof(pass))) {
            wifiStaOnLimited();
            delay(30);
            wifiFastBegin(ssid, pass);
            Serial.println("[POWER] wake -> WiFi reconnect");
        }
        memset(pass, 0, sizeof(pass));
    }
    Serial.println("[POWER] wake");
    return true;
}
