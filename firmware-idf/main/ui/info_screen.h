#pragma once
// ========================================================================
// ui/info_screen.h — ekran informacji/pomocy
// Zrodlo: src/info_screen.h  |  Grupa portu: G5
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include "kalk/display.h"

// ---------------------------------------------------------------------------
// Publiczna funkcja — glowny punkt wejscia
// ---------------------------------------------------------------------------
void showInfo(U8G2 &display);
