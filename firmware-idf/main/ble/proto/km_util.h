#pragma once
// ========================================================================
// ble/proto/km_util.h — walidacja argumentow komend BLE i drobne helpery
// (rozdz. 8.2, 9.3–9.8, 11.3, 12.2). Czyste C++ (testy hostowe).
// ========================================================================
#include <cstddef>
#include <cstdint>

namespace km {

// Kod AI / panic: 1–11 cyfr (9.1 auth.unlock, 9.4).
bool validDigitsCode(const char* s);
// SSID 1–32 B; haslo: puste (otwarta), 8–63 drukowalne ASCII albo 64 hex (9.5).
bool validSsid(const char* s, size_t len);
bool validWifiPass(const char* s, size_t len);

// Wersja "X.Y.Z" (tylko cyfry). out[3]. false = zly format.
bool parseVersion(const char* s, int out[3]);
// <0, 0, >0. Zle formaty traktowane jak 0.0.0.
int cmpVersion(const char* a, const char* b);

// Klawisze panic (8.2): nazwy bez KEY_ i wartosci enumu KalkKey (hw/input.h).
// Wartosci zdublowane tutaj (czyste C++) — ble_rpc.cpp ma static_assert zgodnosci.
struct KeyName { const char* name; uint8_t value; };
extern const KeyName kPanicKeys[9];
// Nazwa -> wartosc (0 = nieznana/niedozwolona jako panic).
uint8_t panicKeyFromName(const char* name);
const char* panicKeyName(uint8_t value);   // nullptr = niedozwolony

// Tryb BLE (14.3 mode) i preferencja sieci (10.2 netPref).
const char* bleModeName(uint8_t m);        // "off"/"ai"/"always"
int bleModeFromName(const char* s);        // -1 = zly
const char* netPrefName(uint8_t p);        // "ask"/"auto"/"wifi"/"phone"
int netPrefFromName(const char* s);

// Liczba jednostek UTF-16 (JS String.length) dla napisu UTF-8 (12.2).
// -1 = niepoprawny UTF-8.
long utf16Length(const char* s, size_t len);
// Najdluzszy prefiks <= maxBytes konczacy sie na granicy znaku UTF-8.
size_t utf8Truncate(const char* s, size_t len, size_t maxBytes);

// Hex: 32 B SHA-256 <-> 64 znaki (male litery).
bool hexDecode(const char* hex, uint8_t* out, size_t outLen);   // dokladnie 2*outLen znakow
void hexEncode(const uint8_t* in, size_t n, char* out);         // out: 2n+1

// Base64 (standardowe, z '=' albo bez). Zwraca liczbe bajtow albo -1.
long base64Decode(const char* in, size_t inLen, uint8_t* out, size_t outCap);

// ---- obraz firmware (11.3, pierwszy blok) ----
constexpr uint8_t kImgMagic = 0xE9;
constexpr uint16_t kChipIdEsp32s3 = 0x0009;
constexpr uint32_t kAppDescMagic = 0xABCD5432;
constexpr size_t kImgHeaderNeed = 48 + 32;   // do konca esp_app_desc.version
constexpr uint32_t kImgMinSize = 64 * 1024;  // size musi byc > 64 KiB
constexpr uint32_t kImgMaxSize = 0x640000;   // rozmiar partycji app

enum class ImgCheck : uint8_t { Ok, TooShort, Magic, Chip, AppDesc, Version };
const char* imgCheckDetail(ImgCheck r);      // detail dla E_IMAGE
// Sprawdza naglowek obrazu (magic, chip_id, esp_app_desc.magic i version).
ImgCheck checkImageHeader(const uint8_t* buf, size_t len, const char* expectVersion);

// Polityka wersji OTA (11.3): 0 = OK (nowsza), 1 = ta sama (E_VERSION),
// 2 = starsza bez downgrade (E_VERSION), 3 = starsza z downgrade (OK + dodatkowy ekran).
int otaVersionPolicy(const char* current, const char* offered, bool downgrade);

// bondId: pierwsze 4 B SHA-256 (podaje wolajacy) jako 8 hex.
void bondIdFromHash(const uint8_t hash[32], char out[9]);

}  // namespace km
