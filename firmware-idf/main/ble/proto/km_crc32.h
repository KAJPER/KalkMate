#pragma once
// ========================================================================
// ble/proto/km_crc32.h — CRC32 IEEE 802.3 (jak zlib.crc32) dla protokolu BLE
// Czyste C++ bez zaleznosci od ESP-IDF (testy hostowe: test/host/).
// Specyfikacja: docs/ble-protocol.md rozdz. 6.1 (wektor CRC32("123456789")
// = 0xCBF43926 — Zalacznik A.0).
// ========================================================================
#include <cstddef>
#include <cstdint>

namespace km {

// Jednorazowo: CRC calego bufora.
uint32_t crc32(const void* data, size_t len);

// Przyrostowo: st = crc32Begin(); st = crc32Update(st, ...); crc = crc32End(st).
inline uint32_t crc32Begin() { return 0xFFFFFFFFu; }
uint32_t crc32Update(uint32_t state, const void* data, size_t len);
inline uint32_t crc32End(uint32_t state) { return state ^ 0xFFFFFFFFu; }

}  // namespace km
