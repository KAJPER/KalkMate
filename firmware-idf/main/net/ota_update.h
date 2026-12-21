#pragma once
// ========================================================================
// net/ota_update.h — OTA pull (/firmware/latest), podpis ECDSA, walidacja rollback
// Zrodlo: src/ota_update.h  |  Grupa portu: G2
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include "kalk/core.h"
#include "kalk/display.h"

struct OtaInfo {
    bool   available;     // true gdy nowa wersja > FW_VERSION
    String latestVersion; // wersja zwrocona przez serwer (lub pusta)
    String url;           // URL do .bin
    String notes;         // changelog / opis
    String sig;           // ECDSA P-256 base64 podpis SHA256(bin) (od v1.4.1)
    String error;         // pusty gdy OK, inaczej komunikat bledu
    String channel;       // kanal zwrocony przez serwer: "stable" / "beta" (fw 2.4.0)
    bool   downgrade;     // serwer proponuje powrot na nizsza wersje stabilna (fw 2.4.0)
};

// beta = true: kanal beta (ustawienie "Kanal aktualizacji", NVS kalkmate/otaBeta).
OtaInfo otaCheck(bool beta = false);

bool otaIsPendingValidation();

// Wolac po kazdej odpowiedzi HTTP 200 z api.kalkmate.pl. Pierwsze udane
// wywolanie w danym boocie zatwierdza firmware po OTA; kolejne to no-op.
void otaConfirmServerOk();

void otaBootCheck();

// ---------------------------------------------------------------------
//  otaInstall — pobiera .bin i wpisuje przez Update API
//  Streaming SHA-256 + ECDSA verify przed commit (od v1.4.1).
//  Pokazuje postep na OLED. Po sukcesie wywoluje ESP.restart().
// ---------------------------------------------------------------------
bool otaInstall(U8G2 &d, const String& binUrlIn, const String& sigB64 = "");
