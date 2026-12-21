// Zgodnosc z implementacja referencyjna tools/ble-sim/kmproto (Python):
// wypisuje ramki (hex, po jednej w linii) dla ustalonych scenariuszy;
// interop.py generuje to samo w kmproto i porownuje bajt po bajcie.
#include <cstdio>
#include <cstring>
#include <vector>

#include "ble/proto/km_ctrl.h"
#include "ble/proto/km_frame.h"
#include "ble/proto/km_stream.h"
#include "ble/proto/km_util.h"

using namespace km;

static void hexLine(const char* tag, const uint8_t* b, size_t n) {
    printf("%s ", tag);
    for (size_t i = 0; i < n; i++) printf("%02x", b[i]);
    printf("\n");
}

struct Src : StreamSource {
    std::vector<uint8_t> d;
    size_t read(uint32_t off, uint8_t* dst, size_t len) override {
        size_t k = off < d.size() ? d.size() - off : 0;
        if (k > len) k = len;
        memcpy(dst, d.data() + off, k);
        return k;
    }
    uint32_t avail() override { return (uint32_t)d.size(); }
    bool ended() override { return true; }
};

int main() {
    // CTRL
    const size_t lens[] = {1, 14, 166, 167, 500, 2000};
    const size_t mps[] = {20, 166, 498};
    for (size_t L : lens)
        for (size_t mp : mps) {
            std::vector<uint8_t> msg(L);
            for (size_t i = 0; i < L; i++) msg[i] = (uint8_t)('a' + (i * 7) % 26);
            CtrlFragmenter f;
            f.begin(T_REQ, 0x0102, msg.data(), L, mp);
            uint8_t out[600];
            size_t n;
            printf("# ctrl %zu %zu\n", L, mp);
            while (f.next(out, sizeof(out), n)) hexLine("F", out, n);
        }
    // Strumienie: ACK natychmiast po kazdej ramce BLOCK_END (stale okno).
    const unsigned sc[][4] = {{8, 65536, 4096, 517}, {10000, 16384, 4096, 517}, {10000, 5000, 4096, 185},
                              {4096, 65536, 4096, 517}, {9000, 3000, 1024, 104}, {0, 65536, 4096, 517}};
    for (auto& s : sc) {
        Src src;
        src.d.resize(s[0]);
        for (unsigned i = 0; i < s[0]; i++) src.d[i] = (uint8_t)((i * 7 + 3) & 255);
        StreamTx tx;
        tx.open(3, 1, 0, s[1], s[2]);
        printf("# stream %u %u %u %u\n", s[0], s[1], s[2], s[3]);
        uint8_t out[600];
        size_t n;
        for (int guard = 0; guard < 100000 && !tx.done(); guard++) {
            if (!tx.next(out, sizeof(out), maxPayloadForMtu((uint16_t)s[3]), 0, src, n)) break;
            hexLine("D", out, n);
            if (out[1] & F_BLOCK_END) tx.onAck(getU32(out + 6) + getU16(out + 10), s[1]);
        }
    }
    // Errata p.10: nadawca + odbiorca z deterministycznymi zakloceniami
    // (gubione/uszkodzone ramki DATA, gubione odpowiedzi). Czas w ms.
    // Wypisuje D (nadane DATA), R (ACK/NAK odbiorcy), X (RST nadawcy), E (koniec).
    struct Fault { unsigned total, win, blk, mtu; std::vector<int> drop, corrupt, dropR; bool corruptAll; };
    const std::vector<Fault> fs = {
        {10000, 16384, 4096, 517, {3}, {}, {}, false},             // luka w srodku bloku
        {10000, 16384, 4096, 185, {}, {25}, {}, false},            // zly CRC bloku
        {5000, 16384, 4096, 517, {}, {}, {2}, false},              // zgubiony koncowy ACK
        {6000, 16384, 4096, 517, {}, {}, {}, true},                // uporczywe uszkodzenie -> RST
        {12000, 8192, 4096, 517, {2, 15}, {9}, {1, 3}, false},     // mieszane: duplikaty, luki, ACK
        {9000, 3000, 1024, 104, {4, 5, 30}, {12}, {2, 6}, false},  // male okno i bloki
        {8192, 4096, 4096, 517, {}, {}, {1}, false},               // zgubiony ACK w srodku
    };
    for (const Fault& F : fs) {
        Src src;
        src.d.resize(F.total);
        for (unsigned i = 0; i < F.total; i++) src.d[i] = (uint8_t)((i * 13 + 5) & 255);
        struct Sink : StreamSink {
            uint32_t win = 0;
            const char* commit(uint32_t, const uint8_t*, size_t, bool) override { return nullptr; }
            uint32_t window() override { return win; }
        } sink;
        sink.win = F.win;
        static uint8_t blk[kBlock];
        StreamRx rx;
        rx.init(blk, sizeof(blk));
        rx.open(5, 1, 0);
        StreamTx tx;
        tx.open(5, 1, 0, F.win, F.blk);
        printf("# fault %u %u %u %u\n", F.total, F.win, F.blk, F.mtu);
        auto has = [](const std::vector<int>& v, int k) { for (int x : v) if (x == k) return true; return false; };
        uint32_t now = 0;
        int k = 0, r = 0;
        bool stop = false;
        for (int guard = 0; guard < 3000 && !stop && !tx.done(); guard++) {
            if (!tx.tick(now)) {
                printf("X %s %s\n", tx.failErr(), tx.failDetail() ? tx.failDetail() : "");
                break;
            }
            std::vector<std::vector<uint8_t>> burst;
            uint8_t out[600];
            size_t n;
            while (tx.next(out, sizeof(out), maxPayloadForMtu((uint16_t)F.mtu), now, src, n)) burst.emplace_back(out, out + n);
            if (burst.empty()) { now += 500; continue; }
            for (auto& b : burst) {
                hexLine("D", b.data(), b.size());
                k++;
                if (has(F.drop, k)) continue;
                if ((F.corruptAll || has(F.corrupt, k)) && b.size() > kHdrLen) b[kHdrLen] ^= 0x5A;
                FrameView f;
                if (parseFrame(b.data(), b.size(), f) != ParseResult::Ok) continue;
                StreamAction a = rx.onData(f, now, sink);
                now += 1;
                if (a.kind != StreamAction::Ack && a.kind != StreamAction::Nak) continue;
                FrameHdr h;
                h.type = a.kind == StreamAction::Ack ? T_ACK : T_NAK;
                h.chan = 5;
                h.seq = 1;
                h.off = a.off;
                uint8_t w[4];
                putU32(w, a.window);
                h.len = a.kind == StreamAction::Ack ? 4 : 0;
                const size_t rn = encodeFrame(out, sizeof(out), h, w);
                hexLine("R", out, rn);
                r++;
                if (has(F.dropR, r)) continue;
                if (a.kind == StreamAction::Ack) tx.onAck(a.off, a.window);
                else if (!tx.onNak(a.off)) {
                    printf("X %s %s\n", tx.failErr(), tx.failDetail() ? tx.failDetail() : "");
                    stop = true;
                    break;
                }
            }
        }
        printf("E %d %u\n", tx.done() ? 1 : 0, rx.committed());
    }
    return 0;
}
