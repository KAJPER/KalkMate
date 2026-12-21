#pragma once
// =====================================================================
//  cam_photos.h — zdjecia z testu kamery pobierane kablem przez programator
//
//  (Ten sam plik: src/ i firmware-idf/main/hw/.) camSelfTest() zostawia
//  zrobione zdjecia JPEG w PSRAM do konca okna prowizjonowania; potem sa
//  zwalniane. Poza tym oknem (czyli u klienta) nic nie da sie pobrac.
//
//  Protokol (linie tekstowe, pyta PC — zgubiona linia = PC pyta ponownie):
//    KALKPROV:IMG:LIST              -> KALKPROV:IMG:LIST:<n>[:<tryb>=<bajty>,...]
//    KALKPROV:IMG:GET:<nr>:<offset> -> do CAM_PHOTO_LINES linii
//                                      KALKPROV:IMG:D:<nr>:<offset>:<crc32 hex>:<base64>
//    KALKPROV:IMG:END               -> KALKPROV:IMG:END (zwalnia pamiec)
// =====================================================================
#if __has_include("kalk/core.h")
#include "kalk/core.h"
#else
#include <Arduino.h>
#endif
#include <cstdlib>
#include <esp_heap_caps.h>
#include <esp_rom_crc.h>
#include <mbedtls/base64.h>

#define CAM_PHOTO_MAX    6
#define CAM_PHOTO_CHUNK  768    // bajtow w linii (1024 znaki base64)
#define CAM_PHOTO_LINES  16     // linii na jedno pytanie

struct CamPhoto { uint8_t mode; uint8_t* buf; size_t len; };
inline CamPhoto _camPhotos[CAM_PHOTO_MAX] = {};
inline int      _camPhotoN = 0;

inline int camPhotosCount() { return _camPhotoN; }

inline void camPhotosFree() {
    for (int i = 0; i < _camPhotoN; i++) free(_camPhotos[i].buf);
    _camPhotoN = 0;
}

// Przejmuje bufor (malloc/ps_malloc). Bufor bywa duzo wiekszy od zdjecia
// (1.5 MB w trybach 3-5) — przycinany do faktycznego rozmiaru.
inline void camPhotosKeep(uint8_t mode, uint8_t* buf, size_t len) {
    if (!buf) return;
    if (!len || _camPhotoN >= CAM_PHOTO_MAX) { free(buf); return; }
    uint8_t* small = (uint8_t*)heap_caps_realloc(buf, len, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    _camPhotos[_camPhotoN++] = { mode, small ? small : buf, len };
}

// true = linia byla komenda KALKPROV:IMG: (obsluzona).
inline bool camPhotosHandle(const char* line) {
    static const char kPrefix[] = "KALKPROV:IMG:";
    if (strncmp(line, kPrefix, sizeof(kPrefix) - 1) != 0) return false;
    const char* cmd = line + sizeof(kPrefix) - 1;
    if (strcmp(cmd, "LIST") == 0) {
        char out[160];
        int p = snprintf(out, sizeof(out), "KALKPROV:IMG:LIST:%d", _camPhotoN);
        for (int i = 0; i < _camPhotoN && p < (int)sizeof(out) - 16; i++)
            p += snprintf(out + p, sizeof(out) - p, "%c%u=%u", i ? ',' : ':', (unsigned)_camPhotos[i].mode, (unsigned)_camPhotos[i].len);
        Serial.println(out);
    } else if (strcmp(cmd, "END") == 0) {
        camPhotosFree();
        Serial.println("KALKPROV:IMG:END");
    } else if (strncmp(cmd, "GET:", 4) == 0) {
        char* e = nullptr;
        const long idx = strtol(cmd + 4, &e, 10);
        size_t off = (e && *e == ':') ? (size_t)strtoul(e + 1, nullptr, 10) : (size_t)-1;
        if (idx < 0 || idx >= _camPhotoN || off >= _camPhotos[idx].len) { Serial.println("KALKPROV:IMG:ERR"); return true; }
        static char out[48 + (CAM_PHOTO_CHUNK + 2) / 3 * 4 + 4];
        const CamPhoto& ph = _camPhotos[idx];
        for (int k = 0; k < CAM_PHOTO_LINES && off < ph.len; k++) {
            const size_t n = ph.len - off < CAM_PHOTO_CHUNK ? ph.len - off : CAM_PHOTO_CHUNK;
            const uint32_t crc = esp_rom_crc32_le(0, ph.buf + off, n);
            const int p = snprintf(out, sizeof(out), "KALKPROV:IMG:D:%ld:%u:%08x:", idx, (unsigned)off, (unsigned)crc);
            size_t w = 0;
            if (mbedtls_base64_encode((unsigned char*)out + p, sizeof(out) - p, &w, ph.buf + off, n) != 0) return true;
            Serial.println(out);
            off += n;
        }
    }
    return true;
}
