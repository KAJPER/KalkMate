#pragma once
// ========================================================================
// data/factory_reset.h — reset fabryczny (dialog + czyszczenie NVS/SPIFFS)
// Zrodlo: src/factory_reset.h  |  Grupa portu: G5
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include "kalk/display.h"

// ---------------------------------------------------------------------
// Para przyciskow dialogu (jak w uiConfirm): "cancel" w ramce, "confirm"
// wypelniony, wysrodkowane, baseline y. Uzywane tez w settings_screen.h
// (Kolejka offline).
// ---------------------------------------------------------------------
void _frDrawButtons(U8G2& d, int y, const char* cancel, const char* confirm);

// ---------------------------------------------------------------------
// Pelny przebieg: potwierdzenie -> kasowanie -> restart.
// Wraca TYLKO gdy uzytkownik anulowal (zwraca false).
// ---------------------------------------------------------------------
bool factoryResetRun(U8G2& d, bool honorPanic);
