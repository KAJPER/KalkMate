// Zgodnosc z implementacja referencyjna tools/ble-sim/kmproto (Python):
// wypisuje ramki (hex, po jednej w linii) dla ustalonych scenariuszy;
// interop.py generuje to samo w kmproto i porownuje bajt po bajcie.
#include <cstdio>
#include <cstring>
#include <vector>

#include "ble/proto/km_ctrl.h"
#include "ble/proto/km_frame.h"
#include "ble/proto/km_stream.h"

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
    return 0;
}
