// ble/proto/km_stream.cpp — strumienie z oknem kredytowym (rozdz. 6.5).
#include "ble/proto/km_stream.h"

#include <cstring>

#include "ble/proto/km_crc32.h"

namespace km {

// =====================================================================
// StreamRx
// =====================================================================
void StreamRx::init(uint8_t* blockBuf, size_t blockCap) {
    buf_ = blockBuf;
    cap_ = blockCap;
}

void StreamRx::open(uint16_t chan, uint16_t gen, uint32_t startOff) {
    chan_ = chan;
    gen_ = gen;
    committed_ = startOff;
    expected_ = startOff;
    blockCrc_ = crc32Begin();
    nakSent_ = false;
    dupAckSent_ = false;
    finished_ = false;
}

StreamAction StreamRx::currentAck(StreamSink& sink) const {
    StreamAction a;
    a.kind = StreamAction::Ack;
    a.off = committed_;
    a.window = sink.window();
    a.finished = finished_;
    return a;
}

// Porzuc czesciowy blok i popros o nadanie od potwierdzonego offsetu.
// Uwaga: NAK niesie committed_ (poczatek bloku), bo nadawca przyjmuje NAK
// tylko rowny potwierdzonemu offsetowi (6.5 „musi rownac sie potwierdzone").
StreamAction StreamRx::nak(uint32_t nowMs) {
    expected_ = committed_;
    blockCrc_ = crc32Begin();
    StreamAction a;
    if (nakSent_ && (uint32_t)(nowMs - lastNakMs_) < kNakMinIntervalMs) return a;
    nakSent_ = true;
    lastNakMs_ = nowMs;
    a.kind = StreamAction::Nak;
    a.off = committed_;
    return a;
}

StreamAction StreamRx::onData(const FrameView& f, uint32_t nowMs, StreamSink& sink) {
    StreamAction none;
    const FrameHdr& h = f.h;
    if (h.type != T_DATA || h.chan != chan_) return none;
    if (h.seq != gen_) return none;   // stara generacja — bez odpowiedzi

    // Sonda przy oknie 0: DATA len=0 bez flag -> biezacy ACK.
    if (h.len == 0 && h.flags == 0) return currentAck(sink);
    // Po LAST: retransmisja (zgubiony ACK koncowy) — potwierdz ponownie.
    if (finished_) return currentAck(sink);

    if (h.off != expected_) {
        if (h.off > expected_) return nak(nowMs);
        // Duplikat juz potwierdzonych danych (np. ponowienie po zgubionym ACK):
        // przypomnij biezacy ACK, najwyzej raz na 500 ms.
        if (h.off + h.len <= committed_ &&
            (!dupAckSent_ || (uint32_t)(nowMs - lastDupAckMs_) >= kNakMinIntervalMs)) {
            dupAckSent_ = true;
            lastDupAckMs_ = nowMs;
            return currentAck(sink);
        }
        return none;
    }

    const bool blockEnd = (h.flags & F_BLOCK_END) != 0;
    const bool last = (h.flags & F_LAST) != 0;
    const size_t inBlock = expected_ - committed_;
    if (inBlock + h.len > cap_) return nak(nowMs);   // blok wiekszy niz bufor
    if (last && !blockEnd) return nak(nowMs);        // LAST wymaga BLOCK_END|CRC

    if (h.len) {
        memcpy(buf_ + inBlock, f.payload, h.len);
        blockCrc_ = crc32Update(blockCrc_, f.payload, h.len);
    }
    expected_ += h.len;
    if (!blockEnd) return none;

    if (!f.hasCrc || crc32End(blockCrc_) != f.crc) return nak(nowMs);

    const size_t n = expected_ - committed_;
    const char* err = sink.commit(committed_, buf_, n, last);
    if (err) {
        StreamAction r;
        r.kind = StreamAction::Rst;
        r.err = err;
        return r;
    }
    committed_ = expected_;
    blockCrc_ = crc32Begin();
    nakSent_ = false;
    if (last) finished_ = true;
    return currentAck(sink);
}

// =====================================================================
// StreamTx
// =====================================================================
void StreamTx::open(uint16_t chan, uint16_t gen, uint32_t startOff, uint32_t window, uint32_t block) {
    chan_ = chan;
    gen_ = gen;
    block_ = block ? block : kBlock;
    window_ = window;
    acked_ = startOff;
    sent_ = startOff;
    blockStart_ = startOff;
    crcState_ = crc32Begin();
    lastSent_ = false;
    done_ = false;
    timeouts_ = 0;
    probeSent_ = false;
    lastSendMs_ = 0;
}

void StreamTx::rewind() {
    sent_ = acked_;
    blockStart_ = acked_;
    crcState_ = crc32Begin();
    if (lastSent_ && acked_ < lastOff_) lastSent_ = false;
}

bool StreamTx::next(uint8_t* out, size_t cap, size_t maxPayload, uint32_t nowMs, StreamSource& src, size_t& outLen) {
    outLen = 0;
    if (done_ || lastSent_ || maxPayload == 0) return false;
    const uint32_t avail = src.avail();
    const bool ended = src.ended();
    const uint32_t inFlight = sent_ - acked_;

    FrameHdr h;
    h.type = T_DATA;
    h.chan = chan_;
    h.seq = gen_;
    h.off = sent_;

    // Koniec strumienia bez otwartego bloku (np. FIN po oproznieniu bufora):
    // pusta ramka LAST|BLOCK_END|CRC, CRC pustego bloku = 0.
    if (ended && sent_ == avail && sent_ == blockStart_) {
        h.flags = F_LAST | F_BLOCK_END | F_CRC;
        h.len = 0;
        outLen = encodeFrame(out, cap, h, nullptr, 0);
        if (!outLen) return false;
        lastSent_ = true;
        lastOff_ = sent_;
        lastSendMs_ = nowMs;
        return true;
    }

    if (window_ == 0) {
        // Okno 0: sonda co 2 s (DATA len=0 bez flag).
        if (probeSent_ && (uint32_t)(nowMs - lastProbeMs_) < kProbeIntervalMs) return false;
        probeSent_ = true;
        lastProbeMs_ = nowMs;
        h.flags = 0;
        h.len = 0;
        outLen = encodeFrame(out, cap, h, nullptr, 0);
        return outLen != 0;
    }
    if (inFlight >= window_ || sent_ >= avail) return false;

    size_t chunk = maxPayload;
    const uint32_t blockLimit = blockStart_ + block_;
    if (chunk > blockLimit - sent_) chunk = blockLimit - sent_;
    if (chunk > avail - sent_) chunk = avail - sent_;
    if (chunk > window_ - inFlight) chunk = window_ - inFlight;
    if (cap <= kHdrLen + kCrcLen) return false;
    if (chunk > cap - kHdrLen - kCrcLen) chunk = cap - kHdrLen - kCrcLen;
    if (chunk == 0) return false;

    uint8_t* payload = out + kHdrLen;   // dane czytamy prosto na miejsce w ramce
    const size_t got = src.read(sent_, payload, chunk);
    if (got == 0) return false;
    chunk = got;

    if (sent_ == blockStart_) crcState_ = crc32Begin();
    crcState_ = crc32Update(crcState_, payload, chunk);
    const uint32_t end = sent_ + (uint32_t)chunk;
    const bool last = ended && end == avail;
    // Blok konczy sie po block bajtach albo gdy nadawca nie ma wiecej danych (flush).
    // Errata p.2: blok konczy sie tez, gdy ramka wyczerpuje okno kredytowe
    // (inaczej okno niebedace wielokrotnoscia bloku blokuje transfer do timeoutu).
    const bool blockEnd = last || end == blockLimit || end == avail || inFlight + chunk == window_;
    h.flags = 0;
    if (blockEnd) h.flags |= F_BLOCK_END | F_CRC;
    if (last) h.flags |= F_LAST;
    h.len = (uint16_t)chunk;
    outLen = encodeFrame(out, cap, h, payload, crc32End(crcState_));
    if (!outLen) return false;
    sent_ = end;
    if (blockEnd) {
        blockStart_ = end;
        crcState_ = crc32Begin();
    }
    if (last) {
        lastSent_ = true;
        lastOff_ = end;
    }
    lastSendMs_ = nowMs;
    return true;
}

void StreamTx::onAck(uint32_t off, uint32_t window) {
    if (off < acked_ || off > sent_) return;   // spoza zakresu — ignoruj
    if (off > acked_) timeouts_ = 0;
    acked_ = off;
    window_ = window;
    if (window_ > 0) probeSent_ = false;
    if (lastSent_ && acked_ == lastOff_) done_ = true;
}

void StreamTx::onNak(uint32_t off) {
    if (off != acked_) return;   // 6.5: NAK musi rownac sie potwierdzonemu
    rewind();
}

bool StreamTx::tick(uint32_t nowMs) {
    if (done_) return true;
    const bool unacked = sent_ > acked_ || (lastSent_ && !done_);
    if (!unacked) return true;
    if ((uint32_t)(nowMs - lastSendMs_) < kAckTimeoutMs) return true;
    timeouts_++;
    if (timeouts_ >= kAckMaxTimeouts) return false;
    rewind();
    // Pusta ramka LAST bez potwierdzenia: nadaj ja ponownie.
    if (lastSent_ && sent_ == lastOff_) lastSent_ = false;
    lastSendMs_ = nowMs;
    return true;
}

}  // namespace km
