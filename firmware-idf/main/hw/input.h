#pragma once
// ========================================================================
// hw/input.h — klawiatura 27 klawiszy (MCP23017 pair-scan) + wirtualne BTN_*
// Zrodlo: src/input.h  |  Grupa portu: G1
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include "kalk/core.h"
#include "kalk/mcp23017.h"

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

// === I2C / MCP23017 — JEDYNE zrodlo pinow I2C firmware (battery bierze je stad) ===
#define _IN_I2C_SDA_PCB  40
#define _IN_I2C_SCL_PCB  39
#define I2C_SDA   _IN_I2C_SDA_PCB
#define I2C_SCL   _IN_I2C_SCL_PCB
#define MCP_ADDR  0x20

// MCP23017 — wspoldzielony z camera (PWDN/RESET# na GPA6/GPA5) i diagnostyka ustawien.

// (src/input.h:188)
extern Adafruit_MCP23X17 _inMcp;

// (src/input.h:189)
extern bool _inMcpReady;

void inputActivityReset();

uint32_t inputLastActivity();

// Symuluje przytrzymanie klawisza k przez holdMs. WAZNE: _setBtn() w
// settings_screen.h dziala na zasadzie "trzymaj i powtarzaj co 200ms"
// (zeby dalo sie przytrzymac strzalke i przewijac liste) — NIE jest to
// pojedyncze wykrycie zbocza. Jesli holdMs >= 200ms, jedno zdalne
// "klikniecie" zostanie odczytane jako DWA (albo wiecej) powtorzen w tym
// samym oknie. 120ms daje spory zapas ponad skan (30ms) i asynchroniczny
// watek Zdalnej pomocy (patrz remote_session.h — v1.9.4+, UI juz nie
// blokuje sie na sieci, wiec nie trzeba tu dlugiego trzymania), a wciaz
// bezpiecznie ponizej progu powtorzenia.
void inputInjectKey(KalkKey k, uint32_t holdMs = 120);

bool remoteSessionActive();

void remoteSessionSetActive(bool v);

bool inputBegin();

// Czy MCP23017 (klawiatura) odpowiada. power.h nie usypia urzadzenia bez
// klawiatury — nie byloby czym go wybudzic.
bool inputIsReady();

void _inRawScan(bool pairPressed[100]);

// Ping z programatora (fw 2.3.9): po wlaczeniu inputScan() odpowiada na linie
// "KALKPING" na Serial -> "KALKPONG:<wersja>". Wolac PO oknie KALKPROV (app.cpp).
void serialPingEnable();

// Pełny skan + debounce. Wywoływać często z loop() (max raz na 30 ms).
// Gdy MCP23017 nie odpowiadal przy starcie — co ~1 s proba ponownego wykrycia.
void inputScan();

// Skan dla petli auto-sleep (power.h). Pojedynczy surowy skan BEZ debounce
// 2 skanow — przy okresie snu ~80 ms debounce wymagal trzymania klawisza
// ~160 ms, wiec krotkie tapniecie nie budzilo. Gdy jakis zmapowany klawisz
// jest wcisniety: stan debounce przyjmuje ten skan (klawisz od razu
// "trzymany") i wlacza polykanie klawisza budzacego (_inSwallowUntilRelease),
// zeby wybudzenie nie wykonalo akcji. Zwraca true = budzimy.
bool inputWakeScan();

// ---------------------------------------------------------------------
//  Drop-in replacement dla digitalRead(BTN_xx)
//  Auto-scan przy każdym wywołaniu (inputScan ma własny throttle 30ms),
//  dzięki czemu UI files w pętli `while (inputBtn(...) == LOW)` działają
//  bez konieczności ręcznego inputScan().
// ---------------------------------------------------------------------
int inputBtn(int pin);

// Czeka aż wszystkie wirtualne BTN zostaną puszczone — zastępuje typowe
// `while (digitalRead(BTN_xx) == LOW) delay(...);` z plików UI.
void inputWaitRelease();

// Zwraca true raz na każde naciśnięcie (edge detect z consume).
// Po naciśnięciu klawisz musi zostać puszczony zanim kolejny edge zadziała.
bool inputKeyConsume(KalkKey k);

// Czy klawisz jest aktualnie wciśnięty (level, nie edge).
bool inputKeyDown(KalkKey k);

// Zwraca pierwszy klawisz który dał edge (consume), KEY_NONE gdy brak.
// Użyteczne dla "naciśnij dowolny klawisz" / wybór panic key.
KalkKey inputAnyKeyConsume();

// Debug: zwraca aktualnie zwarte pary jako tablice 100 boolow
// (indeks = i*10+j, gdzie i<j to indeksy w _IN_KB_PINS).
// Robi wlasny pelen scan - blokujace ~3ms.
void inputDebugRawScan(bool pairPressed[100]);

// Pomocnik: zwraca etykiete pinu wg kbIdx (0-9 -> GPA0..GPB4)
const char* kalkPinLabel(uint8_t kbIdx);

// Etykieta tekstowa klawisza
const char* kalkKeyLabel(KalkKey k);
