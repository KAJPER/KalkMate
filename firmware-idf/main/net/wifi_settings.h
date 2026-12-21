#pragma once
// ========================================================================
// net/wifi_settings.h — ekran WiFi + klawiatura ekranowa
// Zrodlo: src/wifi_settings.h  |  Grupa portu: G2
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include "kalk/display.h"

// ---------------------------------------------------------------------------
// Glowna petla klawiatury
// ---------------------------------------------------------------------------
bool _runKeyboard(U8G2 &d, char* outBuf, int bufSize, const char* label = nullptr,
                         bool mask = false);

// ---------------------------------------------------------------------------
// Publiczna funkcja — glowny punkt wejscia
// ---------------------------------------------------------------------------
void showWifiSettings(U8G2 &display);
