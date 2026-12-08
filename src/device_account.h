#pragma once
// device_account.h — komunikacja z serwerem o stanie sparowania urzadzenia.
//
// Dwie publiczne funkcje:
//   accountRegister()      — POST /api/device/register (zglasza deviceId + unlockCode)
//   accountFetchStatus(s)  — GET  /api/device/account-status (czy sparowane, email, licencja)
//
// Pierwsza wymaga aktywnego WiFi. Druga tez. Funkcje sa nieblokujace dlugo
// (timeout 8s).

#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include "wifi_persist.h"    // wifiSaveLicense, wifiSaveDeviceToken
#include "kalkmate_certs.h"  // KALKMATE_CA_CERT
#include "event_log.h"       // logEvent* / logEventRead / logEventClear

// Forward decl struktury kalkSettings — definicja w settings_screen.h, ale
// nie includujemy go zeby uniknac cyklu. Wymagamy tylko pola aiUnlockCode.
struct KalkMateSettings;
extern KalkMateSettings kalkSettings;
// Helper inline: wyciaga unlock code (forward usage przez wskaznik na char[12])
extern const char* _accGetUnlockCode();

#ifndef KALK_SERVER_URL
#define KALK_SERVER_URL "https://twojserwer.pl"
#endif
#ifndef KALK_API_KEY
#define KALK_API_KEY ""
#endif

#ifndef FW_VERSION
#define FW_VERSION "0.0.0"
#endif

// otaConfirmServerOk() — walidacja firmware po OTA (pierwsza odpowiedz 200
// z api.kalkmate.pl). W main.cpp ota_update.h jest juz wlaczony wczesniej przez
// settings_screen.h (pragma once => tu no-op).
#include "ota_update.h"

// Pomocnik: deviceId (MAC). Zdefiniowany rowniez w solve_screen.h pod
// taka sama nazwa _solDeviceId — zeby uniknac duplikatu uzywamy lokalnej.
static inline String _accDeviceId() {
    uint8_t mac[6];
    esp_read_mac(mac, ESP_MAC_WIFI_STA);
    char buf[16];
    snprintf(buf, sizeof(buf), "%02X%02X%02X%02X%02X%02X",
             mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]);
    return String(buf);
}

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

// POST /api/device/register — kalkulator zglasza swoj unlockCode i fwVersion.
// Przy pierwszej rejestracji serwer zwraca deviceToken, ktory zapisujemy w NVS
// i wysylamy przy kazdej kolejnej probie (weryfikacja tozsamosci urzadzenia).
//
// Wspolne ustawienia klienta TLS dla device_account (fw 2.2.0):
//  - setTimeout przyjmuje SEKUNDY (wczesniej 8000 = 8000 s; nieszkodliwe, bo
//    HTTPClient i tak nadpisywal, ale mylace),
//  - setHandshakeTimeout: domyslnie 120 s — na slabym lacu urzadzenie wisialo
//    do 2 minut na jednym handshake'u.
static inline void _accSetupClient(WiFiClientSecure& c) {
    c.setCACert(KALKMATE_CA_CERT);
    c.setTimeout(8);
    c.setHandshakeTimeout(15);
}

// Kod HTTP ostatniego POST /register (<=0 = brak odpowiedzi serwera).
static int _accLastRegCode = 0;

// sc/sh (opcjonalne): wspolny klient + HTTPClient z keep-alive — register i
// account-status ida wtedy jednym polaczeniem TLS (accountRegisterOnce),
// zamiast dwoch pelnych handshake'ow (~0.5-1.5 s mniej na slabym lacu).
inline bool accountRegister(WiFiClientSecure* sc = nullptr, HTTPClient* sh = nullptr) {
    _accLastRegCode = 0;
    if (WiFi.status() != WL_CONNECTED) return false;
    if (!wifiEnsureDns()) return false;   // realny DNS (3 strategie) zamiast czekac na timeout w HTTPClient

    WiFiClientSecure localClient;
    HTTPClient localHttp;
    WiFiClientSecure& client = sc ? *sc : localClient;
    HTTPClient& http = sh ? *sh : localHttp;
    if (!sc) _accSetupClient(client);

    http.setReuse(sh != nullptr);
    http.setTimeout(8000);
    http.setConnectTimeout(12000);   // domyslnie 5000 ms zrywalo polaczenie na slabym lacu (RSSI -60..-70)

    String url = String(KALK_SERVER_URL) + "/api/device/register";
    if (!http.begin(client, url)) return false;

    http.addHeader("Content-Type", "application/json");
    http.addHeader("x-api-key", KALK_API_KEY);

    // Wyslij token jesli mamy go w NVS (weryfikacja tozsamosci)
    char devToken[68] = "";
    wifiLoadDeviceToken(devToken, sizeof(devToken));
    if (devToken[0]) http.addHeader("x-device-token", devToken);

    // K5: po resecie fabrycznym serwer ma odpiac urzadzenie od konta.
    const bool factoryUnpair = wifiFactoryUnpairPending();
    if (factoryUnpair) http.addHeader("x-factory-reset", "1");

    // Doczep zaleglosci z event_log.h (bledy/resety od ostatniej udanej
    // rejestracji) — prosty JSON-escape (" \ i nowa linia -> \n), reszta
    // bajtow juz jest "czysta" (logEvent() nie wpuszcza | ani \n do srodka).
    static char evlog[_EVLOG_MAX_BYTES + 1];   // static: 3 KB na stosie loopTask + TLS = przepelnienie
    size_t evlogLen = logEventRead(evlog, sizeof(evlog));
    String logsEscaped;
    if (evlogLen) {
        logsEscaped.reserve(evlogLen + 16);
        for (size_t i = 0; i < evlogLen; i++) {
            char c = evlog[i];
            if (c == '"' || c == '\\') { logsEscaped += '\\'; logsEscaped += c; }
            else if (c == '\n') logsEscaped += "\\n";
            else if ((uint8_t)c >= 0x20) logsEscaped += c;
        }
    }

    String body = "{\"deviceId\":\"" + _accDeviceId()
                + "\",\"unlockCode\":\"" + String(_accGetUnlockCode())
                + "\",\"firmwareVersion\":\"" + String(FW_VERSION)
                + "\",\"logs\":\"" + logsEscaped
                + "\"}";

    int code = http.POST(body);
    _accLastRegCode = code;
    String resp = http.getString();
    http.end();

    if (code == 200) {
        otaConfirmServerOk();   // TLS + serwer dzialaja => firmware po OTA OK
        if (evlogLen) logEventClear();   // serwer potwierdzil odbior (200) — wyczysc
        if (factoryUnpair && wifiClearFactoryUnpair()) {
            Serial.println("[account] serwer potwierdzil reset fabryczny (unpair)");
        }
    }

    if (code != 200 || resp.indexOf("\"ok\":true") < 0) return false;

    // Zapisz/zaktualizuj token jesli serwer go zwrocil
    auto extractStr = [&](const char* key) -> String {
        String pat = String("\"") + key + "\":\"";
        int s = resp.indexOf(pat);
        if (s < 0) return "";
        s += pat.length();
        int e = resp.indexOf("\"", s);
        return (e > s) ? resp.substring(s, e) : "";
    };
    String newToken = extractStr("deviceToken");
    if (newToken.length() == 64) {
        if (wifiSaveDeviceToken(newToken.c_str())) {
            Serial.printf("[account] deviceToken zapisany w NVS\n");
        }
        // przy bledzie wifiSaveDeviceToken sam loguje (bez wartosci)
    }

    return true;
}

// GET /api/device/account-status — pobierz status sparowania.
// Wypelnia AccountStatus. Zwraca false przy bledzie sieci.
inline bool accountFetchStatus(AccountStatus& out, WiFiClientSecure* sc = nullptr, HTTPClient* sh = nullptr) {
    out.ok = false;
    out.paired = false;
    out.hasLicense = false;
    out.daysLeft = -1;
    out.error = "";

    if (WiFi.status() != WL_CONNECTED) {
        out.error = "Brak WiFi";
        return false;
    }
    if (!wifiEnsureDns()) {
        out.error = "Brak DNS";
        return false;
    }

    WiFiClientSecure localClient;
    HTTPClient localHttp;
    WiFiClientSecure& client = sc ? *sc : localClient;
    HTTPClient& http = sh ? *sh : localHttp;
    if (!sc) _accSetupClient(client);

    http.setReuse(false);   // ostatnie zadanie w sesji — zamknij polaczenie po odpowiedzi
    http.setTimeout(8000);
    http.setConnectTimeout(12000);   // domyslnie 5000 ms zrywalo polaczenie na slabym lacu (RSSI -60..-70)

    String url = String(KALK_SERVER_URL) + "/api/device/account-status";
    if (!http.begin(client, url)) {
        out.error = "Init HTTP nieudany";
        return false;
    }

    http.addHeader("x-api-key", KALK_API_KEY);
    http.addHeader("x-device-id", _accDeviceId());
    {
        char devToken[68] = "";
        wifiLoadDeviceToken(devToken, sizeof(devToken));
        if (devToken[0]) http.addHeader("x-device-token", devToken);
    }

    int code = http.GET();
    String resp = http.getString();
    http.end();

    if (code != 200) {
        out.error = "HTTP " + String(code);
        return false;
    }
    otaConfirmServerOk();   // TLS + serwer dzialaja => firmware po OTA OK

    // Bardzo prosty parser bez ArduinoJson (jak w innych modulach KalkMate).
    out.aiModel = "";
    out.aiMode  = "";
    out.ok = (resp.indexOf("\"ok\":true") >= 0);
    out.paired = (resp.indexOf("\"paired\":true") >= 0);

    auto extract = [&](const char* key) -> String {
        String pattern = String("\"") + key + "\":\"";
        int s = resp.indexOf(pattern);
        if (s < 0) return "";
        s += pattern.length();
        int e = resp.indexOf("\"", s);
        if (e < 0) return "";
        return resp.substring(s, e);
    };
    auto extractInt = [&](const char* key, int def) -> int {
        String pattern = String("\"") + key + "\":";
        int s = resp.indexOf(pattern);
        if (s < 0) return def;
        s += pattern.length();
        int e = s;
        while (e < (int)resp.length() && (resp[e] == '-' || isdigit(resp[e]))) e++;
        if (e == s) return def;
        return resp.substring(s, e).toInt();
    };

    out.userEmail     = extract("userEmail");
    out.licenseCode   = extract("code");
    out.licenseStatus = extract("status");
    out.aiModel       = extract("aiModel");
    out.aiMode        = extract("aiMode");
    if (out.licenseCode.length() > 0) {
        out.hasLicense = true;
        // AUTO-SYNC do NVS — serwer wie jaka jest licencja, urzadzenie
        // od teraz tez. Bez tego solve_screen wysyla pusty x-license-key
        // i serwer odrzuca jako "nieprawidlowy klucz".
        char saved[40] = "";
        wifiLoadLicense(saved, sizeof(saved));
        if (strcmp(saved, out.licenseCode.c_str()) != 0) {
            wifiSaveLicense(out.licenseCode.c_str());
            Serial.println("[account] licencja zapisana w NVS");
        }
    }
    out.daysLeft = extractInt("daysLeft", -1);

    return true;
}

// Wygodny helper: rejestruj raz na power-up + pobierz licencje z serwera
// do NVS, zeby solve_screen mogl ja wyslac w x-license-key headerze.
// Wolac zewszad gdzie WiFi jest aktywne.
//
// fw 2.2.0:
//  - jedno polaczenie TLS na register + account-status (keep-alive),
//  - blokada: moze ja wolac zadanie w tle (accountRegisterAsync) i watek UI
//    jednoczesnie — drugi czeka na wynik pierwszego zamiast robic drugi raz,
//  - po odpowiedzi serwera innej niz sukces (np. 4xx/5xx) kolejna proba
//    najwczesniej po 10 min — wczesniej KAZDE "Rozwiaz" robilo pelna
//    rejestracje od nowa (2 handshake'i). Bledy transportu (brak odpowiedzi,
//    WiFi wylaczone w trybie zdjecia) nie wlaczaja tej przerwy.
static volatile bool     _accDone = false;
static volatile uint32_t _accLock = 0;
static uint32_t          _accServerFailAt = 0;

inline bool accountRegisterDone() { return _accDone; }
inline bool accountRegisterBusy() { return _accLock != 0; }

inline bool accountRegisterOnce() {
    if (_accDone) return true;
    while (__sync_lock_test_and_set(&_accLock, 1)) {
        delay(50);
        if (_accDone) return true;
    }
    bool ok = _accDone;
    if (!ok && !(_accServerFailAt && millis() - _accServerFailAt < 10UL * 60UL * 1000UL)) {
        WiFiClientSecure client;
        _accSetupClient(client);
        HTTPClient http;
        uint32_t t0 = millis();
        if (accountRegister(&client, &http)) {
            _accDone = true;
            _accServerFailAt = 0;
            ok = true;
            // Po rejestracji - pobierz licencje z serwera (to samo polaczenie).
            // accountFetchStatus robi wifiSaveLicense() automatycznie.
            AccountStatus st;
            accountFetchStatus(st, &client, &http);
            Serial.printf("[account] register+status %lu ms\n", (unsigned long)(millis() - t0));
        } else if (_accLastRegCode > 0) {
            // Serwer odpowiedzial, ale nie sukcesem — nie powtarzaj co solve.
            _accServerFailAt = millis() | 1;
        }
        http.end();
        client.stop();
    }
    __sync_lock_release(&_accLock);
    return ok;
}

// Rejestracja w tle (osobne zadanie, Core 0) — np. w menu AI po polaczeniu
// albo zaraz po wyswietleniu odpowiedzi. No-op gdy zrobione albo juz trwa.
static void _accAsyncTask(void*) {
    accountRegisterOnce();
    vTaskDelete(nullptr);
}
inline void accountRegisterAsync() {
    if (_accDone || _accLock || WiFi.status() != WL_CONNECTED) return;
    xTaskCreatePinnedToCore(_accAsyncTask, "accReg", 16384, nullptr, 1, nullptr, 0);
}
