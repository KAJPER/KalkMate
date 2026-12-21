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

// ---------------------------------------------------------------------
//  Wspolna weryfikacja obrazu — OTA Wi-Fi (otaInstall) i OTA przez telefon
//  (ble/ble_ota, docs/ble-protocol.md 11.1). Jedna implementacja kryptografii:
//  strumieniowe SHA-256 calego .bin + ECDSA P-256 kluczem _OTA_PUBLIC_KEY_PEM.
// ---------------------------------------------------------------------
struct OtaVerifier;
OtaVerifier* otaVerifyBegin();                       // nullptr = brak pamieci
void otaVerifyUpdate(OtaVerifier* v, const uint8_t* data, size_t len);
// Konczy SHA-256 (hashOut: 32 B, moze byc nullptr) i sprawdza podpis (base64 DER).
// Zwalnia v. Wynik: OTA_VERIFY_*.
enum : int { OTA_VERIFY_OK = 0, OTA_VERIFY_NO_SIG = 1, OTA_VERIFY_KEY = 2, OTA_VERIFY_BAD_SIG = 3 };
int otaVerifyFinish(OtaVerifier* v, const String& sigB64, uint8_t* hashOut);
void otaVerifyFree(OtaVerifier* v);
// Bramka baterii bez UI: true = >= 3,70 V albo ladowanie/USB (albo brak pomiaru).
bool otaBatteryGate(uint16_t* mvOut = nullptr);
// Wolac zaraz po Update.end() (przed restartem): ochrona przed boot-loopem.
bool otaMarkPendingValidation();
