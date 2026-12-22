#pragma once
// ========================================================================
// net/device_account.h — rejestracja urzadzenia + status konta
// Zrodlo: src/device_account.h  |  Grupa portu: G2
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include "kalk/core.h"

// Klient TLS/HTTP z warstwy platformy (kalk/http.h) — tu tylko wskazniki.
class WiFiClientSecure;
class HTTPClient;

// Status konta odczytany z serwera.
struct AccountStatus {
    bool   ok;            // czy fetch sie powiodl
    bool   paired;        // czy device jest sparowane z kontem
    String userEmail;     // email konta (pusty gdy !paired)
    bool   hasLicense;    // czy konto ma licencje
    String licenseCode;
    String licenseStatus; // "trial" | "active" | "expired"
    int    daysLeft;      // -1 jesli niedostepne
    String aiModel;       // aktywny model AI, np. "google/gemini-2.5-pro"
    String aiMode;        // tryb: "detailed" | "calc_only" | "result_only"
    String error;
};

// sc/sh (opcjonalne): wspolny klient + HTTPClient z keep-alive — register i
// account-status ida wtedy jednym polaczeniem TLS (accountRegisterOnce),
// zamiast dwoch pelnych handshake'ow (~0.5-1.5 s mniej na slabym lacu).
bool accountRegister(WiFiClientSecure* sc = nullptr, HTTPClient* sh = nullptr);

// GET /api/device/account-status — pobierz status sparowania.
// Wypelnia AccountStatus. Zwraca false przy bledzie sieci.
bool accountFetchStatus(AccountStatus& out, WiFiClientSecure* sc = nullptr, HTTPClient* sh = nullptr);

bool accountRegisterDone();

bool accountRegisterOnce();

// Zglasza obecny kod AI, jesli serwer go jeszcze nie zna.
bool accountReportCode();
