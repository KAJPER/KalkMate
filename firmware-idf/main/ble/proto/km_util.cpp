// ble/proto/km_util.cpp — walidacja argumentow i helpery (czyste C++).
#include "ble/proto/km_util.h"

#include <cstring>

namespace km {

bool validDigitsCode(const char* s) {
    if (!s) return false;
    const size_t n = strlen(s);
    if (n < 1 || n > 11) return false;
    for (size_t i = 0; i < n; i++) {
        if (s[i] < '0' || s[i] > '9') return false;
    }
    return true;
}

bool validSsid(const char* s, size_t len) {
    return s && len >= 1 && len <= 32;
}

bool validWifiPass(const char* s, size_t len) {
    if (!s) return false;
    if (len == 0) return true;
    if (len == 64) {
        for (size_t i = 0; i < len; i++) {
            const char c = s[i];
            if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F'))) return false;
        }
        return true;
    }
    if (len < 8 || len > 63) return false;
    for (size_t i = 0; i < len; i++) {
        const uint8_t c = (uint8_t)s[i];
        if (c < 0x20 || c > 0x7E) return false;
    }
    return true;
}

bool parseVersion(const char* s, int out[3]) {
    if (!s) return false;
    int part = 0;
    int digits = 0;
    long v = 0;
    for (const char* p = s;; p++) {
        if (*p >= '0' && *p <= '9') {
            v = v * 10 + (*p - '0');
            if (++digits > 6) return false;
            continue;
        }
        if (digits == 0) return false;
        out[part++] = (int)v;
        if (*p == '\0') return part == 3;
        if (*p != '.' || part >= 3) return false;
        v = 0;
        digits = 0;
    }
}

int cmpVersion(const char* a, const char* b) {
    int va[3] = {0, 0, 0}, vb[3] = {0, 0, 0};
    if (!parseVersion(a, va)) va[0] = va[1] = va[2] = 0;
    if (!parseVersion(b, vb)) vb[0] = vb[1] = vb[2] = 0;
    for (int i = 0; i < 3; i++) {
        if (va[i] != vb[i]) return va[i] < vb[i] ? -1 : 1;
    }
    return 0;
}

// Wartosci = KalkKey z hw/input.h (static_assert w ble_rpc.cpp).
const KeyName kPanicKeys[9] = {
    {"MUL", 19}, {"MC", 20}, {"MR", 21}, {"MMINUS", 22}, {"MPLUS", 23},
    {"DIV", 24}, {"SQRT", 25}, {"PERCENT", 26}, {"MU", 27},
};

uint8_t panicKeyFromName(const char* name) {
    if (!name) return 0;
    for (const KeyName& k : kPanicKeys) {
        if (strcmp(k.name, name) == 0) return k.value;
    }
    return 0;
}

const char* panicKeyName(uint8_t value) {
    for (const KeyName& k : kPanicKeys) {
        if (k.value == value) return k.name;
    }
    return nullptr;
}

namespace {
const char* const kModes[] = {"off", "ai", "always"};
const char* const kNetPrefs[] = {"ask", "auto", "wifi", "phone"};

int indexOf(const char* const* arr, int n, const char* s) {
    if (!s) return -1;
    for (int i = 0; i < n; i++) {
        if (strcmp(arr[i], s) == 0) return i;
    }
    return -1;
}
}  // namespace

const char* bleModeName(uint8_t m) { return m < 3 ? kModes[m] : "ai"; }
int bleModeFromName(const char* s) { return indexOf(kModes, 3, s); }
const char* netPrefName(uint8_t p) { return p < 4 ? kNetPrefs[p] : "ask"; }
int netPrefFromName(const char* s) { return indexOf(kNetPrefs, 4, s); }

long utf16Length(const char* s, size_t len) {
    long units = 0;
    size_t i = 0;
    const uint8_t* p = (const uint8_t*)s;
    while (i < len) {
        const uint8_t c = p[i];
        size_t L;
        if (c < 0x80) L = 1;
        else if ((c & 0xE0) == 0xC0) L = 2;
        else if ((c & 0xF0) == 0xE0) L = 3;
        else if ((c & 0xF8) == 0xF0) L = 4;
        else return -1;
        if (i + L > len) return -1;
        for (size_t k = 1; k < L; k++) {
            if ((p[i + k] & 0xC0) != 0x80) return -1;
        }
        units += (L == 4) ? 2 : 1;   // znaki spoza BMP = para surogatow
        i += L;
    }
    return units;
}

size_t utf8Truncate(const char* s, size_t len, size_t maxBytes) {
    if (len <= maxBytes) return len;
    size_t n = maxBytes;
    // Cofnij sie do poczatku znaku (bajt nie-kontynuacyjny).
    while (n > 0 && ((uint8_t)s[n] & 0xC0) == 0x80) n--;
    return n;
}

namespace {
int hexNib(char c) {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
}
}  // namespace

bool hexDecode(const char* hex, uint8_t* out, size_t outLen) {
    if (!hex || strlen(hex) != outLen * 2) return false;
    for (size_t i = 0; i < outLen; i++) {
        const int hi = hexNib(hex[2 * i]), lo = hexNib(hex[2 * i + 1]);
        if (hi < 0 || lo < 0) return false;
        out[i] = (uint8_t)((hi << 4) | lo);
    }
    return true;
}

void hexEncode(const uint8_t* in, size_t n, char* out) {
    static const char d[] = "0123456789abcdef";
    for (size_t i = 0; i < n; i++) {
        out[2 * i] = d[in[i] >> 4];
        out[2 * i + 1] = d[in[i] & 15];
    }
    out[2 * n] = '\0';
}

long base64Decode(const char* in, size_t inLen, uint8_t* out, size_t outCap) {
    uint32_t acc = 0;
    int bits = 0;
    size_t n = 0;
    bool pad = false;
    for (size_t i = 0; i < inLen; i++) {
        const char c = in[i];
        int v;
        if (c >= 'A' && c <= 'Z') v = c - 'A';
        else if (c >= 'a' && c <= 'z') v = c - 'a' + 26;
        else if (c >= '0' && c <= '9') v = c - '0' + 52;
        else if (c == '+') v = 62;
        else if (c == '/') v = 63;
        else if (c == '=') { pad = true; continue; }
        else return -1;
        if (pad) return -1;   // dane po '='
        acc = (acc << 6) | (uint32_t)v;
        bits += 6;
        if (bits >= 8) {
            bits -= 8;
            if (n >= outCap) return -1;
            out[n++] = (uint8_t)((acc >> bits) & 0xFF);
        }
    }
    return (long)n;
}

const char* imgCheckDetail(ImgCheck r) {
    switch (r) {
        case ImgCheck::TooShort: return "short";
        case ImgCheck::Magic: return "magic";
        case ImgCheck::Chip: return "chip";
        case ImgCheck::AppDesc: return "app_desc";
        case ImgCheck::Version: return "version";
        default: return "";
    }
}

// Uklad (esp_image_format.h): esp_image_header_t 24 B (chip_id u16 @12),
// esp_image_segment_header_t 8 B, esp_app_desc_t @32: magic_word u32,
// secure_version u32, reserv1[2] u32, version[32] @48.
ImgCheck checkImageHeader(const uint8_t* buf, size_t len, const char* expectVersion) {
    if (!buf || len < kImgHeaderNeed) return ImgCheck::TooShort;
    if (buf[0] != kImgMagic) return ImgCheck::Magic;
    const uint16_t chip = (uint16_t)(buf[12] | (buf[13] << 8));
    if (chip != kChipIdEsp32s3) return ImgCheck::Chip;
    const uint32_t magic = (uint32_t)buf[32] | ((uint32_t)buf[33] << 8) | ((uint32_t)buf[34] << 16) | ((uint32_t)buf[35] << 24);
    if (magic != kAppDescMagic) return ImgCheck::AppDesc;
    char ver[33];
    memcpy(ver, buf + 48, 32);
    ver[32] = '\0';
    if (!expectVersion || strcmp(ver, expectVersion) != 0) return ImgCheck::Version;
    return ImgCheck::Ok;
}

int otaVersionPolicy(const char* current, const char* offered, bool downgrade) {
    const int c = cmpVersion(offered, current);
    if (c > 0) return 0;
    if (c == 0) return 1;
    return downgrade ? 3 : 2;
}

void bondIdFromHash(const uint8_t hash[32], char out[9]) {
    hexEncode(hash, 4, out);
}

}  // namespace km
