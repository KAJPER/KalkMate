// ble/proto/km_crc32.cpp — CRC32 IEEE (wielomian odwrocony 0xEDB88320),
// tablica 256 wpisow liczona przy pierwszym uzyciu (1 KB, .bss).
#include "ble/proto/km_crc32.h"

namespace km {

namespace {

uint32_t s_table[256];
bool s_ready = false;

void buildTable() {
    for (uint32_t i = 0; i < 256; i++) {
        uint32_t c = i;
        for (int k = 0; k < 8; k++) c = (c & 1u) ? (0xEDB88320u ^ (c >> 1)) : (c >> 1);
        s_table[i] = c;
    }
    s_ready = true;
}

}  // namespace

uint32_t crc32Update(uint32_t state, const void* data, size_t len) {
    if (!s_ready) buildTable();   // wyscig dwoch watkow niegrozny: ten sam wynik
    const uint8_t* p = static_cast<const uint8_t*>(data);
    for (size_t i = 0; i < len; i++) state = s_table[(state ^ p[i]) & 0xFFu] ^ (state >> 8);
    return state;
}

uint32_t crc32(const void* data, size_t len) {
    return crc32End(crc32Update(crc32Begin(), data, len));
}

}  // namespace km
