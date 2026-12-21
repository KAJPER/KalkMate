#pragma once
// ========================================================================
// ui/settings_screen.h — ekran Ustawien + pomocnicze przyciski/rysowanie list
// Zrodlo: src/settings_screen.h:197-2110 (UI ustawien)  |  Grupa portu: G5
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include "kalk/display.h"

void showSettings(U8G2 &display);

// Pomocnicze — uzywane takze przez account_screen, remote_session i menu (app).

// Czeka na puszczenie klawiszy nawigacji — max 2 s (zablokowany/zwarty
// klawisz membrany nie moze zawiesic menu na zawsze).
void _setWaitRelease();

bool _setBtn(int pin);

void _setDrawRow(U8G2 &d, int row, bool sel, const uint8_t* icon, const char* label,
                        const char* value, bool chevron, int barVal);

void _setDrawScrollbar(U8G2 &d, int scroll, int count);
