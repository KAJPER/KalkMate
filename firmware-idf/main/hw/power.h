#pragma once
// ========================================================================
// hw/power.h — auto-sleep OLED/boost/WiFi, watchdog VBAT
// Zrodlo: src/power.h  |  Grupa portu: G1
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include "kalk/core.h"
#include "kalk/display.h"

// Pin EN boosta MT3608 (12V dla OLED). MUSI byc rowny KALK_BOOST_EN_PIN
// z main.cpp — tamto makro jest definiowane dopiero PO wszystkich include,
// wiec power.h go nie widzi.
//   PCB v4 (S3): GPIO47 bezposrednio.
#define _PWR_BOOST_EN_PIN  47

// (src/power.h:47)
extern U8G2* _powerU8g2;

// Ustaw globalny pointer do OLED — wolane raz w main.cpp setup()
void powerSetU8g2(U8G2 *p);

// Wylacz/wlacz auto-sleep w ramach biezacego ekranu (np. wyswietlanie
// dlugiej odpowiedzi AI gdzie user czyta dluzszy czas bez klikania)
void powerSetInhibit(bool b);

// Tryb kalkulatora (wolane z calculator.h przy wejsciu/wyjsciu z
// runCalculator). W trybie kalkulatora wybudzenie NIE wlacza WiFi —
// kalkulator go nie potrzebuje, a radio to ~80mA i peak pradu (brownout).
void powerSetCalculatorMode(bool on);

// Minimalny czas bezczynnosci przed snem dla ekranow "do czytania"
// (notatki, sprawdziany) — zamiast trwalej blokady snu (powerSetInhibit),
// ktora przy zapomnianym urzadzeniu rozladowywala baterie. 0 = wylacz.
// Efektywny timeout = max(ustawienie uzytkownika, ms).
void powerSetMinTimeout(uint32_t ms);

// Ekran "niska bateria" (wspolny: wylaczenie krytyczne tutaj + ekran przy
// starcie / watchdog VBAT w main.cpp). Ikona pustej baterii + tytul duzym
// fontem, pod linia napiecie i podpowiedz. Rysuje caly ekran (z sendBuffer).
void powerDrawLowBatteryScreen(U8G2 &d, uint16_t mv, const char* title, const char* hint);

// Sprawdza czy nadszedl czas snu. Jesli tak:
//   - Wylacza OLED (+ boost na PCB v4) i WiFi
//   - Wchodzi w petle light sleep (ESP32 spi co 80ms, sprawdza klawiature)
//   - Po klawiszu: budzi OLED, zwraca true (caller przerysowuje ekran)
bool powerCheckSleep();
