#pragma once
// =====================================================================
//  input.h — wirtualne przyciski UI na bazie matrycy 27 klawiszy
//
//  Klawiatura kalkulatora Esperanza T8809-2 (10 ścieżek FFC -> MCP23017)
//  ma 27 unikalnych klawiszy w nietrywialnej topologii (pary GPA↔GPB,
//  GPA↔GPA i GPB↔GPB). Aby istniejący UI (info_screen.h, wifi_settings.h
//  itd.) działał bez przepisywania, ten moduł:
//
//   1. Skanuje matrycę pełnym pair-scanem (45 par).
//   2. Mapuje fizyczne klawisze kalkulatora na wirtualne BTN_UP/DOWN/
//      LEFT/RIGHT/OK/BACK.
//   3. Udostępnia inputBtn(int btn) — drop-in replacement dla
//      digitalRead(BTN_xx) (zwraca LOW gdy wciśnięty, HIGH inaczej).
//
//  Mapowanie klawisz fizyczny -> BTN_xx (działa równolegle):
//     +     | 8     -> BTN_UP
//     -     | 2     -> BTN_DOWN
//     +/-   | 4     -> BTN_LEFT
//     ▶     | 6     -> BTN_RIGHT
//     =     | 5     -> BTN_OK
//     C/CE          -> BTN_BACK
// =====================================================================

#include <Arduino.h>
#include <Wire.h>
#include <Adafruit_MCP23X17.h>
#include <Preferences.h>

// === Wirtualne ID przycisków UI (poza zakresem GPIO ESP32) ===
#define BTN_UP     200
#define BTN_DOWN   201
#define BTN_LEFT   202
#define BTN_RIGHT  203
#define BTN_OK     204
#define BTN_BACK   205

// === Pełna lista 27 klawiszy fizycznych kalkulatora ===
enum KalkKey : uint8_t {
    KEY_NONE = 0,
    KEY_0, KEY_00, KEY_DOT, KEY_EQ, KEY_PLUS,
    KEY_CCE, KEY_1, KEY_2, KEY_3, KEY_ARROW,
    KEY_4, KEY_5, KEY_6, KEY_MINUS, KEY_PLUSMINUS,
    KEY_7, KEY_8, KEY_9, KEY_MUL, KEY_MC,
    KEY_MR, KEY_MMINUS, KEY_MPLUS, KEY_DIV, KEY_SQRT,
    KEY_PERCENT, KEY_MU,
    KEY_COUNT
};

// Mapowanie para pinów MCP -> KalkKey (z testkeyboard.cpp discovery)
struct _InKalkMap {
    uint8_t pinA;     // mniejszy
    uint8_t pinB;     // większy
    KalkKey key;
    const char* label;
};

static const _InKalkMap _IN_KALK_MAP[] = {
    {  0,  4, KEY_6,         "6"    },
    {  0,  8, KEY_MPLUS,     "M+"   },
    {  0, 10, KEY_PLUS,      "+"    },
    {  0, 11, KEY_DOT,       "."    },
    {  1,  4, KEY_7,         "7"    },
    {  1,  8, KEY_MMINUS,    "M-"   },
    {  1,  9, KEY_ARROW,     ">"    },
    {  1, 10, KEY_MINUS,     "-"    },
    {  1, 11, KEY_00,        "00"   },
    {  1, 12, KEY_CCE,       "C/CE" },
    {  2,  4, KEY_8,         "8"    },
    {  2, 10, KEY_MUL,       "*"    },
    {  2, 11, KEY_0,         "0"    },
    {  3,  4, KEY_9,         "9"    },
    {  3,  8, KEY_MR,        "MR"   },
    {  3,  9, KEY_SQRT,      "sqrt" },
    {  3, 10, KEY_DIV,       "/"    },
    {  3, 11, KEY_1,         "1"    },
    {  4,  8, KEY_MC,        "MC"   },
    {  4,  9, KEY_PLUSMINUS, "+/-"  },
    {  4, 10, KEY_EQ,        "="    },
    {  4, 11, KEY_2,         "2"    },
    {  8, 10, KEY_PERCENT,   "%"    },
    {  8, 11, KEY_3,         "3"    },
    {  9, 10, KEY_MU,        "MU"   },
    {  9, 11, KEY_4,         "4"    },
    { 10, 11, KEY_5,         "5"    },
};
static const uint8_t _IN_KALK_MAP_LEN =
    sizeof(_IN_KALK_MAP) / sizeof(_IN_KALK_MAP[0]);

// =====================================================================
//  Dynamiczne mapowanie KalkKey -> para pinow MCP23017
//  Inicjalnie kopia _IN_KALK_MAP (defaulty), ale moze byc nadpisana przez
//  uzytkownika (kreator "Mapowanie klawiatury" w Settings) i zapisana w NVS.
// =====================================================================
#define _KALK_MAP_NONE 0xFF
struct _KalkKeyMap {
    uint8_t pinA;   // _KALK_MAP_NONE = nieprzypisany
    uint8_t pinB;
};
static _KalkKeyMap _kalkMap[KEY_COUNT];

// Stan klawiszy fizycznych — ostatni stabilny + edge consume
static bool _kalkKeyDown[KEY_COUNT];        // czy aktualnie wciśnięty
static bool _kalkKeyConsumed[KEY_COUNT];    // czy edge został odczytany

// Activity tracking — uzywane przez power.h do auto-sleep
static uint32_t _inputLastActivity = 0;
inline void inputActivityReset() { _inputLastActivity = millis(); }
inline uint32_t inputLastActivity() { return _inputLastActivity; }

// =====================================================================
//  Wirtualne (zdalne) nacisniecia klawiszy — dla trybu "Zdalna pomoc"
//  (remote_session.h). Wstrzykniety klawisz wchodzi do TEGO SAMEGO
//  pipeline'u co fizyczny (debounce/edge/consume), wiec zdalne "kliknięcie"
//  dziala identycznie jak prawdziwy klawisz w KAZDYM ekranie UI, bez
//  zadnych zmian w tych ekranach.
// =====================================================================
static uint32_t _kalkKeyVirtualUntil[KEY_COUNT] = {0};

// Symuluje przytrzymanie klawisza k przez holdMs. WAZNE: _setBtn() w
// settings_screen.h dziala na zasadzie "trzymaj i powtarzaj co 200ms"
// (zeby dalo sie przytrzymac strzalke i przewijac liste) — NIE jest to
// pojedyncze wykrycie zbocza. Jesli holdMs >= 200ms, jedno zdalne
// "klikniecie" zostanie odczytane jako DWA (albo wiecej) powtorzen w tym
// samym oknie. 120ms daje spory zapas ponad skan (30ms) i asynchroniczny
// watek Zdalnej pomocy (patrz remote_session.h — v1.9.4+, UI juz nie
// blokuje sie na sieci, wiec nie trzeba tu dlugiego trzymania), a wciaz
// bezpiecznie ponizej progu powtorzenia.
inline void inputInjectKey(KalkKey k, uint32_t holdMs = 120) {
    if (k == KEY_NONE || k >= KEY_COUNT) return;
    _kalkKeyVirtualUntil[k] = millis() + holdMs;
}

// Stan sesji zdalnej pomocy — flaga globalna, ustawiana przez
// _editRemoteHelp() (remote_session.h) po tym jak uzytkownik jawnie wejdzie
// w Ustawienia -> Zdalna pomoc. inputScan() odpytuje serwer w tle gdy ta
// flaga jest true, NIEZALEZNIE od tego jaki ekran jest akurat aktywny —
// dzieki temu zdalny podglad/sterowanie dziala z kazdego miejsca w UI.
static bool _remoteSessionActive = false;
inline bool remoteSessionActive() { return _remoteSessionActive; }
inline void remoteSessionSetActive(bool v) { _remoteSessionActive = v; }

// Implementacja w remote_session.h (wlaczony w main.cpp PO input.h) — ten
// sam wzorzec forward-deklaracji co otaGetLanguage()/camGetWbMode().
// Wolane z inputScan() (patrz nizej), samo sie throttluje wewnetrznie
// (nie odpytuje serwera co 30ms — tylko gdy minelo ~500ms od ostatniego).
extern void remoteHeartbeatTick();

// Dostep do globalnego obiektu u8g2 (zdefiniowanego w main.cpp) — potrzebny
// remote_session.h zeby zlapac aktualna zawartosc ekranu (screenshot) i
// domalowac wskaznik aktywnej sesji. Ten sam wzorzec forward-deklaracji.
extern uint8_t* remoteGetScreenBuffer();   // u8g2.getBufferPtr() — 2048 B, 256x64 1bpp
extern void     remoteSendBuffer();        // u8g2.sendBuffer() — wypycha bufor na ekran

// === I2C / MCP23017 ===
// v4 (ESP32-S3):    SDA=40, SCL=39
// To jest JEDYNE zrodlo pinow I2C firmware (battery.h bierze je stad).
// Definicja z innym pinem gdzie indziej (np. stary include/config.h
// ze starymi pinami 21/22) = martwa klawiatura -> blad kompilacji
// zamiast cichej zamiany pinow.
#define _IN_I2C_SDA_PCB  40
#define _IN_I2C_SCL_PCB  39
#ifndef I2C_SDA
  #define I2C_SDA   _IN_I2C_SDA_PCB
#elif I2C_SDA != _IN_I2C_SDA_PCB
  #error "I2C_SDA zdefiniowane gdzie indziej z innym pinem niz PCB (input.h)"
#endif
#ifndef I2C_SCL
  #define I2C_SCL   _IN_I2C_SCL_PCB
#elif I2C_SCL != _IN_I2C_SCL_PCB
  #error "I2C_SCL zdefiniowane gdzie indziej z innym pinem niz PCB (input.h)"
#endif
#ifndef MCP_ADDR
#define MCP_ADDR  0x20
#endif

// 10 pinów MCP23017 podpiętych do FFC klawiatury
static const uint8_t _IN_KB_PINS[10] = { 0, 1, 2, 3, 4, 8, 9, 10, 11, 12 };

#define _IN_SCAN_INTERVAL_MS  30
#define _IN_DEBOUNCE_SCANS    2
#define _IN_GHOST_HOLD_MS     1500   // patrz inputScan() — zawor dla trwale zwartego klawisza

// Stan wirtualnych przycisków (true = wciśnięty)
static bool _virtBtn[6] = { false, false, false, false, false, false };

// MCP23017 — instancja prywatna modułu
static Adafruit_MCP23X17 _inMcp;
static bool              _inMcpReady = false;
static uint32_t          _inMcpRetryLast = 0;   // ostatnia proba ponownego wykrycia MCP
#define _IN_MCP_RETRY_MS  1000

// Stan każdej z 45 par; indeks = i*10 + j (i<j)
static bool    _inStatePair[100];
static bool    _inRawPrev[100];
static uint8_t _inStreak[100];

static uint32_t _inLastScan = 0;

// Po wybudzeniu z auto-sleep (power.h) klawisz budzacy NIE moze wywolac
// akcji (np. dopisac cyfry w kalkulatorze). Dopoki ta flaga jest true,
// wszystkie wcisniete klawisze sa oznaczane jako skonsumowane, a wirtualne
// BTN_xx sa puszczone; flaga gasnie, gdy wszystkie klawisze zostana puszczone.
// inputKeyDown() (poziom) dalej widzi klawisz — panicCheck() dziala, wiec
// panic key wybudza prosto do kalkulatora jak dotad.
static bool _inSwallowUntilRelease = false;

// ---------------------------------------------------------------------
//  Mapowanie pary pinów MCP -> wirtualny BTN
//  Z wcześniejszego discovery klawiatury (zob. testkeyboard.cpp).
// ---------------------------------------------------------------------
struct _InKeyMap {
    uint8_t pinA;       // mniejszy (numer pinu MCP)
    uint8_t pinB;       // większy
    int8_t  virtBtn;    // 0=UP, 1=DOWN, 2=LEFT, 3=RIGHT, 4=OK, 5=BACK, -1=ignoruj
};

static const _InKeyMap _IN_KEY_MAP[] = {
    // klawisze nawigacyjne (operatory)
    { 2, 12, 0 },   // GPA2<->GPB4 = "+"     -> BTN_UP
    { 2, 11, 1 },   // GPA2<->GPB3 = "-"     -> BTN_DOWN
    { 3,  8, 2 },   // GPA3<->GPB0 = "+/-"   -> BTN_LEFT
    { 3, 11, 3 },   // GPA3<->GPB3 = "▶"     -> BTN_RIGHT
    { 2,  8, 4 },   // GPA2<->GPB0 = "="     -> BTN_OK
    { 0, 11, 5 },   // GPA0<->GPB3 = "C/CE"  -> BTN_BACK

    // numpad jako alternatywna nawigacja
    { 8, 10, 0 },   // GPB0<->GPB2 = "8"     -> BTN_UP
    { 1,  8, 1 },   // GPA1<->GPB0 = "2"     -> BTN_DOWN
    { 1,  3, 2 },   // GPA1<->GPA3 = "4"     -> BTN_LEFT
    { 8, 12, 3 },   // GPB0<->GPB4 = "6"     -> BTN_RIGHT
    { 1,  2, 4 },   // GPA1<->GPA2 = "5"     -> BTN_OK
};
static const uint8_t _IN_KEY_MAP_LEN =
    sizeof(_IN_KEY_MAP) / sizeof(_IN_KEY_MAP[0]);

// ---------------------------------------------------------------------
//  Dynamiczne mapowanie KalkKey -> para pinow (load/save NVS)
// ---------------------------------------------------------------------
#define _KALK_MAP_NS  "kalkmap"
#define _KALK_MAP_KEY "v1"

inline void inputKeyMapLoadDefaults() {
    for (int i = 0; i < KEY_COUNT; i++) {
        _kalkMap[i].pinA = _KALK_MAP_NONE;
        _kalkMap[i].pinB = _KALK_MAP_NONE;
    }
    for (uint8_t k = 0; k < _IN_KALK_MAP_LEN; k++) {
        const _InKalkMap& m = _IN_KALK_MAP[k];
        if (m.key < KEY_COUNT) {
            _kalkMap[m.key].pinA = m.pinA;
            _kalkMap[m.key].pinB = m.pinB;
        }
    }
}

// Zaladuj zapisany w NVS keymap. Jesli nie istnieje, uzyj defaultow.
inline void inputKeyMapLoad() {
    Preferences p;
    if (p.begin(_KALK_MAP_NS, true)) {
        size_t expected = sizeof(_kalkMap);
        if (p.isKey(_KALK_MAP_KEY)) {
            size_t sz = p.getBytesLength(_KALK_MAP_KEY);
            if (sz == expected) {
                p.getBytes(_KALK_MAP_KEY, _kalkMap, sz);
                p.end();
                return;
            }
        }
        p.end();
    }
    inputKeyMapLoadDefaults();
}

inline void inputKeyMapSave() {
    Preferences p;
    if (p.begin(_KALK_MAP_NS, false)) {
        p.putBytes(_KALK_MAP_KEY, _kalkMap, sizeof(_kalkMap));
        p.end();
    }
}

// Reset do defaultow + zapis (kasuje custom mapowanie z NVS)
inline void inputKeyMapResetSave() {
    inputKeyMapLoadDefaults();
    inputKeyMapSave();
}

// Ustaw pojedyncza pare dla KalkKey (RAM only, save oddzielnie)
inline void inputKeyMapSet(KalkKey k, uint8_t pinA, uint8_t pinB) {
    if (k == KEY_NONE || k >= KEY_COUNT) return;
    _kalkMap[k].pinA = pinA;
    _kalkMap[k].pinB = pinB;
}

// Pobierz aktualne mapowanie pojedynczej pary (do UI)
inline void inputKeyMapGet(KalkKey k, uint8_t& outA, uint8_t& outB) {
    if (k == KEY_NONE || k >= KEY_COUNT) {
        outA = outB = _KALK_MAP_NONE;
        return;
    }
    outA = _kalkMap[k].pinA;
    outB = _kalkMap[k].pinB;
}

// ---------------------------------------------------------------------
//  Init: I2C + MCP23017 + matryca w stan idle
// ---------------------------------------------------------------------
#ifndef KALK_KB_FAST_SCAN
#define KALK_KB_FAST_SCAN 1
#endif
#define _IN_MCP_IODIRA 0x00
#define _IN_MCP_GPIOA  0x12
#define _IN_MCP_OLATA  0x14
#define _IN_KB_MASK    0x1F   // GPA0-4 i GPB0-4

static inline bool _inMcpWrite2(uint8_t reg, uint8_t a, uint8_t b) {
    Wire.beginTransmission(MCP_ADDR);
    Wire.write(reg);
    Wire.write(a);
    Wire.write(b);
    return Wire.endTransmission() == 0;
}
static inline bool _inMcpRead2(uint8_t reg, uint8_t &a, uint8_t &b) {
    Wire.beginTransmission(MCP_ADDR);
    Wire.write(reg);
    if (Wire.endTransmission() != 0) return false;
    if (Wire.requestFrom((uint8_t)MCP_ADDR, (uint8_t)2) != 2) return false;
    a = Wire.read();
    b = Wire.read();
    return true;
}

// Konfiguracja pinow MCP + reset stanu skanu. Wolane po udanym begin_I2C
// (przy starcie i przy ponownym wykryciu MCP w inputScan()).
inline void _inMcpSetup() {
    // Wszystkie KB piny -> INPUT_PULLUP w idle (skanowanie zmienia jeden
    // pin na OUTPUT LOW, potem przywraca)
    for (uint8_t i = 0; i < 10; i++) {
        _inMcp.pinMode(_IN_KB_PINS[i], INPUT_PULLUP);
    }
    // Kamera wylaczona od razu po starcie: GPA6 = PWDN, HIGH = uspiona. Bez tego
    // pin zostawal wejsciem (nikt nim nie sterowal) i kamera byla wlaczona, grzala
    // sie i zjadala baterie az do zakonczenia pierwszego zdjecia. Najpierw stan,
    // potem kierunek — bez krotkiego LOW. Przed blokiem OLAT ponizej, bo
    // digitalWrite() biblioteki moze wpisac 1 w bity klawiatury.
    _inMcp.digitalWrite(6, HIGH);
    _inMcp.pinMode(6, OUTPUT);
    // OLAT klawiatury = 0 — szybki skan (KALK_KB_FAST_SCAN) steruje linia tylko
    // kierunkiem (IODIR), wiec wyjscie musi od razu dawac LOW. Bity kamery
    // (GPA5/GPA6) bez zmian.
    {
        uint8_t olA, olB;
        if (_inMcpRead2(_IN_MCP_OLATA, olA, olB))
            _inMcpWrite2(_IN_MCP_OLATA, olA & ~_IN_KB_MASK, olB & ~_IN_KB_MASK);
    }

    // Boost EN jest na GPIO47, sterowany bezposrednio w main.cpp setup().
    // GPA7 nieuzywane.

    for (uint16_t k = 0; k < 100; k++) {
        _inStatePair[k] = false;
        _inRawPrev[k] = false;
        _inStreak[k] = 0;
    }
    for (uint8_t i = 0; i < 6; i++) _virtBtn[i] = false;
}

inline bool inputBegin() {
    // Zaladuj keymap (z NVS lub defaulty) - zanim cokolwiek innego zacznie
    // czytac _kalkMap (np. przerwany inputScan, default-constructed array
    // moglby miec losowe wartosci)
    inputKeyMapLoad();

    Wire.begin(I2C_SDA, I2C_SCL);
    Wire.setClock(400000);

    // Init activity tracker (takze gdy MCP brak — inaczej auto-sleep
    // liczylby bezczynnosc od 0)
    _inputLastActivity = millis();
    _inMcpRetryLast = millis();

    if (!_inMcp.begin_I2C(MCP_ADDR)) {
        _inMcpReady = false;   // inputScan() bedzie probowal ponownie co ~1 s
        return false;
    }
    _inMcpReady = true;
    _inMcpSetup();
    return true;
}

// Czy MCP23017 (klawiatura) odpowiada. power.h nie usypia urzadzenia bez
// klawiatury — nie byloby czym go wybudzic.
inline bool inputIsReady() { return _inMcpReady; }

// Ponowne wykrycie MCP23017 po nieudanym starcie (np. chwilowy brak
// zasilania ekspandera / zaklocenie na magistrali przy boot). Nieblokujace:
// jedna sonda I2C co _IN_MCP_RETRY_MS. Najpierw goly Wire probe, bo kazde
// begin_I2C() alokuje w bibliotece Adafruit nowy obiekt urzadzenia I2C
// (wyciek pamieci przy wolaniu w petli) — wolamy je dopiero gdy MCP odpowie.
inline void _inMcpRetry() {
    uint32_t now = millis();
    if (now - _inMcpRetryLast < _IN_MCP_RETRY_MS) return;
    _inMcpRetryLast = now;
    Wire.beginTransmission(MCP_ADDR);
    if (Wire.endTransmission() != 0) return;
    if (!_inMcp.begin_I2C(MCP_ADDR)) return;
    _inMcpReady = true;
    _inMcpSetup();
    _inputLastActivity = millis();
    Serial.println("[INPUT] MCP23017 wykryty ponownie — klawiatura aktywna");
}

// fw 2.2.2: szybki skan bezposrednio na rejestrach MCP23017 (Wire).
// Biblioteka Adafruit robi kazde pinMode/digitalWrite jako read-modify-write
// (IODIR + GPPU + GPIO) — ok. 90-130 transakcji I2C na jeden skan (10-15 ms,
// co 30 ms, takze w light sleep co 80 ms). Teraz:
//   - GPPU (pull-upy) klawiatury ustawione raz w _inMcpSetup,
//   - OLAT bitow klawiatury = 0 (pin ustawiony jako wyjscie od razu daje LOW);
//     sprawdzane na poczatku skanu, bo digitalWrite() biblioteki (kamera:
//     PWDN/RESET na GPA5/GPA6) robi RMW na rejestrze GPIO i potrafi wpisac 1,
//   - na linie: JEDEN zapis IODIRA+IODIRB (jeden pin klawiatury wyjsciem) i
//     JEDEN odczyt GPIOA+GPIOB — ok. 23 transakcje na skan.
// Bity spoza klawiatury (GPA5 RESET#, GPA6 PWDN kamery, GPA7) zostaja takie,
// jakie sa w IODIR — odczytane na poczatku skanu.
// KALK_KB_FAST_SCAN=0 w build_flags przywraca stary skan przez biblioteke.
#if KALK_KB_FAST_SCAN
inline void _inRawScan(bool pairPressed[100]) {
    for (uint16_t k = 0; k < 100; k++) pairPressed[k] = false;
    if (!_inMcpReady) return;

    uint8_t dirA, dirB, olA, olB;
    if (!_inMcpRead2(_IN_MCP_IODIRA, dirA, dirB)) return;
    if (!_inMcpRead2(_IN_MCP_OLATA, olA, olB)) return;
    if ((olA | olB) & _IN_KB_MASK) {
        if (!_inMcpWrite2(_IN_MCP_OLATA, olA & ~_IN_KB_MASK, olB & ~_IN_KB_MASK)) return;
    }
    const uint8_t idleA = dirA | _IN_KB_MASK;   // klawiatura: wejscia (z pull-upem)
    const uint8_t idleB = dirB | _IN_KB_MASK;

    bool ok = true;
    for (uint8_t i = 0; i < 10 && ok; i++) {
        const uint8_t pin = _IN_KB_PINS[i];
        uint8_t a = idleA, b = idleB;
        if (pin < 8) a &= (uint8_t)~(1u << pin);
        else         b &= (uint8_t)~(1u << (pin - 8));
        if (!_inMcpWrite2(_IN_MCP_IODIRA, a, b)) { ok = false; break; }
        delayMicroseconds(80);
        uint8_t gA, gB;
        if (!_inMcpRead2(_IN_MCP_GPIOA, gA, gB)) { ok = false; break; }
        const uint16_t gpio = ((uint16_t)gB << 8) | gA;
        for (uint8_t j = i + 1; j < 10; j++) {
            if (((gpio >> _IN_KB_PINS[j]) & 0x01) == 0) pairPressed[i * 10 + j] = true;
        }
    }
    _inMcpWrite2(_IN_MCP_IODIRA, idleA, idleB);   // wszystkie piny klawiatury z powrotem wejsciami
    if (!ok) {
        for (uint16_t k = 0; k < 100; k++) pairPressed[k] = false;   // niepelny skan = nic nie wcisniete
    }
}
#else
// Surowy skan matrycy: dla każdego z 10 pinów -> OUTPUT LOW, reszta
// INPUT_PULLUP, czyta cały 16-bit GPIO.
inline void _inRawScan(bool pairPressed[100]) {
    for (uint16_t k = 0; k < 100; k++) pairPressed[k] = false;
    if (!_inMcpReady) return;

    for (uint8_t i = 0; i < 10; i++) {
        if (i == 0) {
            for (uint8_t k = 0; k < 10; k++) {
                _inMcp.pinMode(_IN_KB_PINS[k], INPUT_PULLUP);
            }
        } else {
            _inMcp.pinMode(_IN_KB_PINS[i - 1], INPUT_PULLUP);
        }
        _inMcp.pinMode(_IN_KB_PINS[i], OUTPUT);
        _inMcp.digitalWrite(_IN_KB_PINS[i], LOW);
        delayMicroseconds(80);

        uint16_t gpio = _inMcp.readGPIOAB();

        for (uint8_t j = i + 1; j < 10; j++) {
            uint8_t pinJ = _IN_KB_PINS[j];
            if (((gpio >> pinJ) & 0x01) == 0) {
                pairPressed[i * 10 + j] = true;
            }
        }
    }
    _inMcp.pinMode(_IN_KB_PINS[9], INPUT_PULLUP);
}
#endif   // KALK_KB_FAST_SCAN

// Helper: indeks KB_PINS dla numeru pinu MCP (0,1,2,3,4,8,9,10,11,12 -> 0..9)
inline uint8_t _inPinIdx(uint8_t mcpPin) {
    for (uint8_t n = 0; n < 10; n++) {
        if (_IN_KB_PINS[n] == mcpPin) return n;
    }
    return 0;
}

// Mapowanie KalkKey -> wirtualny BTN. Wirtualne BTN sa derywowane
// z KalkKey state (NIE z surowych par), zeby remapping kreatora "Mapowanie
// klawiatury" automatycznie zmienial tez nawigacje UI.
struct _InKeyMap2 { KalkKey key; int8_t virtBtn; };
static const _InKeyMap2 _IN_KEY_BY_KALK[] = {
    { KEY_PLUS,       0 },  // UP
    { KEY_8,          0 },  // UP alt
    { KEY_MINUS,      1 },  // DOWN
    { KEY_2,          1 },  // DOWN alt
    { KEY_PLUSMINUS,  2 },  // LEFT
    { KEY_4,          2 },  // LEFT alt
    { KEY_ARROW,      3 },  // RIGHT
    { KEY_6,          3 },  // RIGHT alt
    { KEY_EQ,         4 },  // OK
    { KEY_5,          4 },  // OK alt
    { KEY_CCE,        5 },  // BACK
};
static const uint8_t _IN_KEY_BY_KALK_LEN =
    sizeof(_IN_KEY_BY_KALK) / sizeof(_IN_KEY_BY_KALK[0]);

// Aktualizuj stany wirtualnych BTN_xx + stany 27 klawiszy fizycznych
inline void _inUpdateVirtBtns() {
    // Stan klawiszy fizycznych — uzywaj dynamicznego _kalkMap (z NVS)
    bool keyNow[KEY_COUNT] = { false };
    for (uint8_t i = 1; i < KEY_COUNT; i++) {
        if (_kalkMap[i].pinA == _KALK_MAP_NONE) continue;
        if (_kalkMap[i].pinB == _KALK_MAP_NONE) continue;
        uint16_t idx = _inPinIdx(_kalkMap[i].pinA) * 10 + _inPinIdx(_kalkMap[i].pinB);
        if (_inStatePair[idx]) keyNow[i] = true;
        // Zdalne "nacisniecie" (Zdalna pomoc) — patrz inputInjectKey().
        if (millis() < _kalkKeyVirtualUntil[i]) keyNow[i] = true;
    }

    // Wirtualne BTN_xx — derywowane z KalkKey state (po remappingu)
    bool any[6] = { false, false, false, false, false, false };
    for (uint8_t k = 0; k < _IN_KEY_BY_KALK_LEN; k++) {
        const _InKeyMap2& m = _IN_KEY_BY_KALK[k];
        if (keyNow[m.key] && m.virtBtn >= 0 && m.virtBtn < 6) {
            any[m.virtBtn] = true;
        }
    }

    // Reset consumer flag gdy klawisz puszczony
    bool anyDown = false;
    for (uint8_t i = 0; i < KEY_COUNT; i++) {
        if (!keyNow[i]) _kalkKeyConsumed[i] = false;
        _kalkKeyDown[i] = keyNow[i];
        if (keyNow[i] && i != KEY_NONE) anyDown = true;
    }

    // Klawisz budzacy (patrz _inSwallowUntilRelease): bez zboczy i bez
    // wirtualnych BTN az do puszczenia wszystkich klawiszy.
    if (_inSwallowUntilRelease) {
        if (anyDown) {
            for (uint8_t i = 0; i < KEY_COUNT; i++) {
                if (keyNow[i]) _kalkKeyConsumed[i] = true;
            }
            for (uint8_t i = 0; i < 6; i++) any[i] = false;
        } else {
            _inSwallowUntilRelease = false;
        }
    }
    for (uint8_t i = 0; i < 6; i++) _virtBtn[i] = any[i];

    // Reset activity timera (do auto-sleep) gdy ktoryskolwiek klawisz wcisniety
    if (anyDown) _inputLastActivity = millis();
}

// Ghosting matrycy bez diod: gdy jedna linia jest zwarta z dwiema innymi
// (np. "6"=0-4 i "+"=0-10), trzecia para (4-10 = "=") tez czyta sie jako
// zwarta, choc nikt jej nie nacisnal. Kazda grupa >=3 zwartych linii ma
// linie o stopniu >=2 (zwarta z >=2 innymi), wiec wystarczy policzyc stopnie.
// Rowniez gdy klawisz zostal domkniety w trakcie skanu (czesc par z jednego,
// czesc z nastepnego "obrotu") wychodzi linia o stopniu >=2.
inline bool _inRawHasGhostRisk(const bool raw[100]) {
    uint8_t deg[10] = { 0 };
    for (uint8_t i = 0; i < 10; i++) {
        for (uint8_t j = i + 1; j < 10; j++) {
            if (raw[i * 10 + j]) {
                if (++deg[i] >= 2) return true;
                if (++deg[j] >= 2) return true;
            }
        }
    }
    return false;
}

// Ping z programatora (fw 2.3.9): linia "KALKPING" -> odpowiedz "KALKPONG:<wersja>".
// Od fw 2.2.0 caly log startu leci w ~1.5 s, zanim PC zacznie czytac port, a potem
// jest cisza — programator nie mial jak potwierdzic startu (np. po Release).
// Wlaczane dopiero PO oknie prowizjonowania (main.cpp: serialPingEnable()), zeby
// nie zjadac komend KALKPROV:*. Odpowiada tylko wersja — nic wrazliwego.
static bool _serPingOn = false;
inline void serialPingEnable() { _serPingOn = true; }
inline void _serialPingPoll() {
    if (!_serPingOn) return;
    static char line[12];
    static uint8_t n = 0;          // 0xFF = za dluga linia, ignoruj do '\n'
    int budget = 64;               // nie blokuj petli, gdy ktos zasypie UART
    while (budget-- > 0 && Serial.available() > 0) {
        char c = (char)Serial.read();
        if (c == '\n' || c == '\r') {
            if (n == 8 && memcmp(line, "KALKPING", 8) == 0) {
                Serial.printf("KALKPONG:%s\n", FW_VERSION);
            }
            n = 0;
        } else if (n < sizeof(line)) {
            line[n++] = c;
        } else {
            n = 0xFF;
        }
    }
}

// Pełny skan + debounce. Wywoływać często z loop() (max raz na 30 ms).
// Gdy MCP23017 nie odpowiadal przy starcie — co ~1 s proba ponownego wykrycia.
inline void inputScan() {
    _serialPingPoll();
    if (!_inMcpReady) { _inMcpRetry(); return; }
    uint32_t now = millis();
    if (now - _inLastScan < _IN_SCAN_INTERVAL_MS) return;
    _inLastScan = now;

    bool raw[100];
    _inRawScan(raw);

    // Mozliwy ghost w tym skanie -> NIE zglaszaj nowych wcisniec (zbocze
    // puszczony->wcisniety). Klawisze juz trzymane zostaja, puszczenia
    // przechodza normalnie. Gdy jeden z klawiszy zostanie puszczony, drugi
    // (jesli dalej trzymany) zostanie zgloszony w nastepnym skanie — szybkie
    // pisanie "na zakladke" nie gubi znakow, a falszywe "=", "5" itd. nie
    // powstaja.
    // Zawor bezpieczenstwa: gdy stan "ghost" trwa nieprzerwanie dluzej niz
    // _IN_GHOST_HOLD_MS (np. trwale zwarty klawisz w uszkodzonej membranie),
    // wracamy do starego zachowania — inaczej wszystkie klawisze na liniach
    // zwartego klawisza bylyby martwe na zawsze (blokada kodu AI). Przy
    // takim defekcie wystarczy przytrzymac klawisz ~1.5 s.
    static uint32_t _inGhostStart = 0;
    bool ghostRisk = _inRawHasGhostRisk(raw);
    if (ghostRisk) {
        if (_inGhostStart == 0) _inGhostStart = now ? now : 1;
        if (now - _inGhostStart >= _IN_GHOST_HOLD_MS) ghostRisk = false;
    } else {
        _inGhostStart = 0;
    }

    for (uint8_t i = 0; i < 10; i++) {
        for (uint8_t j = i + 1; j < 10; j++) {
            uint16_t idx = i * 10 + j;
            if (raw[idx] == _inRawPrev[idx]) {
                if (_inStreak[idx] < 255) _inStreak[idx]++;
            } else {
                _inStreak[idx] = 1;
            }
            _inRawPrev[idx] = raw[idx];
            if (_inStreak[idx] >= _IN_DEBOUNCE_SCANS) {
                if (raw[idx] && !_inStatePair[idx] && ghostRisk) continue;
                _inStatePair[idx] = raw[idx];
            }
        }
    }
    _inUpdateVirtBtns();

    // Zdalna pomoc: dziala z KAZDEGO ekranu, bo inputScan() jest wolane
    // z inputBtn()/_setBtn()/_solBtn() w petli praktycznie kazdego UI.
    // remoteHeartbeatTick() throttluje sie sam (nie robi requestu co 30ms).
    if (_remoteSessionActive) remoteHeartbeatTick();
}

// Skan dla petli auto-sleep (power.h). Pojedynczy surowy skan BEZ debounce
// 2 skanow — przy okresie snu ~80 ms debounce wymagal trzymania klawisza
// ~160 ms, wiec krotkie tapniecie nie budzilo. Gdy jakis zmapowany klawisz
// jest wcisniety: stan debounce przyjmuje ten skan (klawisz od razu
// "trzymany") i wlacza polykanie klawisza budzacego (_inSwallowUntilRelease),
// zeby wybudzenie nie wykonalo akcji. Zwraca true = budzimy.
inline bool inputWakeScan() {
    if (!_inMcpReady) return false;
    bool raw[100];
    _inRawScan(raw);

    bool any = false;
    for (uint8_t i = 1; i < KEY_COUNT && !any; i++) {
        if (_kalkMap[i].pinA == _KALK_MAP_NONE) continue;
        if (_kalkMap[i].pinB == _KALK_MAP_NONE) continue;
        uint16_t idx = _inPinIdx(_kalkMap[i].pinA) * 10 + _inPinIdx(_kalkMap[i].pinB);
        if (raw[idx]) any = true;
    }
    if (!any) return false;

    for (uint16_t k = 0; k < 100; k++) {
        _inStatePair[k] = raw[k];
        _inRawPrev[k]   = raw[k];
        _inStreak[k]    = _IN_DEBOUNCE_SCANS;
    }
    _inLastScan = millis();
    _inSwallowUntilRelease = true;
    _inUpdateVirtBtns();
    return true;
}

// ---------------------------------------------------------------------
//  Drop-in replacement dla digitalRead(BTN_xx)
//  Auto-scan przy każdym wywołaniu (inputScan ma własny throttle 30ms),
//  dzięki czemu UI files w pętli `while (inputBtn(...) == LOW)` działają
//  bez konieczności ręcznego inputScan().
// ---------------------------------------------------------------------
inline int inputBtn(int pin) {
    inputScan();   // auto-update stanu wirtualnych BTN_xx (no-op gdy <30ms)
    if (pin >= 200 && pin < 206) {
        return _virtBtn[pin - 200] ? LOW : HIGH;
    }
    return digitalRead(pin);   // dla "prawdziwych" GPIO
}


// Czeka aż wszystkie wirtualne BTN zostaną puszczone — zastępuje typowe
// `while (digitalRead(BTN_xx) == LOW) delay(...);` z plików UI.
inline void inputWaitRelease() {
    while (true) {
        inputScan();
        bool any = false;
        for (uint8_t i = 0; i < 6; i++) {
            if (_virtBtn[i]) { any = true; break; }
        }
        if (!any) break;
        delay(5);
    }
}

// ---------------------------------------------------------------------
//  API klawiszy fizycznych (KalkKey) — używane przez kalkulator i panic
// ---------------------------------------------------------------------

// Zwraca true raz na każde naciśnięcie (edge detect z consume).
// Po naciśnięciu klawisz musi zostać puszczony zanim kolejny edge zadziała.
inline bool inputKeyConsume(KalkKey k) {
    inputScan();
    if (k == KEY_NONE || k >= KEY_COUNT) return false;
    if (_kalkKeyDown[k] && !_kalkKeyConsumed[k]) {
        _kalkKeyConsumed[k] = true;
        return true;
    }
    return false;
}

// Czy klawisz jest aktualnie wciśnięty (level, nie edge).
inline bool inputKeyDown(KalkKey k) {
    inputScan();
    if (k == KEY_NONE || k >= KEY_COUNT) return false;
    return _kalkKeyDown[k];
}

// Zwraca pierwszy klawisz który dał edge (consume), KEY_NONE gdy brak.
// Użyteczne dla "naciśnij dowolny klawisz" / wybór panic key.
inline KalkKey inputAnyKeyConsume() {
    inputScan();
    for (uint8_t i = 1; i < KEY_COUNT; i++) {
        if (_kalkKeyDown[i] && !_kalkKeyConsumed[i]) {
            _kalkKeyConsumed[i] = true;
            return (KalkKey)i;
        }
    }
    return KEY_NONE;
}

// Debug: zwraca aktualnie zwarte pary jako tablice 100 boolow
// (indeks = i*10+j, gdzie i<j to indeksy w _IN_KB_PINS).
// Robi wlasny pelen scan - blokujace ~3ms.
inline void inputDebugRawScan(bool pairPressed[100]) {
    _inRawScan(pairPressed);
}

// Pomocnik: zwraca etykiete pinu wg kbIdx (0-9 -> GPA0..GPB4)
inline const char* kalkPinLabel(uint8_t kbIdx) {
    static const char* names[10] = {
        "GPA0","GPA1","GPA2","GPA3","GPA4",
        "GPB0","GPB1","GPB2","GPB3","GPB4"
    };
    if (kbIdx >= 10) return "?";
    return names[kbIdx];
}

// Etykieta tekstowa klawisza
inline const char* kalkKeyLabel(KalkKey k) {
    static const char* names[KEY_COUNT] = {
        "?", "0", "00", ".", "=", "+",
        "C/CE", "1", "2", "3", ">",
        "4", "5", "6", "-", "+/-",
        "7", "8", "9", "*", "MC",
        "MR", "M-", "M+", "/", "sqrt",
        "%", "MU"
    };
    if (k >= KEY_COUNT) return "?";
    return names[k];
}
