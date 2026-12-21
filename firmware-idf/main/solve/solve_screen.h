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
