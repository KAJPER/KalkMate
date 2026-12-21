#pragma once
// ========================================================================
// ui/screen_test.h — test ekranu (Ustawienia -> Diagnostyka)
// Zrodlo: src/screen_test.h  |  Grupa portu: G5
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include "kalk/display.h"

// ---------------------------------------------------------------------------
// Publiczna funkcja
// ---------------------------------------------------------------------------
void showScreenTest(U8G2 &display);
