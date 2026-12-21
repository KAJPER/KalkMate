#pragma once
// ========================================================================
// solve/solve_screen.h — ekran "Rozwiaz zadanie": tekst/zdjecie -> AI, historia, kolejka
// Zrodlo: src/solve_screen.h (bez 44-855 i 2321-2943)  |  Grupa portu: G3
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include "kalk/display.h"

// ---------------------------------------------------------------------------
// Publiczna funkcja — glowny punkt wejscia
// ---------------------------------------------------------------------------
void showSolveScreen(U8G2 &display);

// Laczenie z zapisana siecia WiFi ta sama sciezka co przy rozwiazywaniu zadania
// (ekran postepu, C/CE = anuluj, komunikat bledu, rejestracja urzadzenia).
// true = polaczono; false = brak sieci / blad / anulowano / panic.
// Po pracy sieciowej wolac kalkWifiPsNormal() (powrot do modem sleep).
bool kalkEnsureWifi(U8G2 &display);
void kalkWifiPsNormal();

// Wysyla kolejke offline (przez telefon, gdy Wi-Fi niepolaczone) — BLE 10.5.
void solveFlushQueue(U8G2 &display);
