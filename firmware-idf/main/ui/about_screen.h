#pragma once
// ========================================================================
// ui/about_screen.h — ekran "O urzadzeniu"
// Zrodlo: src/about_screen.h  |  Grupa portu: G5
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include "kalk/display.h"

// ---------------------------------------------------------------------------
// showAboutScreen — wyswietla ekran "O programie" (3 strony, nawigacja przyciskami)
// Powraca do callera po nacisnieciu BTN_OK lub BTN_LEFT/BTN_UP na stronie 1,
// albo C/CE (BTN_BACK) na dowolnej stronie.
// ---------------------------------------------------------------------------
void showAboutScreen(U8G2 &display);
