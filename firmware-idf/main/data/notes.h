#pragma once
// ========================================================================
// data/notes.h — notatki offline + synchronizacja
// Zrodlo: src/notes.h (bez czesci w data/kalk_entries)  |  Grupa portu: G6
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include "kalk/display.h"

void showNotesScreen(U8G2 &d);

// Synchronizacja /notes.json z serwerem (Wi-Fi albo tunel BLE). -1 = blad,
// 0+ = liczba notatek. Eksport dla ble/ble_rpc (notes.sync/put/delete).
int notesSync(const char* licenseCode, const char* apiKey);
