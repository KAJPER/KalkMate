#pragma once
// ========================================================================
// app/config.h — stale kompilacji (serwer, wersja, klucz API)
// Zrodlo: src/main.cpp:33-47 + KALKMATE_HOST z src/wifi_persist.h
// Jedyne miejsce definicji tych makr — usun fallbacki "#ifndef FW_VERSION"
// itp. z przenoszonych plikow (about_screen, device_account, solve_screen).
// ========================================================================

// Od fw 2.1.0 caly ruch urzadzenia idzie na api.kalkmate.pl (DNS-only, cert
// Let's Encrypt) — kalkmate.pl moze trafic za proxy Cloudflare (inne CA).
#define KALK_SERVER_URL "https://api.kalkmate.pl"
// Host API urzadzenia (= host z KALK_SERVER_URL) — DNS warm-up, server_select.
#define KALKMATE_HOST "api.kalkmate.pl"
// Strona WWW dla przegladarki (QR do panelu itp.) — nie dla ruchu urzadzenia.
#define KALK_WEB_URL    "https://kalkmate.pl"

// Wersja firmware — INKREMENTUJ przed kazdym buildem wgrywanym przez OTA
// (CLAUDE.md). Porownywana z /firmware/latest w net/ota_update.
#define FW_VERSION "3.0.0"
#ifdef KALK_CAM_TEST_MODES
// env esp32s3-idf-camtest — NIE na OTA, NIE do klienta. Osobna nazwa, bo deploy.ps1
// podmienia kazde "#define FW_VERSION". CMakeLists.txt (PROJECT_VER) czyta ja stad.
#define KALK_TEST_VERSION "3.0.0-test"
#undef FW_VERSION
#define FW_VERSION KALK_TEST_VERSION
#endif

// Klucz API NIE jest w plaintexcie binarki — dekodowany z XOR w runtime.
// app/key_obfuscate.h jest w .gitignore; szablon: app/key_obfuscate.example.h.
#if __has_include("app/key_obfuscate.h")
#include "app/key_obfuscate.h"
#else
#error "Brak main/app/key_obfuscate.h — skopiuj app/key_obfuscate.example.h (atrapa) albo wygeneruj prawdziwy klucz"
#endif
#define KALK_API_KEY    kalkApiKey()

// Moc nadawania BLE (docs/ble-protocol.md 4.2, 18): +3 dBm dla advertisingu
// i polaczenia, nigdy powyzej +6 dBm (certyfikat CE modulu: BLE <= 10 dBm EIRP,
// antena 3,26 dBi; docs/ce-red-ble.md). Wartosc w dBm —
// ble/ble_core mapuje ja na esp_power_level_t.
#define KALK_BLE_TX_POWER_DBM 3
