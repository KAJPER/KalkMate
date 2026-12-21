// ble/proto/km_frame.cpp — kodowanie/rozbior ramek (rozdz. 6.1–6.2).
#include "ble/proto/km_frame.h"

#include <cstring>

namespace km {

ParseResult parseFrame(const uint8_t* buf, size_t n, FrameView& out) {
    if (!buf || n < kHdrLen) return ParseResult::TooShort;
    out.h.type = buf[0];
    out.h.flags = buf[1];
    out.h.chan = getU16(buf + 2);
    out.h.seq = getU16(buf + 4);
    out.h.off = getU32(buf + 6);
    out.h.len = getU16(buf + 10);
    out.hasCrc = (out.h.flags & F_CRC) != 0;
    const size_t need = kHdrLen + out.h.len + (out.hasCrc ? kCrcLen : 0);
    if (n != need) return ParseResult::LenMismatch;
    out.payload = buf + kHdrLen;
    out.crc = out.hasCrc ? getU32(buf + kHdrLen + out.h.len) : 0;
    return ParseResult::Ok;
}

size_t encodeFrame(uint8_t* out, size_t cap, const FrameHdr& h, const uint8_t* payload, uint32_t crc) {
    const bool withCrc = (h.flags & F_CRC) != 0;
    const size_t need = kHdrLen + h.len + (withCrc ? kCrcLen : 0);
    if (!out || need > cap) return 0;
    if (h.len && !payload) return 0;
    out[0] = h.type;
    out[1] = h.flags;
    putU16(out + 2, h.chan);
    putU16(out + 4, h.seq);
    putU32(out + 6, h.off);
    putU16(out + 10, h.len);
    if (h.len) memmove(out + kHdrLen, payload, h.len);
    if (withCrc) putU32(out + kHdrLen + h.len, crc);
    return need;
}

bool frameTypeAllowed(uint8_t type, RxChar ch) {
    switch (type) {
        case T_REQ: case T_RESP: case T_EVT: case T_ERR:
            return ch == RxChar::CtrlRx;
        case T_DATA: case T_ACK: case T_NAK: case T_RST:
            return ch == RxChar::DataRx;
        default:
            return false;
    }
}

}  // namespace km
