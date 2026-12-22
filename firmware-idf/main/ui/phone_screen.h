#pragma once
// ========================================================================
// ui/phone_screen.h — Ustawienia -> Telefon (BLE): parowanie z kodem na
// OLED, sparowane telefony, tryb Bluetooth, wysylka zadan; dialogi modalne
// w imieniu telefonu; ekrany wyboru transportu dla solve (docs/ble-protocol.md
// 4.3, 9.4, 10.3, 11.3). Tylko deklaracje publiczne.
// ========================================================================
#include <cstdint>

#include "kalk/display.h"

struct BleModal;

// Ustawienia -> WiFi i konto -> Telefon.
void showPhoneScreen(U8G2& d);
// Po wpisaniu kodu AI: „Polaczyc z telefonem?” (tylko bez sparowanego telefonu, do odmowy).
void phoneOfferSetup(U8G2& d);

// Dialog modalny zlecony przez telefon (wolane z bleModalRun w watku UI).
// Zwraca 1 = OK, -1 = anulowano, -2 = timeout/anulowane przez telefon, -3 = blad zapisu.
int phoneRunModal(U8G2& d, BleModal& m, volatile bool* cancel);
// Ekran postepu OTA przez telefon (po potwierdzeniu ota.prepare).
void phoneOtaProgress(U8G2& d);
// „Wyslac N zaleglych zadan przez telefon?" (10.5) — po OK wysyla kolejke.
void phoneOfferQueue(U8G2& d);

// Ekrany 10.3 dla solve (wybor transportu).
bool phoneAskRelay(U8G2& d);                    // „Brak Wi-Fi / Wyslac przez telefon?" OK/C
bool phoneWaitForPhone(U8G2& d, uint32_t ms);   // „Czekam na telefon..." (C/CE = do kolejki)
void phoneShowOffline(U8G2& d);                 // „Telefon bez internetu"
