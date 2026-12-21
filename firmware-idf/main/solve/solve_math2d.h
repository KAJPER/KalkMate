#pragma once
// ========================================================================
// solve/solve_math2d.h — rozwiazania ze wzorami 2D (LaTeX $...$)
// Zrodlo: src/solve_math2d.h  |  Grupa portu: G4
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include "kalk/display.h"

// Uklad calego rozwiazania. false = brak pamieci (wolajacy uzywa starego widoku).
bool _m2dLayout(U8G2 &d, const char* sol);

void _solDisplaySolution2D(U8G2 &d, const char* title, int startRow);
