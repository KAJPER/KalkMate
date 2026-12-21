#pragma once
// ========================================================================
// app/globals.h — globalny kontekst aplikacji: obiekt wyswietlacza i hooki z main.cpp
// Zrodlo: src/main.cpp (globalny u8g2, debounce menu, hooki ekranu)  |  Grupa portu: G6
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include "kalk/core.h"
#include "kalk/display.h"

// Jedyny obiekt wyswietlacza (U8G2_R2, CS=15, DC=2, RES=4 — patrz CLAUDE.md).
// Definicja w app/globals.cpp. Ekrany dostaja go jako U8G2& — NIE uzywaj
// tego globala w modulach poza app/ (wyjatek: hooki ponizej).
extern U8G2_SSD1322_NHD_256X64_F_4W_HW_SPI u8g2;

// Drop-in replacement dla btnPressed z test_ui.cpp — z debouncem na poziomie
// menu. Wirtualne BTN_xx są aktualizowane przez inputScan() w loop().
bool btnPressed(int pin);

// Hooki dla input/remote_session (dawniej forward-deklaracje w input.h).

uint8_t* remoteGetScreenBuffer();

void     remoteSendBuffer();

// Kod odblokowania AI dla device_account (kalkSettings.aiUnlockCode).

const char* _accGetUnlockCode();
