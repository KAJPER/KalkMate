#pragma once
// ========================================================================
// ble/proto/km_frame.h — ramka protokolu BLE (naglowek 12 B LE + payload
// + opcjonalny CRC32). docs/ble-protocol.md rozdz. 6.1–6.3.
// Czyste C++ (testy hostowe).
// ========================================================================
#include <cstddef>
#include <cstdint>

namespace km {

// ---- wersja protokolu (rozdz. 7.4) ----
constexpr int kProtoP  = 1;   // p
constexpr int kProtoPm = 1;   // pm (najstarsza obslugiwana)

// ---- typy ramek (6.2) ----
constexpr uint8_t T_REQ  = 0x01;
constexpr uint8_t T_RESP = 0x02;
constexpr uint8_t T_EVT  = 0x03;
constexpr uint8_t T_ERR  = 0x04;
constexpr uint8_t T_DATA = 0x10;
constexpr uint8_t T_ACK  = 0x11;
constexpr uint8_t T_NAK  = 0x12;
constexpr uint8_t T_RST  = 0x13;

// ---- flagi (6.3) ----
constexpr uint8_t F_FIRST     = 0x01;
constexpr uint8_t F_LAST      = 0x02;
constexpr uint8_t F_CRC       = 0x04;
constexpr uint8_t F_BLOCK_END = 0x08;

constexpr size_t kHdrLen = 12;
constexpr size_t kCrcLen = 4;
constexpr uint16_t kChanCtrl = 0;
constexpr uint16_t kChanReserved = 0xFFFF;

// ---- limity sesji (rozdz. 6, 9.1) ----
constexpr uint16_t kMinMtu = 104;            // ponizej: E_PROTO {detail:"mtu"}
constexpr size_t kMaxMsg = 32768;            // maxMsg w hello
constexpr uint32_t kBlock = 4096;            // block w hello
constexpr uint32_t kRxWindow = 16384;        // rxWindow w hello
constexpr uint32_t kReasmTimeoutMs = 2000;   // 6.4
constexpr uint32_t kAckTimeoutMs = 2000;     // 6.5
constexpr int kAckMaxTimeouts = 5;           // 6.5
constexpr uint32_t kNakMinIntervalMs = 500;  // 6.5
constexpr uint32_t kProbeIntervalMs = 2000;  // 6.5 (okno 0)
constexpr int kNakMaxNoProgress = 16;        // errata p.10: limit kolejnych NAK bez postepu

struct FrameHdr {
    uint8_t type = 0;
    uint8_t flags = 0;
    uint16_t chan = 0;
    uint16_t seq = 0;    // CTRL: id wiadomosci; strumien: generacja
    uint32_t off = 0;
    uint16_t len = 0;
};

struct FrameView {
    FrameHdr h;
    const uint8_t* payload = nullptr;
    bool hasCrc = false;
    uint32_t crc = 0;
};

enum class ParseResult : uint8_t { Ok, TooShort, LenMismatch };

// Rozbiera JEDNA ramke = jedna wartosc ATT (ramka nigdy nie jest dzielona
// miedzy operacje ATT, rozdz. 5) — n musi byc dokladnie 12+len(+4).
ParseResult parseFrame(const uint8_t* buf, size_t n, FrameView& out);

// Koduje ramke do out (cap B). Gdy F_CRC w h.flags — dopisuje crc.
// Zwraca liczbe bajtow albo 0 (za maly bufor / niespojne len).
size_t encodeFrame(uint8_t* out, size_t cap, const FrameHdr& h, const uint8_t* payload, uint32_t crc = 0);

// maxPayload = ATT_MTU - 3 - 12 - 4 (rozdz. 6.1). 0 gdy MTU za male.
inline size_t maxPayloadForMtu(uint16_t mtu) {
    return mtu >= kMinMtu ? (size_t)mtu - 3 - kHdrLen - kCrcLen : 0;
}

// Charakterystyki zapisywane przez telefon (kierunek do kalkulatora).
enum class RxChar : uint8_t { CtrlRx, DataRx };
// Czy typ ramki jest dozwolony na danej charakterystyce (6.2). Nieznany typ = false.
bool frameTypeAllowed(uint8_t type, RxChar ch);

inline bool isCtrlType(uint8_t t) { return t >= T_REQ && t <= T_ERR; }

// Little-endian helpery (wspolne dla ACK/okna).
inline void putU16(uint8_t* p, uint16_t v) { p[0] = (uint8_t)v; p[1] = (uint8_t)(v >> 8); }
inline void putU32(uint8_t* p, uint32_t v) {
    p[0] = (uint8_t)v; p[1] = (uint8_t)(v >> 8); p[2] = (uint8_t)(v >> 16); p[3] = (uint8_t)(v >> 24);
}
inline uint16_t getU16(const uint8_t* p) { return (uint16_t)(p[0] | (p[1] << 8)); }
inline uint32_t getU32(const uint8_t* p) {
    return (uint32_t)p[0] | ((uint32_t)p[1] << 8) | ((uint32_t)p[2] << 16) | ((uint32_t)p[3] << 24);
}

}  // namespace km
