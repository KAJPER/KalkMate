// ble/proto/km_ctrl.cpp — reasemblacja/fragmentacja wiadomosci CTRL (6.4).
#include "ble/proto/km_ctrl.h"

#include <cstring>

#include "ble/proto/km_crc32.h"

namespace km {

const char* ctrlErrName(CtrlErr e) {
    switch (e) {
        case CtrlErr::Proto: return "E_PROTO";
        case CtrlErr::TooBig: return "E_TOO_BIG";
        case CtrlErr::Crc: return "E_CRC";
        case CtrlErr::ReasmTimeout: return "E_REASM_TIMEOUT";
        default: return "";
    }
}

void CtrlReassembler::init(uint8_t* buf, size_t cap) {
    buf_ = buf;
    cap_ = cap;
    reset();
}

void CtrlReassembler::reset() {
    active_ = false;
    dropping_ = false;
    len_ = 0;
}

CtrlReassembler::Out CtrlReassembler::fail(uint16_t seq, CtrlErr e, bool swallowRest) {
    active_ = false;
    len_ = 0;
    dropping_ = swallowRest;
    dropSeq_ = seq;
    Out o;
    o.kind = Kind::Error;
    o.seq = seq;
    o.err = e;
    return o;
}

CtrlReassembler::Out CtrlReassembler::push(const FrameView& f, uint32_t nowMs) {
    Out none;
    const FrameHdr& h = f.h;
    if (!isCtrlType(h.type) || h.chan != kChanCtrl) return fail(h.seq, CtrlErr::Proto, false);
    const bool first = (h.flags & F_FIRST) != 0;
    const bool last = (h.flags & F_LAST) != 0;

    if (first) {
        // FIRST zeruje bufor (takze przerwana poprzednia wiadomosc).
        active_ = true;
        dropping_ = false;
        type_ = h.type;
        seq_ = h.seq;
        len_ = 0;
        if (h.off != 0) return fail(h.seq, CtrlErr::Proto, !last);
    } else {
        if (dropping_ && h.seq == dropSeq_) {
            if (last) dropping_ = false;
            return none;
        }
        if (!active_ || h.seq != seq_ || h.type != type_) return fail(h.seq, CtrlErr::Proto, !last);
        if (h.off != len_) return fail(h.seq, CtrlErr::Proto, !last);
    }
    if (len_ + h.len > cap_) return fail(h.seq, CtrlErr::TooBig, !last);
    if (h.len) memcpy(buf_ + len_, f.payload, h.len);
    len_ += h.len;
    lastMs_ = nowMs;
    if (!last) return none;

    // Ostatni fragment: LAST wymaga CRC calej wiadomosci.
    active_ = false;
    if (!f.hasCrc) return fail(h.seq, CtrlErr::Proto, false);
    if (crc32(buf_, len_) != f.crc) return fail(h.seq, CtrlErr::Crc, false);
    buf_[len_] = 0;   // wygodne dla parsera JSON (bufor ma cap+1)
    Out o;
    o.kind = Kind::Message;
    o.type = type_;
    o.seq = seq_;
    o.data = buf_;
    o.len = len_;
    return o;
}

CtrlReassembler::Out CtrlReassembler::tick(uint32_t nowMs) {
    if (active_ && (uint32_t)(nowMs - lastMs_) > kReasmTimeoutMs) {
        return fail(seq_, CtrlErr::ReasmTimeout, true);
    }
    return Out();
}

void CtrlFragmenter::begin(uint8_t type, uint16_t seq, const uint8_t* msg, size_t len, size_t maxPayload) {
    type_ = type;
    seq_ = seq;
    msg_ = msg;
    len_ = len;
    off_ = 0;
    maxPayload_ = maxPayload;
    crc_ = crc32(msg, len);
    done_ = (maxPayload == 0);
}

bool CtrlFragmenter::next(uint8_t* out, size_t cap, size_t& outLen) {
    outLen = 0;
    if (done_) return false;
    const size_t rest = len_ - off_;
    const size_t chunk = rest < maxPayload_ ? rest : maxPayload_;
    FrameHdr h;
    h.type = type_;
    h.chan = kChanCtrl;
    h.seq = seq_;
    h.off = (uint32_t)off_;
    h.len = (uint16_t)chunk;
    h.flags = 0;
    if (off_ == 0) h.flags |= F_FIRST;
    const bool last = (off_ + chunk == len_);
    if (last) h.flags |= F_LAST | F_CRC;
    outLen = encodeFrame(out, cap, h, msg_ + off_, crc_);
    if (!outLen) { done_ = true; return false; }
    off_ += chunk;
    if (last) done_ = true;
    return true;
}

}  // namespace km
