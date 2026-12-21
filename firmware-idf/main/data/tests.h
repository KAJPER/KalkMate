#pragma once
// ========================================================================
// data/tests.h — sprawdziany (dev mode)
// Zrodlo: src/tests.h  |  Grupa portu: G6
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include "kalk/display.h"

void showTestsScreen(U8G2 &d);

// Pobranie /tests.json z serwera (Wi-Fi albo tunel BLE). -1 = blad, 0+ = liczba.
int testsSyncFromServer(const char* licenseCode, const char* apiKey);
