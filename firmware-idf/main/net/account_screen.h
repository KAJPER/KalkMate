#pragma once
// ========================================================================
// net/account_screen.h — ekrany "Status konta" i "Device ID + QR"
// Zrodlo: src/account_screen.h  |  Grupa portu: G2
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include "kalk/display.h"

// Pokazuje status sparowania urzadzenia z kontem (Settings -> Status konta).
// Wymaga WiFi. Pyta serwer GET /api/device/account-status.
void showAccountStatusScreen(U8G2 &d);

void showDeviceIdQrScreen(U8G2 &d);
