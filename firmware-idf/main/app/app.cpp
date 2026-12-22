// app/app.cpp — cykl zycia aplikacji: dawne setup()/loop() z src/main.cpp
// (menu glowne, watchdogi petli, provisioning "kalkprov") + appStart(),
// ktory odtwarza loopTask rdzenia Arduino (cores/esp32/main.cpp).
//
//  Mapowanie klawisze fizyczne -> przyciski UI:
//   "+" / "8"    -> BTN_UP
//   "-" / "2"    -> BTN_DOWN
//   "+/-" / "4"  -> BTN_LEFT
//   "▶" / "6"    -> BTN_RIGHT
//   "=" / "5"    -> BTN_OK
//   "C/CE"       -> BTN_BACK
#include "app/app.h"

#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>

#include "esp_log.h"
#include "esp_sleep.h"
#include "esp_system.h"
#include "esp_task_wdt.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "nvs_flash.h"
#include "soc/soc.h"
#include "soc/rtc_cntl_reg.h"

#include "app/config.h"
#include "app/globals.h"
#include "app/i18n_extra.h"
#include "app/lang.h"
#include "app/settings.h"
#include "ble/ble.h"         // BLE: start/stop stosu wg trybu i stanu (fw 3.0.0)
#include "data/event_log.h"
#include "data/notes.h"
#include "data/tests.h"
#include "hw/battery.h"
#include "hw/camera.h"
#include "hw/cam_photos.h"
#include "hw/input.h"
#include "hw/power.h"
#include "net/device_account.h"
#include "net/ota_update.h"
#include "net/wifi_persist.h"
#include "solve/solve_screen.h"
#include "ui/calculator.h"
#include "ui/panic.h"
#include "ui/phone_screen.h"
#include "ui/seg7.h"
#include "ui/settings_screen.h"
#include "ui/ui_kit.h"

#include "kalk/core.h"
#include "kalk/display.h"
#include "kalk/prefs.h"
#include "kalk/wifi.h"

// loopTask domyslnie 8 KB — za malo: sciezka solve -> _solEnsureWifi -> accountRegister
// (HTTPClient + WiFiClientSecure + handshake mbedTLS + bufory) przepelnia go i daje
// "Stack canary watchpoint triggered (loopTask)" (log 2026-10-18, reset=PANIC).
// src/main.cpp: SET_LOOP_TASK_STACK_SIZE(24 * 1024).
#define KALK_LOOP_TASK_STACK  (24 * 1024)   // bajty (FreeRTOS ESP-IDF liczy stos w bajtach)
#define KALK_LOOP_TASK_PRIO   1             // jak Arduino loopTask
#define KALK_LOOP_TASK_CORE   1             // ARDUINO_RUNNING_CORE (CONFIG_ARDUINO_RUNNING_CORE=1)

// === OLED — piny PCB v4 (ESP32-S3) ===
//   SCK=18, MOSI=11, CS=15, DC=2, RST=4
// Na ESP32-S3 musimy zmusic SPI.begin() do wlasciwych pinow PRZED
// u8g2.begin() — patrz appSetup(). Obiekt u8g2: app/globals.cpp.
#define OLED_PIN_MOSI 11
#define OLED_PIN_SCK   18
#define OLED_PIN_CS    15
#define OLED_PIN_DC     2
#define OLED_PIN_RST    4
static_assert(OLED_PIN_MOSI == KALK_OLED_PIN_MOSI && OLED_PIN_SCK == KALK_OLED_PIN_SCK &&
              OLED_PIN_CS == KALK_OLED_PIN_CS && OLED_PIN_DC == KALK_OLED_PIN_DC &&
              OLED_PIN_RST == KALK_OLED_PIN_RES, "kalk/display.h: piny OLED != src/main.cpp");

// === Boost MT3608 EN ===
//   GPIO47 ESP32-S3 (bezposrednio)
#define KALK_BOOST_EN_PIN 47
// hw/power ma wlasna kopie pinu — musza byc zgodne.
static_assert(KALK_BOOST_EN_PIN == _PWR_BOOST_EN_PIN, "power.h: _PWR_BOOST_EN_PIN != KALK_BOOST_EN_PIN");

namespace {

// === Menu ===
// Ekran glowny po wpisaniu kodu: 4 pozycje z ikonami (jak w telefonie).
// Informacje i O programie sa w Ustawienia -> Informacje.
const char* menuItemsPL[] = {
    "Rozwiaz zadanie",
    "Notatki",
    "Sprawdzian",
    "Ustawienia",
};
const char* menuItemsEN[] = {
    "Solve problem",
    "Notes",
    "Test mode",
    "Settings",
};
const char* menuItemsDE[] = {
    "Aufgabe loesen",
    "Notizen",
    "Testmodus",
    "Einstellungen",
};
const char* menuItemsCS[] = {
    "Vyresit ulohu",
    "Poznamky",
    "Pisemka",
    "Nastaveni",
};
const int MENU_COUNT = 4;
const int VISIBLE_LINES = 4;

const uint8_t* const _MENU_ICONS[MENU_COUNT] = {
    UI_ICO_CAMERA, UI_ICO_NOTES, UI_ICO_CHECK, UI_ICO_GEAR,
};

const char* mMenuItem(int idx) {
    if (kalkSettings.language >= KALK_TR_EXTRA_FIRST)   // 4..11 — tabela po tekscie EN (11=ko -> en)
        return kalkTrExtra(menuItemsEN[idx], kalkSettings.language);
    switch (kalkSettings.language) {
        case 0:  return menuItemsPL[idx];
        case 2:  return menuItemsDE[idx];
        case 3:  return menuItemsCS[idx];
        default: return menuItemsEN[idx];
    }
}

int selectedItem = 0;
int scrollOffset = 0;

// Aktywnosc trzymana w input.h (auto-reset przy kazdym klawiszu).
// Te helpery zostawione jako kompat alias.
void resetActivity() { inputActivityReset(); }

// Pasek stanu w naglowku: WiFi (gdy polaczone) + bateria z procentem.
void _menuDrawStatus() {
    int x = 250;
    if (batteryIsAvailable()) {
        const int BX = 232, BY = 2, BW = 16, BH = 8;
        u8g2.drawFrame(BX, BY, BW, BH);
        u8g2.drawBox(BX + BW, BY + 2, 2, BH - 4);
        uint8_t pct = batteryReadPercent();
        int fill = (BW - 4) * pct / 100;
        if (fill > 0) u8g2.drawBox(BX + 2, BY + 2, fill, BH - 4);
        if (batteryIsCharging()) {   // blyskawica (inwersja) przy ladowaniu
            u8g2.setDrawColor(2);
            u8g2.drawLine(BX + 9, BY + 1, BX + 6, BY + 4);
            u8g2.drawLine(BX + 6, BY + 4, BX + 10, BY + 4);
            u8g2.drawLine(BX + 10, BY + 4, BX + 7, BY + 7);
            u8g2.setDrawColor(1);
        }
        char p[6];
        snprintf(p, sizeof(p), "%u%%", (unsigned)pct);
        u8g2.setFont(u8g2_font_5x7_tf);
        x = BX - 3 - u8g2.getStrWidth(p);
        u8g2.drawStr(x, 9, p);
    }
    if (WiFi.status() == WL_CONNECTED) {
        u8g2.setBitmapMode(1);
        u8g2.drawXBM(x - 12, 2, 8, 8, UI_ICO_WIFI);
        u8g2.setBitmapMode(0);
    }
}

void drawMenu() {
    u8g2.clearBuffer();
    u8g2.setFont(u8g2_font_6x10_tf);
    u8g2.drawStr(2, 10, "KalkMate");
    _menuDrawStatus();
    u8g2.drawHLine(0, 12, 256);

    u8g2.setFont(u8g2_font_6x10_tf);
    u8g2.setBitmapMode(1);
    for (int i = 0; i < VISIBLE_LINES; i++) {
        int itemIndex = scrollOffset + i;
        if (itemIndex >= MENU_COUNT) break;
        _setDrawRow(u8g2, i, itemIndex == selectedItem, _MENU_ICONS[itemIndex],
                    mMenuItem(itemIndex), "", true, -1);
    }
    u8g2.setBitmapMode(0);
    _setDrawScrollbar(u8g2, scrollOffset, MENU_COUNT);
    u8g2.sendBuffer();
}

void showSelected() {
    u8g2.clearBuffer();
    u8g2.setFont(UI_FONT_SMALL);
    uiCenter(u8g2, 26, mT("Wybrano:", "Selected:", "Ausgewaehlt:", "Vybrano:"));
    // Ikona pozycji menu + nazwa, wysrodkowane
    u8g2.setFont(UI_FONT);
    const char* label = mMenuItem(selectedItem);
    const uint8_t* icon = (selectedItem >= 0 && selectedItem < MENU_COUNT) ? _MENU_ICONS[selectedItem] : nullptr;
    int w = u8g2.getStrWidth(label);
    int x = (UI_W - (w + (icon ? 12 : 0))) / 2;
    if (icon) {
        u8g2.setBitmapMode(1);
        u8g2.drawXBM(x, 33, 8, 8, icon);
        u8g2.setBitmapMode(0);
        x += 12;
    }
    u8g2.drawStr(x, 41, label);
    u8g2.sendBuffer();
    delay(1500);
}

// Ekran "niska bateria" (wczesny check przy starcie + watchdog VBAT w loop).
// Teksty w jezyku interfejsu — przy starcie kalkSettings nie sa jeszcze
// wczytane, wiec caller ustawia najpierw kalkSettings.language z NVS.
void _drawLowBatteryScreen(uint16_t vbatMv) {
    // Wspolny wyglad z wylaczeniem krytycznym w power.h
    powerDrawLowBatteryScreen(u8g2, vbatMv,
                              mT("NISKA BATERIA", "LOW BATTERY", "AKKU SCHWACH", "SLABA BATERIE"),
                              mT("Podlacz ladowarke USB-C", "Connect USB-C charger",
                                 "USB-C-Ladegeraet anschliessen", "Pripojte nabijecku USB-C"));
}

// Krotsze czasy resetu OLED (fw 2.2.2). U8g2 dla SSD1322 ma reset_pulse_width
// 100 ms (dwa razy: RES# HIGH, potem LOW) i post_reset_wait 100 ms ("far east
// OLEDs") — ok. 300 ms czekania przy kazdym starcie. Datasheet SSD1322: RES#
// LOW min. 100 us (CLAUDE.md), wiec 1 ms ma 10x zapas; po resecie 20 ms.
// Jesli jakas partia paneli nie wstaje: podnies KALK_OLED_POST_RESET_MS
// (20 -> 50 -> 100) albo ustaw KALK_OLED_FAST_RESET=0 w build_flags.
#ifndef KALK_OLED_FAST_RESET
#define KALK_OLED_FAST_RESET 1
#endif
#ifndef KALK_OLED_POST_RESET_MS
#define KALK_OLED_POST_RESET_MS 20
#endif
// Zegar SPI OLED: SSD1322 do 10 MHz (cykl 100 ns). Bylo 8 MHz.
#ifndef KALK_OLED_SPI_HZ
#define KALK_OLED_SPI_HZ 10000000
#endif
void _oledFastResetTiming() {
#if KALK_OLED_FAST_RESET
    static u8x8_display_info_t info;
    u8x8_t* u = u8g2.getU8x8();
    if (!u || !u->display_info || u->display_info == &info) return;
    info = *u->display_info;
    info.reset_pulse_width_ms = 1;
    info.post_reset_wait_ms = KALK_OLED_POST_RESET_MS;
    u->display_info = &info;
#endif
}

// Znaczniki czasu startu (jednorazowy pomiar, fw 2.2.0) — zbierane do tablicy
// i wypisywane naraz przed wejsciem w kalkulator, zeby same printy nie
// zaburzaly pomiaru. Linia "[BOOT-T]" w monitorze portu szeregowego.
uint32_t _oledFrameUs = 0, _kbScanUs = 0;
uint32_t _btT[20];
const char* _btN[20];
uint8_t _btI = 0;
#define BOOT_MARK(n) do { if (_btI < 20) { _btT[_btI] = micros(); _btN[_btI++] = (n); } } while (0)
void _bootMarksPrint() {
    if (!_btI) return;
    Serial.printf("[BOOT-T] setup@%lums:", (unsigned long)(_btT[0] / 1000));
    for (uint8_t i = 1; i < _btI; i++)
        Serial.printf(" %s+%lu", _btN[i], (unsigned long)((_btT[i] - _btT[i - 1]) / 1000));
    Serial.printf(" | razem %lu ms | klatka OLED %lu us, skan klawiatury %lu us\n",
                  (unsigned long)((_btT[_btI - 1] - _btT[0]) / 1000),
                  (unsigned long)_oledFrameUs, (unsigned long)_kbScanUs);
}
// Wpis "BOOT" do event_log — zwykly start zapisywany dopiero przy wejsciu w AI.
char _bootLogMsg[40] = "";

// === Lazy WiFi auto-connect ===
uint32_t _wifiAutoStart = 0;
bool     _wifiAutoTried = false;

// Probuje raz polaczyc sie do zapisanej sieci po wejsciu w AI menu.
// Throttle 3s zeby OLED/boost ustabilizowal sie po dlugim splash + menu draw.
void _wifiAutoConnectLazy() {
    if (_wifiAutoTried || _wifiAutoStart == 0) return;
    if (millis() - _wifiAutoStart < 3000) return;
    _wifiAutoTried = true;

    char ssid[33] = "", pass[64] = "";
    if (!wifiLoadSaved(ssid, sizeof(ssid), pass, sizeof(pass))) {
        Serial.println("[WiFi-auto] brak zapisanych credentials, pomijam");
        return;
    }
    Serial.println("[WiFi-auto] lacze z zapisanymi danymi");
    Serial.flush();
    wifiStaOnLimited();  // WIFI_STA + TxPower (KALK_WIFI_TX_POWER)
    delay(50);
    wifiFastBegin(ssid, pass);  // uzywa cache BSSID+kanal jesli dostepny
    // Nie blokujemy - async connect w tle. _solEnsureWifi w solve_screen
    // sprawdzi status przed POST.
}


// Obsluz panic — wywolywane w loop() po wyjsciu z UI screen.
// Jesli flaga ustawiona (przez panicCheck() ktore woluje sie automatycznie
// w powerCheckSleep i przez sprawdzanie w petlach UI), uruchom kalkulator.
void handlePanicIfRequested() {
    if (_panicRequested) {
        Serial.printf("PANIC! -> tryb kalkulatora\n");
        _panicRequested = false;
        bleEnterCalcMode();   // BLE „Tylko w trybie AI" -> stos stop (panic juz rozlaczyl)
        runCalculator(u8g2);
        bleEnterAiMode();     // kod AI wpisany — start stosu / RECONNECT
        phoneOfferSetup(u8g2);
        resetActivity();
        drawMenu();
    }
}

// v1.1.5: VBAT watchdog w loop — co 2s sprawdza czy LiPo nie ssie sie
// pod boost. Jezeli pada ponizej 3.2V to grafully wylacza boost +
// pokazuje komunikat + deep sleep, zeby nie uszkodzic OLED przez
// niestabilne 12V (i nie spalic VDD ESP).
uint32_t _vbatWatchdogLast = 0;
void _vbatWatchdogLoop() {
    if (millis() - _vbatWatchdogLast < 2000) return;
    _vbatWatchdogLast = millis();

    // Kalibrowana ADC z battery.h (16 sampli, cache 5s) zamiast surowego odczytu.
    uint16_t vbatMv = batteryReadMillivolts();

    if (vbatMv >= 500 && vbatMv < BATTERY_SHUTDOWN_MV) {
        Serial.printf("[VBAT-WD] VBAT=%u mV - CRITICAL, shutdown\n", vbatMv);
        Serial.flush();

        _drawLowBatteryScreen(vbatMv);
        delay(3000);

        u8g2.sleepOn();
        delay(20);
        digitalWrite(KALK_BOOST_EN_PIN, LOW);
        delay(20);
        esp_deep_sleep_start();
    }
}

// OTA walidacja: firmware po OTA jest zatwierdzany dopiero po pierwszej
// odpowiedzi HTTPS 200 z api.kalkmate.pl (otaConfirmServerOk() w device_account.h
// i otaCheck()) — samo WL_CONNECTED nie dowodzi, ze TLS/serwer dzialaja.
// Tu: w niezwalidowanym boocie po OTA, gdy WiFi wstanie w menu AI, raz
// rejestrujemy urzadzenie (to samo co i tak robi pierwsze "Rozwiaz zadanie"),
// zeby walidacja nie czekala na pierwsze uzycie AI. Zwykle booty: no-op.
bool _otaValidateTried = false;
void _otaValidateLoop() {
    if (_otaValidateTried) return;
    if (!otaIsPendingValidation()) { _otaValidateTried = true; return; }
    if (WiFi.status() != WL_CONNECTED) return;
    _otaValidateTried = true;
    Serial.println("[OTA] niezwalidowany boot po OTA — rejestracja w celu walidacji");
    accountRegisterOnce();
}

// Synchronizacja czasu (NTP) po pierwszym polaczeniu WiFi. ESP32 nie ma RTC
// z bateria, wiec zegar startuje od ~1970 kazdego boota.
// UWAGA: TLS od tego NIE zalezy — mbedtls jest zbudowany bez
// CONFIG_MBEDTLS_HAVE_TIME_DATE (sdkconfig, tak jak w core Arduino 2.0.17),
// wiec setCACert() weryfikuje lancuch i podpisy, ale NIE sprawdza dat
// waznosci certyfikatow. Zegar jest tylko "nice to have".
bool _timeSynced = false;
void _timeSyncLoop() {
    if (_timeSynced) return;
    if (WiFi.status() != WL_CONNECTED) return;
    configTime(0, 0, "pool.ntp.org", "time.google.com");
    _timeSynced = true;
    Serial.println("[TIME] NTP sync odpalony po polaczeniu WiFi");
}

// DNS fallback (8.8.8.8/1.1.1.1) — patrz wifiApplyDnsFallback() w
// net/wifi_persist. Tu tylko raz po pierwszym polaczeniu z auto-connect w
// loop(); _solEnsureWifi() w solve_screen wola to samo bezposrednio po
// WLASNYM (blokujacym) polaczeniu, bo to loop() moze nie zdazyc odpalic sie
// pomiedzy connectem a wyslaniem zdjecia.
bool _dnsFallbackApplied = false;
void _dnsFallbackLoop() {
    if (_dnsFallbackApplied) return;
    if (WiFi.status() != WL_CONNECTED) return;
    _dnsFallbackApplied = true;
    wifiApplyDnsFallback();
}

// Rozgrzewka DNS w tle. Na hotspocie z telefonu pierwsze zapytania DNS po
// skojarzeniu gina przez kilkanascie-kilkadziesiat sekund (log 2026-10-18:
// 13 s + 14 s timeoutu, potem 0.6 s). Wczesniej uzytkownik czekal na to
// dopiero w trakcie rozwiazywania zadania. Teraz robi to osobne zadanie zaraz
// po uzyskaniu IP, zanim ktokolwiek zrobi zdjecie; wifiEnsureDns() jest
// serializowane, wiec wysylka z UI po prostu poczeka/trafi w cache lwIP.
volatile bool _dnsWarmRunning = false;
bool _dnsWarmDone = false;
void _dnsWarmTask(void*) {
    wifiEnsureDns();
    _dnsWarmRunning = false;
    vTaskDelete(nullptr);
}
void _dnsWarmLoop() {
    if (WiFi.status() != WL_CONNECTED) { _dnsWarmDone = false; return; }   // nowe skojarzenie = nowa rozgrzewka
    if (_dnsWarmDone || _dnsWarmRunning) return;
    _dnsWarmDone = true;
    _dnsWarmRunning = true;
    if (xTaskCreate(_dnsWarmTask, "dnsWarm", 8192, nullptr, 1, nullptr) != pdPASS) _dnsWarmRunning = false;
}

}  // namespace

void appSetup() {
    BOOT_MARK("setup");
    // Wylacz brownout detector
    WRITE_PERI_REG(RTC_CNTL_BROWN_OUT_REG, 0);

    // Serial wcześniej (przed cokolwiek co może crashnac) — żeby zlapac log
    // jeszcze przed init OLED/boost
    Serial.begin(115200);
    // fw 2.2.0: bez delay(150) na enumeracje USB-CDC — kosztowal 150 ms przy
    // KAZDYM starcie (tez na baterii, bez hosta). Okno PROV nizej (3 s) samo
    // czeka na dane z flashera; w monitorze mozna zgubic pierwsze linie logu.
    BOOT_MARK("serial");
    Serial.println("\n=== KalkMate startup ===");
    Serial.printf("[FW] v%s build %s %s\n", FW_VERSION, __DATE__, __TIME__);
    {
        esp_reset_reason_t r = esp_reset_reason();
        const char* rname = "?";
        switch (r) {
            case ESP_RST_POWERON:  rname = "POWERON";  break;
            case ESP_RST_BROWNOUT: rname = "BROWNOUT"; break;
            case ESP_RST_SW:       rname = "SW";       break;
            case ESP_RST_PANIC:    rname = "PANIC";    break;
            case ESP_RST_DEEPSLEEP:rname = "DEEPSLEEP"; break;
            case ESP_RST_INT_WDT:  rname = "INT_WDT";  break;
            case ESP_RST_TASK_WDT: rname = "TASK_WDT"; break;
            case ESP_RST_WDT:      rname = "WDT";      break;
            default: break;
        }
        Serial.printf("[BOOT] reset=%s\n", rname);
        // PANIC/BROWNOUT/WDT szczegolnie warte zobaczenia zdalnie — urzadzenie
        // samo sie wtedy nie poskarzy, dopoki nie zapytasz wlasciciela. Te
        // zapisujemy od razu (petla crashy nie moze ich zgubic). Zwykly start
        // (POWERON/SW/...) zapisujemy dopiero przy wejsciu w tryb AI — log i tak
        // wychodzi tylko przez rejestracje w AI, a montowanie SPIFFS przed
        // pierwsza klatka kosztowalo kilkadziesiat ms (fw 2.2.0).
        snprintf(_bootLogMsg, sizeof(_bootLogMsg), "v%s reset=%s", FW_VERSION, rname);
        if (r == ESP_RST_PANIC || r == ESP_RST_BROWNOUT || r == ESP_RST_INT_WDT ||
            r == ESP_RST_TASK_WDT || r == ESP_RST_WDT) {
            logEvent("BOOT", _bootLogMsg);
            _bootLogMsg[0] = '\0';
        }
    }

    // WiFi.begin() domyslnie (persistent=true) zapisuje SSID+haslo do
    // WEWNETRZNEJ partycji NVS esp-idf (osobnej od naszej "kalkmate") przy
    // KAZDYM wywolaniu. To urzadzenie laczy sie (i rozlacza/reconnectuje)
    // bardzo czesto — co solve, co wejscie w menu AI (patrz _wifiAutoConnectLazy)
    // — wiec po dluzszym czasie ta partycja zuzywa sie/koruptuje, co objawia
    // sie jako "zle haslo"/blad polaczenia mimo poprawnych danych, i NIE jest
    // naprawiane przez nasz wlasny factory reset (ten czysci tylko namespace
    // "kalkmate", nie wewnetrzna partycje wifi esp-idf). persistent(false)
    // trzyma config WiFi tylko w RAM — my i tak mamy wlasny, solidniejszy
    // cache w wifi_persist.h (NVS "kalkmate").
    WiFi.persistent(false);

    // === EARLY BATTERY CHECK — przed włączeniem boost (12V/~150mA) ===
    // Boost ssie spory pradu i razem z reszta moze przyciagnac LiPo
    // ponizej progu pracy chipu => brownout/POWERON loop.
    // Stąd: czytamy VBAT bez boost, i jezeli za niskie -> pokazujemy
    // splash "NISKA BATERIA" przez 3s i wchodzimy w deep sleep.
    //
    // Threshold:
    //   < 500 mV   -> najprawdopodobniej brak baterii (USB-only), idz dalej
    //   < 3300 mV  -> LiPo zbyt nisko zeby bezpiecznie odpalic boost+WiFi
    //   >= 3300 mV -> OK, normalny boot
    {
        // battery.h wybiera zrodlo pomiaru: MAX17048 (nowe PCB, I2C) albo
        // dzielnik ADC na GPIO3 (starsze PCB). GPIO3 znaczy w nich co innego,
        // wiec nie czytamy go tu bezposrednio.
        batteryInit();
        uint16_t vbatMv = batteryReadMillivolts();
        Serial.printf("[EARLY] VBAT = %u mV (%s)\n", vbatMv, batterySourceName());
        BOOT_MARK("battery");

        if (vbatMv >= 500 && vbatMv < 3300) {
            Serial.println("[EARLY] LOW BATTERY -> splash + deep sleep");
            Serial.flush();

            // Wlacz boost krotko zeby OLED dzialal
            pinMode(KALK_BOOST_EN_PIN, OUTPUT);
            digitalWrite(KALK_BOOST_EN_PIN, HIGH);
            delay(30);

            // Init OLED minimalnie
            SPI.begin(OLED_PIN_SCK, -1, OLED_PIN_MOSI, OLED_PIN_CS);
            u8g2.setBusClock(KALK_OLED_SPI_HZ);
            _oledFastResetTiming();
            u8g2.begin();
            u8g2.setContrast(40);   // zmniejsz jasność -> mniej pradu OLED

            // Ustawienia jeszcze nie wczytane — sam jezyk z NVS (jak w kalkLoadSettings)
            {
                Preferences lp;
                if (lp.begin("kalkmate", true)) {
                    uint8_t l = lp.getUChar("lang", 1);
                    kalkSettings.language = (l > _LANG_MAX) ? 1 : l;
                    lp.end();
                }
            }
            _drawLowBatteryScreen(vbatMv);

            delay(3000);

            // OLED off + boost off zeby zaoszczedzic LiPo
            u8g2.sleepOn();
            delay(20);
            digitalWrite(KALK_BOOST_EN_PIN, LOW);
            delay(20);

            // Deep sleep — chip wybudzi się dopiero po resecie (lub podlaczeniu USB
            // jezeli host enumeruje, ale to nie jest configured wakeup)
            Serial.println("[EARLY] deep sleep");
            Serial.flush();
            esp_deep_sleep_start();
        }
        // else: bateria OK albo brak (USB-only) -> idź dalej
    }

    // === Boost EN przez bezposredni GPIO ESP32-S3 ===
    // Wlaczamy NAJPIERW, bo OLED VCC (14.5V) musi byc obecne zanim
    // u8g2.begin() wyslalo komendy. Bez tego ekran nie zareaguje.
    pinMode(KALK_BOOST_EN_PIN, OUTPUT);
    digitalWrite(KALK_BOOST_EN_PIN, HIGH);
    delay(20);  // MT3608 startup ~10ms, zapas
    BOOT_MARK("boost");

    // === FAZA 1: tylko to co trzeba zeby pokazac "0" na ekranie ===
    // ESP32-S3: musimy zainicjalizowac SPI z konkretnymi pinami przed u8g2.begin()
    // bo U8G2 _4W_HW_SPI uzywa globalnego SPI bez kontroli pinow.
    SPI.begin(OLED_PIN_SCK, /*MISO=*/-1, OLED_PIN_MOSI, OLED_PIN_CS);

    // OLED najpierw — to jedyne co user widzi w pierwszej chwili.
    // fw 2.2.0: zamiast u8g2.begin() (= initDisplay + clearDisplay + power on)
    // osobno: init -> od razu pelna klatka "0" (sendBuffer w trybie F nadpisuje
    // caly GDDRAM, wiec clearDisplay to byl zbedny drugi transfer 8 KB) ->
    // dopiero wtedy wlaczenie panelu. Ekran zapala sie od razu z "0", bez
    // smieci z GDDRAM.
    u8g2.setBusClock(KALK_OLED_SPI_HZ);
    _oledFastResetTiming();
    BOOT_MARK("pre-oled");
    u8g2.initDisplay();
    BOOT_MARK("oled-init");
    uiInstallTxCounter(u8g2);   // uiSendIfChanged (ui_kit.h): pomijanie identycznych klatek
    uiInstallFastFlush(u8g2);   // pelne wiersze jednym oknem SPI (ui_kit.h)
    powerSetU8g2(&u8g2);  // power.h dostaje pointer do auto-sleep

    // Ustawienia (jasnosc, obrot, jezyk...) PRZED pierwsza klatka — wczesniej
    // "0" rysowalo sie z kontrastem 60 i domyslnym obrotem, a potem skakalo
    // (przy obrocie 180 przez chwile do gory nogami). NVS jest juz gotowy
    // (kalkPlatformInit() robi nvs_flash_init przed appSetup(), jak initArduino()).
    kalkLoadSettings();
    // PCB v4: OLED przez MT3608 ssie bezposrednio z VBAT — kontrast z capem
    // ~105 (powyzej widzielismy brownouty pod szczytem WiFi), min. 25.
    u8g2.setContrast(kalkContrastFor(kalkSettings.brightness));
    kalkApplyRotation(u8g2);   // obrot ekranu 180 (Ustawienia -> Obrot)

    // Pierwsza klatka kalkulatora: "0" wyrownane do prawej.
    u8g2.clearBuffer();
    seg7DrawRight(u8g2, _CALC_RIGHT_X, _CALC_BASE_Y, "0", SEG7_BIG);   // jak _calcDraw (calculator.h)
    {
        const uint32_t f0 = micros();
        u8g2.sendBuffer();
        _oledFrameUs = micros() - f0;   // czas jednej pelnej klatki (do [BOOT-T])
    }
    u8g2.setPowerSave(0);
    BOOT_MARK("first-frame");

    // === FAZA 2: reszta init w tle (user juz widzi "0") ===
    // (Serial.begin + reset reason zrobione na początku setup, przed boost EN)

    esp_log_level_set("nvs", ESP_LOG_NONE);

    // NVS init z obsługa bledu — konieczne po wlaczeniu flash encryption
    // (stare dane w NVS sa "szyfrowane" innym kluczem i wygladaja jak smieci).
    // Bez erase+reinit Preferences.putString() cicho nie zapisuje niczego.
    {
        esp_err_t nvs_ret = nvs_flash_init();
        if (nvs_ret == ESP_ERR_NVS_NO_FREE_PAGES || nvs_ret == ESP_ERR_NVS_NEW_VERSION_FOUND) {
            Serial.println("[NVS] korupcja — czyszcze i reinicjalizuje");
            nvs_flash_erase();
            nvs_flash_init();
        }
    }

    // OTA rollback check — wykrywa boot loop po aktualizacji (>= 3 proby = rollback)
    otaBootCheck();
    BOOT_MARK("ota");

    // K5: dev_token mieszka teraz w "kalkid" (reset fabryczny go nie czysci).
    // Odczyt robi jednorazowa migracje ze starego "kalkmate" — wolamy go tu,
    // ZANIM uzytkownik zdazy zrobic reset fabryczny (hold C/CE w kalkulatorze),
    // ktory wyczysci stary namespace.
    {
        char tok[68];
        wifiLoadDeviceToken(tok, sizeof(tok));
        memset(tok, 0, sizeof(tok));
    }
    BOOT_MARK("token");

    // Klawiatura matrycowa
    if (!inputBegin()) {
        Serial.println("[FATAL] MCP23017 brak — klawiatura nie dziala");
    }

    BOOT_MARK("input");
    {
        // Czas jednego skanu klawiatury (do [BOOT-T]) — pomiar fw 2.2.2.
        bool raw[100];
        const uint32_t s0 = micros();
        _inRawScan(raw);
        _kbScanUs = micros() - s0;
    }
    // Druga proba wykrycia MAX17048 — na wypadek gdyby wczesna (przed boost
    // i inputBegin) trafila na niegotowa magistrale. No-op gdy juz wykryty.
    batteryInit();
    BOOT_MARK("battery2");

    // === Prowizjonowanie fabryczne (flasher.py) ===
    // Jednorazowe okno nasluchu na porcie USB tuz po zaflashowaniu, zeby
    // wgrac kod odblokowania AI wybrany przez klienta w zamowieniu — bez
    // recznego wpisywania go na klawiaturze 5x5 na linii produkcyjnej.
    // Protokol (linia tekstowa zakonczona \n):
    //   PC wysyla:  KALKPROV:SETCODE:1234
    //   ESP32 odp:  KALKPROV:OK   albo  KALKPROV:ERR:BADCODE / KALKPROV:ERR:NVS
    //   PC wysyla:  KALKPROV:SETLANG:pl|en|de|cs|sk|lt|be|es|pt|fr|it|ko albo 0..11
    //               (opcjonalnie, PRZED SETCODE)
    //   ESP32 odp:  KALKPROV:LANG:OK  albo  KALKPROV:LANG:ERR:BADLANG / KALKPROV:LANG:ERR:NVS
    //   (osobny prefiks LANG:, zeby flasher nie wzial odpowiedzi jezyka za
    //   odpowiedz na kod)
    //   PC wysyla:  KALKPROV:CAMTEST   (fw 2.3.9; opcjonalnie, PRZED SETCODE)
    //   ESP32 odp:  KALKPROV:CAM:START od razu, potem jedna linia:
    //               KALKPROV:CAM:OK:<w>x<h>:<bajty JPEG>:<tryb>:<model>
    //               albo KALKPROV:CAM:ERR:NOMCP|NOSENSOR|INIT:0x..|NOFRAME:<tryb>|
    //                                     BADJPEG:<bajty>|SMALL:<bajty>|NOMEM|DECODE|STRIPES|ROWS|
    //                                     BLACK|WHITE|FLAT|DATALINE|DATASHORT (camera.h)
    //   PC wysyla:  KALKPROV:IMG:LIST / GET / END   (fw 2.4.0; po tescie kamery) — pobranie
    //               zdjec z testu kablem, opis w cam_photos.h
    //   Test kamery = jedno zdjecie produkcyjna sciezka (camSelfTest, camera.h),
    //   trwa od ~2 s do kilkudziesieciu s (tryby awaryjne). Flasher wysyla
    //   SETLANG, CAMTEST i SETCODE jednym zapisem — SETCODE czeka w buforze RX.
    // Okno: 6 s od startu; kazda rozpoznana komenda (SETLANG, CAMTEST, bledny
    // SETCODE) przedluza je do 6 s OD ZAKONCZENIA jej obslugi. Bez PC (u
    // klienta) okna w ogole nie ma — flaga done jest juz w NVS.
    // Gate na fladze "done" w NVS ("kalkprov") — dziala TYLKO przy
    // pierwszym boocie po flashu (swiezy NVS). Dla kazdego kolejnego bootu
    // (czyli realnie caly czas u klienta) ten blok jest pomijany calkowicie,
    // zero opoznienia/zero ryzyka ze przypadkowe dane na UART cos zmienia.
    // "done" zapisujemy po udanym SETCODE albo gdy okno minelo bez zadnej
    // komendy. Gdy komenda przyszla, ale byla bledna (zly kod / blad NVS),
    // okno zostaje otwarte na nastepny boot, zeby flasher mogl powtorzyc
    // (traktuje ERR jako FAIL) — inaczej urzadzenie zostaloby z kodem "1111".
    {
        static const char kProvPrefix[] = "KALKPROV:SETCODE:";
        const unsigned int kProvPrefixLen = sizeof(kProvPrefix) - 1;   // 17 znakow
        Preferences provPrefs;
        provPrefs.begin("kalkprov", false);
        if (!provPrefs.getBool("done", false)) {
            // 6 s (bylo 3 s): pierwsze linie logu po resecie czesto gina, zanim PC otworzy port
            // USB, a flasher potrzebuje chwili na wykrycie portu — przy 3 s zdarzalo sie, ze
            // komendy dochodzily po zamknieciu okna (kod zostawal 1111). Dotyczy TYLKO
            // pierwszego bootu po flashu (u klienta flaga done jest juz w NVS).
            Serial.println("[PROV] Pierwszy boot — okno 6s na KALKPROV:SETCODE/SETLANG/CAMTEST");
            const unsigned long kProvWindowMs = 6000;
            unsigned long provT0 = millis();   // start okna / koniec ostatniej komendy
            String provLine = "";
            bool provGotCmd = false;   // przyszla jakakolwiek komenda SETCODE
            bool provOk     = false;   // kod zapisany w NVS
            bool provBad    = false;   // bledna komenda SETLANG (okno zostaje na nastepny boot)
            // Po udanym SETCODE okno trwa jeszcze chwile, gdy sa zdjecia z testu kamery
            // do pobrania (cam_photos.h) — do KALKPROV:IMG:END albo 2.5 s ciszy.
            while (millis() - provT0 < (provOk ? 2500UL : kProvWindowMs)   // odporne na przepelnienie millis()
                   && (!provOk || camPhotosCount() > 0)) {
                while (Serial.available()) {
                    char c = (char)Serial.read();
                    if (c == '\n') {
                        provLine.trim();
                        if (provLine.startsWith("KALKPROV:SETLANG:")) {
                            // Jezyk interfejsu (kalkSettings.language: 0=PL, 1=EN, 2=DE, 3=CS,
                            // 4=SK, 5=LT, 6=BE, 7=ES, 8=PT, 9=FR, 10=IT, 11=KO — UI po angielsku).
                            // Zapis prosto do NVS "kalkmate"/"lang" — kalkLoadSettings()
                            // nizej wczyta go jak kazde inne ustawienie.
                            String lg = provLine.substring(17);
                            lg.trim();
                            lg.toLowerCase();
                            // Kody pl..ko albo cyfry 0..11 (KALK_LANG_CODES, settings_screen.h).
                            int lv = -1;
                            for (int li = 0; li <= _LANG_MAX; li++) {
                                if (lg == KALK_LANG_CODES[li] || lg == String(li)) { lv = li; break; }
                            }
                            if (lv < 0) {
                                provBad = true;
                                Serial.println("KALKPROV:LANG:ERR:BADLANG");
                            } else {
                                Preferences lp;
                                bool okw = lp.begin("kalkmate", false) && lp.putUChar("lang", (uint8_t)lv) == 1;
                                lp.end();
                                if (okw) {
                                    kalkSettings.language = (uint8_t)lv;   // ustawienia wczytane juz przed 1. klatka
                                    Serial.println("KALKPROV:LANG:OK");
                                } else {
                                    provBad = true;
                                    Serial.println("KALKPROV:LANG:ERR:NVS");
                                }
                            }
                            provT0 = millis();   // przedluz okno na kolejne komendy
                        } else if (provLine == "KALKPROV:CAMTEST") {
                            // Test kamery (fw 2.3.9). Nie zmienia provGotCmd ani flagi done.
                            Serial.println("KALKPROV:CAM:START");
                            Serial.flush();
                            char camReply[96];
                            camSelfTest(camReply, sizeof(camReply));
                            Serial.printf("KALKPROV:CAM:%s\n", camReply);
                            provT0 = millis();   // SETCODE czeka w buforze RX — okno jeszcze 6 s
                        } else if (camPhotosHandle(provLine.c_str())) {
                            provT0 = millis();   // KALKPROV:IMG:* — zdjecia z testu kamery
                        } else if (!provOk && provLine.startsWith(kProvPrefix)) {
                            provGotCmd = true;
                            String code = provLine.substring(kProvPrefixLen);
                            code.trim();
                            bool ok = (code.length() == 4);
                            for (int i = 0; ok && i < 4; i++) {
                                if (!isDigit((unsigned char)code[i])) ok = false;
                            }
                            if (!ok) {
                                Serial.println("KALKPROV:ERR:BADCODE");
                                provT0 = millis();
                            } else if (!saveAiCode(code.c_str())) {
                                Serial.println("KALKPROV:ERR:NVS");
                                provT0 = millis();
                            } else {
                                provOk = true;
                                provT0 = millis();
                                Serial.println("KALKPROV:OK");
                                Serial.println("[PROV] Kod AI ustawiony");   // bez wartosci (M9)
                            }
                        }
                        provLine = "";
                    } else if (c != '\r') {
                        if (provLine.length() < 64) provLine += c;   // smieci na UART nie rosna bez konca
                    }
                }
                delay(5);
            }
            camPhotosFree();
            if (!provBad && (provOk || !provGotCmd)) {
                if (!provPrefs.putBool("done", true)) {
                    Serial.println("[PROV] BLAD zapisu flagi done");
                }
            } else {
                Serial.println("[PROV] bledna komenda — okno zostaje otwarte na nastepny boot");
            }
        }
        provPrefs.end();
    }
    serialPingEnable();   // KALKPING -> KALKPONG:<wersja> (hw/input) — dopiero po oknie KALKPROV

    BOOT_MARK("prov");
    // Kod AI + klawisz panic (reszta ustawien wczytana przed pierwsza klatka)
    {
        char buf[12];
        loadAiCode(buf, sizeof(buf), "1111");
        strncpy(kalkSettings.aiUnlockCode, buf, sizeof(kalkSettings.aiUnlockCode) - 1);
        kalkSettings.aiUnlockCode[sizeof(kalkSettings.aiUnlockCode) - 1] = '\0';
        kalkSettings.panicKey = loadPanicKey(KEY_MU);
        Serial.printf("[CFG] bright=%u lang=%u solveMode=%u sleep=%d/%u\n",
                      kalkSettings.brightness, kalkSettings.language,
                      kalkSettings.solveMode, (int)kalkSettings.autoSleep,
                      kalkSettings.sleepMinutes);
    }

    BOOT_MARK("settings");
    wifiInstallEventLog();   // powody rozlaczen WiFi (wifi_persist.h)
    bleInit();               // NVS kalkble + hooki tunelu; stos startuje dopiero w trybie AI
    _bootMarksPrint();

    // === FAZA 3: pelen kalkulator (przejmuje renderowanie) ===
    // Ratunkowy reset fabryczny — przytrzymaj C/CE 5s w trybie kalkulatora
    // (nie trzeba lapac momentu wlaczania) — patrz factoryResetRun() w
    // data/factory_reset (hold-detection w ui/calculator).
    bleEnterCalcMode();   // tryb BLE „Zawsze": RECONNECT juz w trybie kalkulatora
    runCalculator(u8g2);
    bleEnterAiMode();
    phoneOfferSetup(u8g2);

    // === Tryb AI ===
    // Auto-WiFi: laczy sie do zapisanej sieci z 3-sekundowym opoznieniem
    // PO drawMenu (delay daje OLED + boost czas na ustabilizowanie,
    // co eliminuje brownout). Sama proba laczenia w _wifiAutoConnectLazy
    // ustawia moc radia (KALK_WIFI_TX_POWER, wifi_persist.h).
    // (bez delay(50): sendBuffer() jest synchroniczne, SSD1322 nie ma
    // "odswiezania", na ktore trzeba czekac)
    if (_bootLogMsg[0]) { logEvent("BOOT", _bootLogMsg); _bootLogMsg[0] = '\0'; }
    resetActivity();
    drawMenu();
    _wifiAutoStart = millis();  // odpalamy lazy auto-connect w loop()
}

void appLoop() {
    inputScan();        // skanuj matrycę co iterację (max raz na 30 ms)
    panicCheck();       // sprawdz panic key, ustaw flagę gdy nacisnięty
    handlePanicIfRequested();  // jesli flaga -> kalkulator
    _vbatWatchdogLoop();    // anti-brownout: shutdown przy VBAT<3.2V
    _wifiAutoConnectLazy(); // auto-WiFi 3s po wejsciu w AI menu
    _otaValidateLoop();     // OTA health-check: po OTA raz HTTPS do api.kalkmate.pl (walidacja)
    _timeSyncLoop();        // NTP (TLS od tego nie zalezy — patrz komentarz przy _timeSyncLoop)
    _dnsFallbackLoop();     // DNS 8.8.8.8/1.1.1.1 — niektore AP maja wadliwy wlasny DNS
    _dnsWarmLoop();         // rozgrzewka DNS w tle (osobne zadanie) po uzyskaniu IP
    if (powerCheckSleep()) {
        // Po wybudzeniu — przerysuj menu
        drawMenu();
    }

    bool changed = false;

    // Pasek stanu (bateria / WiFi) w naglowku — odswiez co 5 s.
    static uint32_t _menuStatusAt = 0;
    if (millis() - _menuStatusAt > 5000) {
        _menuStatusAt = millis();
        changed = true;
    }

    // BLE: stan „menu" (7.2) i dialogi zlecone przez telefon (14.4).
    bleSetState(BLE_ST_MENU);
    if (bleModalPending()) {
        bleModalRun(u8g2);
        handlePanicIfRequested();
        resetActivity();
        changed = true;
    }

    if (btnPressed(BTN_UP)) {
        resetActivity();
        if (selectedItem > 0) {
            selectedItem--;
            if (selectedItem < scrollOffset) scrollOffset--;
        }
        changed = true;
        Serial.println("BTN UP");
    }

    if (btnPressed(BTN_DOWN)) {
        resetActivity();
        if (selectedItem < MENU_COUNT - 1) {
            selectedItem++;
            if (selectedItem >= scrollOffset + VISIBLE_LINES) scrollOffset++;
        }
        changed = true;
        Serial.println("BTN DOWN");
    }

    if (btnPressed(BTN_LEFT))  Serial.println("BTN LEFT");
    if (btnPressed(BTN_RIGHT)) Serial.println("BTN RIGHT");

    if (btnPressed(BTN_OK)) {
        resetActivity();
        const char* label = mMenuItem(selectedItem);
        Serial.printf("BTN OK - wybrano: %s\n", label);
        switch (selectedItem) {
            case 0: bleSetState(BLE_ST_SOLVE);    showSolveScreen(u8g2);  break;
            case 1: bleSetState(BLE_ST_BUSY);     showNotesScreen(u8g2);  break;
            case 2: bleSetState(BLE_ST_BUSY);     showTestsScreen(u8g2);  break;   // Sprawdzian
            case 3: bleSetState(BLE_ST_SETTINGS); showSettings(u8g2);     break;   // tez Informacje / O programie
            default: showSelected();        break;
        }
        // Jesli panic byl wywolany w trakcie ekranu, przejdz do kalkulatora
        handlePanicIfRequested();
        resetActivity();
        changed = true;
    }

    if (changed) drawMenu();

    // Bez tego loop() kreci sie 100% CPU (inputScan i tak skanuje max co 30 ms).
    delay(10);
}

// =====================================================================
//  Zadanie petli — odpowiednik loopTask z rdzenia Arduino
//  (cores/esp32/main.cpp): setup() raz, potem loop() w nieskonczonosc.
//  Watchdog jak w Arduino: loopTask NIE jest subskrybowany do task WDT
//  (loopTaskWDTEnabled=false, firmware nigdy nie wolal enableLoopWDT()),
//  wiec esp_task_wdt_reset() tylko gdy ktos go wlaczy. Task WDT pilnuje
//  IDLE0 (CONFIG_ESP_TASK_WDT_CHECK_IDLE_TASK_CPU0=y, CPU1 — nie), tak jak
//  w Arduino — dlugie blokujace petle na rdzeniu 1 nie resetuja ukladu.
// =====================================================================
namespace {

TaskHandle_t _loopTaskHandle = nullptr;
bool _loopTaskWDTEnabled = false;   // jak loopTaskWDTEnabled (Arduino)

void _loopTask(void*) {
    appSetup();
    for (;;) {
        if (_loopTaskWDTEnabled) {
            esp_task_wdt_reset();
        }
        appLoop();
        // (Arduino: serialEventRun() — USB-Serial-JTAG nie wymaga obslugi zdarzen)
    }
}

}  // namespace

void appStart() {
    if (_loopTaskHandle) return;   // jedno zadanie petli
    xTaskCreatePinnedToCore(_loopTask, "loopTask", KALK_LOOP_TASK_STACK, nullptr,
                            KALK_LOOP_TASK_PRIO, &_loopTaskHandle, KALK_LOOP_TASK_CORE);
}
