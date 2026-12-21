#pragma once
// ========================================================================
// solve/offline_screen.h — menu i formularze solverow offline
// Zrodlo: src/solve_screen.h:2321-2943 (UI solverow offline)  |  Grupa portu: G4
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include "kalk/display.h"

// ---------------------------------------------------------------------------
// Offline — dispatcher: menu 9 narzedzi, wraca do siebie po kazdym policzeniu
// ---------------------------------------------------------------------------
void runOfflineSolver(U8G2 &d);
