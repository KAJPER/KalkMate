// Testy hostowe protokolu BLE (firmware-idf/main/ble/proto) — etap T0
// z docs/ble-protocol.md rozdz. 20.5: wektory Zalacznika A, ramki,
// reasemblacja, strumienie (CRC, NAK, okno 0, generacje, wznawianie),
// JSON, polityka komend, limit prob auth.unlock, walidatory + fuzzing.
// Uruchomienie: firmware-idf/test/host/run.sh
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>

#include "ble/proto/km_crc32.h"
#include "ble/proto/km_ctrl.h"
#include "ble/proto/km_frame.h"
#include "ble/proto/km_json.h"
#include "ble/proto/km_session.h"
#include "ble/proto/km_stream.h"
#include "ble/proto/km_util.h"

using namespace km;

static int g_fail = 0, g_pass = 0;
#define CHECK(c) do { if (c) g_pass++; else { g_fail++; printf("  FAIL %s:%d  %s\n", __FILE__, __LINE__, #c); } } while (0)
#define CHECK_EQ(a, b) do { auto _a = (a); auto _b = (b); if (_a == _b) g_pass++; else { g_fail++; \
    printf("  FAIL %s:%d  %s == %s  (%lld != %lld)\n", __FILE__, __LINE__, #a, #b, (long long)_a, (long long)_b); } } while (0)

static std::vector<uint8_t> hex(const char* s) {
    std::vector<uint8_t> v;
    while (*s) {
        while (*s == ' ' || *s == '\n') s++;
        if (!*s) break;
        unsigned b;
        sscanf(s, "%2x", &b);
        v.push_back((uint8_t)b);
        s += 2;
    }
    return v;
}

static uint32_t g_rng = 12345;
static uint32_t rnd() { g_rng = g_rng * 1103515245u + 12345u; return g_rng >> 8; }

// =====================================================================
// Zalacznik A
// =====================================================================
static void testAnnexA() {
    printf("[A] wektory Zalacznika A\n");
    CHECK_EQ(crc32("123456789", 9), 0xCBF43926u);                       // A.0

    // A.1 ping
    auto a1 = hex("01 07 00 00 01 00 00 00 00 00 0e 00 7b 22 63 6d 64 22 3a 22 70 69 6e 67 22 7d f0 0d 01 db");
    FrameView f;
    CHECK(parseFrame(a1.data(), a1.size(), f) == ParseResult::Ok);
    CHECK_EQ(f.h.type, T_REQ);
    CHECK_EQ(f.h.flags, 0x07);
    CHECK_EQ(f.h.seq, 1);
    CHECK_EQ(f.h.len, 14);
    CHECK_EQ(f.crc, 0xDB010DF0u);
    CHECK(frameTypeAllowed(f.h.type, RxChar::CtrlRx));
    CHECK(!frameTypeAllowed(f.h.type, RxChar::DataRx));
    static uint8_t buf[kMaxMsg + 1];
    CtrlReassembler ra;
    ra.init(buf, kMaxMsg);
    auto o = ra.push(f, 0);
    CHECK(o.kind == CtrlReassembler::Kind::Message);
    CHECK(o.len == 14 && memcmp(o.data, "{\"cmd\":\"ping\"}", 14) == 0);
    // ten sam wektor z fragmentera
    CtrlFragmenter fr;
    fr.begin(T_REQ, 1, (const uint8_t*)"{\"cmd\":\"ping\"}", 14, 498);
    uint8_t out[600];
    size_t n;
    CHECK(fr.next(out, sizeof(out), n));
    CHECK(n == a1.size() && memcmp(out, a1.data(), n) == 0);
    CHECK(!fr.next(out, sizeof(out), n));

    // A.2 RESP
    auto a2 = hex("02 07 00 00 01 00 00 00 00 00 0b 00 7b 22 6f 6b 22 3a 74 72 75 65 7d 90 5f d4 a7");
    fr.begin(T_RESP, 1, (const uint8_t*)"{\"ok\":true}", 11, 498);
    CHECK(fr.next(out, sizeof(out), n));
    CHECK(n == a2.size() && memcmp(out, a2.data(), n) == 0);

    // A.3 fragmenty 20 + 8. UWAGA: w specyfikacji druga ramka ma CRC
    // 0x16F6CCD3 = CRC samego ostatniego fragmentu, a 6.4 (normatywnie)
    // i opis wektora mowia o CRC calej wiadomosci 0x03C827D2. Test trzyma sie
    // 6.4: ramka z dokumentu daje E_CRC, poprawiona przechodzi.
    const char* msg3 = "{\"cmd\":\"wifi.scan\",\"max\":20}";
    CHECK_EQ(crc32(msg3, 28), 0x03C827D2u);
    auto a3a = hex("01 01 00 00 02 00 00 00 00 00 14 00 7b 22 63 6d 64 22 3a 22 77 69 66 69 2e 73 63 61 6e 22 2c 22");
    auto a3bDoc = hex("01 06 00 00 02 00 14 00 00 00 08 00 6d 61 78 22 3a 32 30 7d d3 cc f6 16");
    auto a3bFix = hex("01 06 00 00 02 00 14 00 00 00 08 00 6d 61 78 22 3a 32 30 7d d2 27 c8 03");
    fr.begin(T_REQ, 2, (const uint8_t*)msg3, 28, 20);
    CHECK(fr.next(out, sizeof(out), n));
    CHECK(n == a3a.size() && memcmp(out, a3a.data(), n) == 0);
    CHECK(fr.next(out, sizeof(out), n));
    CHECK(n == a3bFix.size() && memcmp(out, a3bFix.data(), n) == 0);
    ra.reset();
    CHECK(parseFrame(a3a.data(), a3a.size(), f) == ParseResult::Ok);
    CHECK(ra.push(f, 0).kind == CtrlReassembler::Kind::None);
    CHECK(parseFrame(a3bDoc.data(), a3bDoc.size(), f) == ParseResult::Ok);
    o = ra.push(f, 10);
    CHECK(o.kind == CtrlReassembler::Kind::Error && o.err == CtrlErr::Crc);
    CHECK(parseFrame(a3a.data(), a3a.size(), f) == ParseResult::Ok);
    ra.push(f, 20);
    CHECK(parseFrame(a3bFix.data(), a3bFix.size(), f) == ParseResult::Ok);
    o = ra.push(f, 30);
    CHECK(o.kind == CtrlReassembler::Kind::Message && o.len == 28 && memcmp(o.data, msg3, 28) == 0);

    // A.4 DATA koniec strumienia + A.5 ACK
    auto a4 = hex("10 0e 03 00 01 00 00 00 00 00 08 00 00 01 02 03 04 05 06 07 9f 68 aa 88");
    auto a5 = hex("11 00 03 00 01 00 08 00 00 00 04 00 00 40 00 00");
    CHECK(parseFrame(a4.data(), a4.size(), f) == ParseResult::Ok);
    CHECK(frameTypeAllowed(f.h.type, RxChar::DataRx));
    struct Sink : StreamSink {
        std::vector<uint8_t> got;
        bool last = false;
        const char* commit(uint32_t, const uint8_t* d, size_t l, bool la) override { got.insert(got.end(), d, d + l); last = la; return nullptr; }
        uint32_t window() override { return kRxWindow; }
    } sink;
    static uint8_t blk[kBlock];
    StreamRx rx;
    rx.init(blk, sizeof(blk));
    rx.open(3, 1, 0);
    StreamAction act = rx.onData(f, 0, sink);
    CHECK(act.kind == StreamAction::Ack && act.off == 8 && act.window == 16384 && act.finished);
    CHECK(sink.got.size() == 8 && sink.last);
    uint8_t w[4];
    putU32(w, act.window);
    FrameHdr ah;
    ah.type = T_ACK; ah.chan = 3; ah.seq = 1; ah.off = act.off; ah.len = 4;
    n = encodeFrame(out, sizeof(out), ah, w);
    CHECK(n == a5.size() && memcmp(out, a5.data(), n) == 0);
    // ten sam DATA z nadawcy
    struct Src : StreamSource {
        std::vector<uint8_t> d; bool end = true;
        size_t read(uint32_t off, uint8_t* dst, size_t l) override { size_t k = off < d.size() ? d.size() - off : 0; if (k > l) k = l; memcpy(dst, d.data() + off, k); return k; }
        uint32_t avail() override { return (uint32_t)d.size(); }
        bool ended() override { return end; }
    } src;
    for (int i = 0; i < 8; i++) src.d.push_back((uint8_t)i);
    StreamTx tx;
    tx.open(3, 1, 0, 65536, 4096);
    CHECK(tx.next(out, sizeof(out), 498, 0, src, n));
    CHECK(n == a4.size() && memcmp(out, a4.data(), n) == 0);
    tx.onAck(8, 16384);
    CHECK(tx.done());

    // A.6 hello
    char hello[] = "{\"cmd\":\"hello\",\"p\":1,\"pm\":1,\"app\":\"ios/1.0.0\",\"phone\":\"iPhone Kasi\",\"os\":\"iOS 18.2\",\n"
                   " \"mtu\":185,\"time\":1766300000,\"net\":{\"online\":true,\"kind\":\"cell\"},\"caps\":[\"tun\",\"ota\"]}";
    JNode nodes[64];
    JsonDoc doc;
    doc.init(nodes, 64);
    CHECK(doc.parse(hello, strlen(hello)) == JsonDoc::Err::Ok);
    const char* s;
    int64_t v;
    bool b;
    CHECK(doc.getStr("cmd", s) && strcmp(s, "hello") == 0);
    CHECK(doc.getInt("time", v) && v == 1766300000);
    CHECK(doc.getInt("mtu", v) && v == 185);
    const JNode* net = doc.get(doc.root(), "net");
    CHECK(net && doc.getBool("online", b, net) && b);
    CHECK(doc.getStr("kind", s, nullptr, net) && strcmp(s, "cell") == 0);
    const JNode* caps = doc.get(doc.root(), "caps");
    CHECK(caps && caps->type == JType::Arr && caps->count == 2);
}

// =====================================================================
// Reasemblacja CTRL — sciezki bledow
// =====================================================================
static std::vector<uint8_t> mkCtrl(uint8_t type, uint8_t flags, uint16_t seq, uint32_t off, const char* p, size_t len, uint32_t crc) {
    std::vector<uint8_t> v(kHdrLen + len + 4);
    FrameHdr h; h.type = type; h.flags = flags; h.seq = seq; h.off = off; h.len = (uint16_t)len;
    v.resize(encodeFrame(v.data(), v.size(), h, (const uint8_t*)p, crc));
    return v;
}

static void testCtrlErrors() {
    printf("[C] reasemblacja CTRL\n");
    static uint8_t buf[64 + 1];
    CtrlReassembler ra;
    ra.init(buf, 64);
    FrameView f;
    // luka w offsecie -> E_PROTO
    auto f1 = mkCtrl(T_REQ, F_FIRST, 5, 0, "abcd", 4, 0);
    auto f2 = mkCtrl(T_REQ, F_LAST | F_CRC, 5, 6, "ef", 2, crc32("abcdef", 6));
    parseFrame(f1.data(), f1.size(), f); ra.push(f, 0);
    parseFrame(f2.data(), f2.size(), f);
    auto o = ra.push(f, 1);
    CHECK(o.kind == CtrlReassembler::Kind::Error && o.err == CtrlErr::Proto && o.seq == 5);
    // za duza -> E_TOO_BIG, reszta fragmentow polknieta po cichu
    std::string big(40, 'x');
    auto g1 = mkCtrl(T_REQ, F_FIRST, 6, 0, big.c_str(), 40, 0);
    auto g2 = mkCtrl(T_REQ, 0, 6, 40, big.c_str(), 40, 0);
    auto g3 = mkCtrl(T_REQ, F_LAST | F_CRC, 6, 80, "x", 1, 0);
    parseFrame(g1.data(), g1.size(), f); CHECK(ra.push(f, 0).kind == CtrlReassembler::Kind::None);
    parseFrame(g2.data(), g2.size(), f); o = ra.push(f, 0);
    CHECK(o.kind == CtrlReassembler::Kind::Error && o.err == CtrlErr::TooBig);
    parseFrame(g3.data(), g3.size(), f); CHECK(ra.push(f, 0).kind == CtrlReassembler::Kind::None);
    // timeout 2 s
    parseFrame(f1.data(), f1.size(), f); ra.push(f, 1000);
    CHECK(ra.tick(2500).kind == CtrlReassembler::Kind::None);
    o = ra.tick(3001);
    CHECK(o.kind == CtrlReassembler::Kind::Error && o.err == CtrlErr::ReasmTimeout && o.seq == 5);
    // fragment bez FIRST i bez aktywnej wiadomosci
    auto h1 = mkCtrl(T_REQ, F_LAST | F_CRC, 9, 0, "{}", 2, crc32("{}", 2));
    parseFrame(h1.data(), h1.size(), f);
    CHECK(ra.push(f, 0).err == CtrlErr::Proto);
    // LAST bez CRC -> E_PROTO
    auto i1 = mkCtrl(T_REQ, F_FIRST | F_LAST, 10, 0, "{}", 2, 0);
    parseFrame(i1.data(), i1.size(), f);
    CHECK(ra.push(f, 0).err == CtrlErr::Proto);
    // nowe FIRST przerywa poprzednia wiadomosc
    parseFrame(f1.data(), f1.size(), f); ra.push(f, 0);
    auto j1 = mkCtrl(T_EVT, F_FIRST | F_LAST | F_CRC, 11, 0, "{}", 2, crc32("{}", 2));
    parseFrame(j1.data(), j1.size(), f);
    o = ra.push(f, 0);
    CHECK(o.kind == CtrlReassembler::Kind::Message && o.type == T_EVT && o.seq == 11);
    // dlugosc ramki niezgodna z len
    CHECK(parseFrame(j1.data(), j1.size() - 1, f) == ParseResult::LenMismatch);
    CHECK(parseFrame(j1.data(), 5, f) == ParseResult::TooShort);
    // nieznany typ
    CHECK(!frameTypeAllowed(0x7F, RxChar::CtrlRx) && !frameTypeAllowed(0x7F, RxChar::DataRx));
    // przestrzen seq
    SeqGen sg(true);
    CHECK_EQ(sg.next(), 0x8000);
    for (int i = 0; i < 0x7FFE; i++) sg.next();
    CHECK_EQ(sg.next(), 0x8000);   // zawija w obrebie przestrzeni (0xFFFF nieuzywane)
    CHECK(SeqGen::isPhoneSeq(1) && !SeqGen::isPhoneSeq(0) && SeqGen::isCalcSeq(0xFFFE) && !SeqGen::isCalcSeq(0xFFFF));
}

// =====================================================================
// Strumienie: petla nadawca -> odbiorca z bledami
// =====================================================================
struct MemSink : StreamSink {
    std::vector<uint8_t> got;
    uint32_t win = kRxWindow;
    bool last = false;
    const char* failAt = nullptr;
    const char* commit(uint32_t off, const uint8_t* d, size_t l, bool la) override {
        if (off != got.size()) return "E_INTERNAL";
        if (failAt) return failAt;
        got.insert(got.end(), d, d + l);
        last = la;
        return nullptr;
    }
    uint32_t window() override { return win; }
};
struct MemSrc : StreamSource {
    std::vector<uint8_t> d;
    uint32_t availN = 0;
    bool end = false;
    size_t read(uint32_t off, uint8_t* dst, size_t l) override {
        size_t k = off < availN ? availN - off : 0;
        if (k > l) k = l;
        memcpy(dst, d.data() + off, k);
        return k;
    }
    uint32_t avail() override { return availN; }
    bool ended() override { return end; }
};

// Symulacja lacza: dropRate/corruptRate w promilach. Zwraca true gdy przeslano.
static bool runTransfer(size_t total, uint16_t mtu, int dropPm, int corruptPm, bool tunnelLike, int* rounds = nullptr,
                        uint32_t window = kRxWindow, int* timeouts = nullptr) {
    MemSrc src;
    src.d.resize(total);
    for (size_t i = 0; i < total; i++) src.d[i] = (uint8_t)rnd();
    src.availN = tunnelLike ? 0 : (uint32_t)total;
    src.end = !tunnelLike;
    MemSink sink;
    sink.win = window;
    static uint8_t blk[kBlock];
    StreamRx rx;
    rx.init(blk, sizeof(blk));
    rx.open(7, 1, 0);
    StreamTx tx;
    tx.open(7, 1, 0, window, kBlock);
    int tmo = 0;
    const size_t mp = maxPayloadForMtu(mtu);
    uint32_t now = 0;
    uint8_t fr[600];
    size_t n;
    int r = 0;
    for (; r < 200000 && !tx.done(); r++) {
        now += 5;
        if (tunnelLike) {   // dane naplywaja kawalkami (flush = koniec bloku)
            if (src.availN < total) src.availN = (uint32_t)std::min<size_t>(total, src.availN + (rnd() % 700));
            else src.end = true;
        }
        int burst = 4;
        while (burst-- && tx.next(fr, sizeof(fr), mp, now, src, n)) {
            if ((int)(rnd() % 1000) < dropPm) continue;
            if ((int)(rnd() % 1000) < corruptPm && n > kHdrLen) fr[kHdrLen + (rnd() % (n - kHdrLen))] ^= 0x5A;
            FrameView f;
            if (parseFrame(fr, n, f) != ParseResult::Ok) continue;
            StreamAction a = rx.onData(f, now, sink);
            if ((int)(rnd() % 1000) < dropPm) continue;   // zgubiona odpowiedz
            if (a.kind == StreamAction::Ack) tx.onAck(a.off, a.window);
            else if (a.kind == StreamAction::Nak) { if (!tx.onNak(a.off)) return false; }
            else if (a.kind == StreamAction::Rst) return false;
        }
        const int before = tx.timeouts();
        if (!tx.tick(now)) return false;
        if (tx.timeouts() > before) tmo++;
    }
    if (rounds) *rounds = r;
    if (timeouts) *timeouts = tmo;
    return tx.done() && sink.got == src.d && sink.last && rx.finished();
}

static void testStreams() {
    printf("[S] strumienie\n");
    CHECK(runTransfer(100000, 517, 0, 0, false));
    CHECK(runTransfer(100000, 185, 0, 0, false));
    CHECK(runTransfer(12345, 104, 0, 0, false));
    CHECK(runTransfer(1, 517, 0, 0, false));
    CHECK(runTransfer(4096, 517, 0, 0, false));        // dokladnie 1 blok
    CHECK(runTransfer(8192 + 1, 517, 0, 0, false));
    CHECK(runTransfer(60000, 517, 20, 0, false));      // 2 % zgubionych ramek
    CHECK(runTransfer(60000, 185, 0, 20, false));      // 2 % uszkodzonych (CRC -> NAK)
    CHECK(runTransfer(60000, 517, 10, 10, false));
    CHECK(runTransfer(50000, 517, 0, 0, true));        // tunel: flush, pusta ramka LAST
    CHECK(runTransfer(50000, 185, 10, 10, true));
    CHECK(runTransfer(0, 517, 0, 0, false));           // pusty strumien: sama ramka LAST
    {   // Errata p.2: okno niebedace wielokrotnoscia bloku — bez timeoutow ACK
        int tmo = -1;
        CHECK(runTransfer(40000, 517, 0, 0, false, nullptr, 5000, &tmo));
        CHECK_EQ(tmo, 0);
        CHECK(runTransfer(40000, 185, 0, 0, true, nullptr, 6000, &tmo));
        CHECK_EQ(tmo, 0);
    }
    {   // Errata p.3: kilka blokow w jednym oknie, poczatek bloku = koniec poprzedniego
        MemSrc src; src.d.assign(12288, 5); src.availN = 12288; src.end = true;
        StreamTx tx; tx.open(1, 1, 0, 16384, 4096);
        uint8_t fr[600]; size_t n; int ends = 0;
        while (tx.next(fr, sizeof(fr), 498, 0, src, n)) if (fr[1] & F_BLOCK_END) ends++;
        CHECK_EQ(ends, 3);
        CHECK_EQ(tx.sent(), 12288u);
    }
    {   // Po LAST retransmisja ostatniej ramki -> ponowny ACK (jak kmproto)
        auto a4 = hex("10 0e 03 00 01 00 00 00 00 00 08 00 00 01 02 03 04 05 06 07 9f 68 aa 88");
        MemSink sink; static uint8_t b2[kBlock]; StreamRx rx; rx.init(b2, sizeof(b2)); rx.open(3, 1, 0);
        FrameView f; parseFrame(a4.data(), a4.size(), f);
        rx.onData(f, 0, sink);
        StreamAction a = rx.onData(f, 10, sink);
        CHECK(a.kind == StreamAction::Ack && a.off == 8 && sink.got.size() == 8);
    }

    // Okno: nadawca nie przekracza okna
    {
        MemSrc src; src.d.assign(50000, 1); src.availN = 50000; src.end = true;
        StreamTx tx; tx.open(1, 1, 0, 8192, 4096);
        uint8_t fr[600]; size_t n; uint32_t sent = 0;
        while (tx.next(fr, sizeof(fr), 498, 0, src, n)) sent += getU16(fr + 10);
        CHECK_EQ(sent, 8192u);
        CHECK_EQ(tx.sent(), 8192u);
        // okno 0 -> sonda co 2 s
        tx.onAck(8192, 0);
        CHECK(tx.next(fr, sizeof(fr), 498, 100, src, n));
        CHECK(n == kHdrLen && fr[1] == 0 && getU16(fr + 10) == 0);
        CHECK(!tx.next(fr, sizeof(fr), 498, 1000, src, n));
        CHECK(tx.next(fr, sizeof(fr), 498, 2200, src, n));
        // odbiorca odpowiada na sonde biezacym ACK
        MemSink sink; sink.win = 0;
        static uint8_t blk[kBlock];
        StreamRx rx; rx.init(blk, sizeof(blk)); rx.open(1, 1, 8192);
        FrameView f; parseFrame(fr, n, f);
        StreamAction a = rx.onData(f, 0, sink);
        CHECK(a.kind == StreamAction::Ack && a.off == 8192 && a.window == 0);
        tx.onAck(8192, 16384);
        CHECK(tx.next(fr, sizeof(fr), 498, 2300, src, n) && getU16(fr + 10) == 498);
    }
    // Timeout ACK: 5 kolejnych -> porazka (RST E_TIMEOUT)
    {
        MemSrc src; src.d.assign(1000, 1); src.availN = 1000; src.end = true;
        StreamTx tx; tx.open(1, 1, 0, 16384, 4096);
        uint8_t fr[600]; size_t n;
        uint32_t now = 0;
        CHECK(tx.next(fr, sizeof(fr), 498, now, src, n));
        bool ok = true;
        int ticks = 0;
        for (int i = 0; i < 20 && ok; i++) {
            now += 2001;
            ok = tx.tick(now);
            ticks++;
            if (ok) CHECK_EQ(tx.sent(), 0u);   // po timeoucie cofniete do potwierdzonego
            while (tx.next(fr, sizeof(fr), 498, now, src, n)) {}
        }
        CHECK(!ok);
        CHECK_EQ(ticks, 5);
    }
    // Errata p.10, nadawca: NAK < acked ignorowany; acked < NAK <= najwyzszy nadany ->
    // niejawny ACK + cofniecie; NAK > najwyzszy nadany -> E_PROTO {detail:"nak"}
    {
        MemSrc src; src.d.assign(9000, 2); src.availN = 9000; src.end = true;
        StreamTx tx; tx.open(1, 1, 0, 16384, 4096);
        uint8_t fr[600]; size_t n;
        while (tx.next(fr, sizeof(fr), 498, 0, src, n)) {}
        CHECK_EQ(tx.sent(), 9000u);
        tx.onAck(4096, 16384);
        CHECK(tx.onNak(1000));
        CHECK_EQ(tx.sent(), 9000u);
        CHECK_EQ(tx.naks(), 0);
        CHECK(tx.onNak(4096));
        CHECK_EQ(tx.sent(), 4096u);
        CHECK_EQ(tx.naks(), 1);
        while (tx.next(fr, sizeof(fr), 498, 0, src, n)) {}
        CHECK(tx.onNak(8192));   // niejawny ACK(8192)
        CHECK_EQ(tx.acked(), 8192u);
        CHECK_EQ(tx.sent(), 8192u);
        CHECK_EQ(tx.naks(), 1);
        CHECK(!tx.onNak(9001));
        CHECK(tx.failed() && strcmp(tx.failErr(), "E_PROTO") == 0 && strcmp(tx.failDetail(), "nak") == 0);
        CHECK(!tx.tick(1));
        CHECK(!tx.next(fr, sizeof(fr), 498, 0, src, n));
    }
    // ACK sprzed cofniecia (timeout) nadal wazny
    {
        MemSrc src; src.d.assign(9000, 2); src.availN = 9000; src.end = true;
        StreamTx tx; tx.open(1, 1, 0, 16384, 4096);
        uint8_t fr[600]; size_t n;
        while (tx.next(fr, sizeof(fr), 498, 0, src, n)) {}
        CHECK(tx.tick(2000));
        CHECK_EQ(tx.sent(), 0u);
        tx.onAck(4096, 16384);
        CHECK_EQ(tx.acked(), 4096u);
        CHECK_EQ(tx.sent(), 4096u);
    }
    // Generacje i wznawianie (OTA): stara generacja ignorowana, gen+1 od committed
    {
        MemSink sink;
        static uint8_t blk[kBlock];
        StreamRx rx; rx.init(blk, sizeof(blk)); rx.open(9, 1, 0);
        MemSrc src; src.d.resize(20000); for (auto& c : src.d) c = (uint8_t)rnd(); src.availN = 20000; src.end = true;
        StreamTx tx; tx.open(9, 1, 0, 16384, 4096);
        uint8_t fr[600]; size_t n;
        int frames = 0;
        // przerwa w polowie (zerwanie lacza)
        while (frames < 20 && tx.next(fr, sizeof(fr), 498, 0, src, n)) {
            FrameView f; parseFrame(fr, n, f);
            StreamAction a = rx.onData(f, 0, sink);
            if (a.kind == StreamAction::Ack) tx.onAck(a.off, a.window);
            frames++;
        }
        const uint32_t resumeAt = rx.committed();
        CHECK(resumeAt > 0 && resumeAt % 4096 == 0);
        rx.open(9, 2, resumeAt);   // ota.prepare po zerwaniu: gen+1, offset
        // ramka starej generacji -> bez odpowiedzi
        tx.next(fr, sizeof(fr), 498, 0, src, n);
        FrameView f; parseFrame(fr, n, f);
        CHECK(rx.onData(f, 0, sink).kind == StreamAction::None);
        StreamTx tx2; tx2.open(9, 2, resumeAt, 16384, 4096);
        for (int r = 0; r < 10000 && !tx2.done(); r++) {
            while (tx2.next(fr, sizeof(fr), 498, (uint32_t)r, src, n)) {
                parseFrame(fr, n, f);
                StreamAction a = rx.onData(f, (uint32_t)r, sink);
                if (a.kind == StreamAction::Ack) tx2.onAck(a.off, a.window);
                else if (a.kind == StreamAction::Nak) CHECK(tx2.onNak(a.off));
            }
        }
        CHECK(tx2.done());
        CHECK(sink.got == src.d);
    }
    // Blad zapisu po stronie odbiorcy -> RST z kodem
    {
        MemSink sink; sink.failAt = "E_STORAGE";
        static uint8_t blk[kBlock];
        StreamRx rx; rx.init(blk, sizeof(blk)); rx.open(2, 1, 0);
        MemSrc src; src.d.assign(10, 3); src.availN = 10; src.end = true;
        StreamTx tx; tx.open(2, 1, 0, 16384, 4096);
        uint8_t fr[600]; size_t n;
        tx.next(fr, sizeof(fr), 498, 0, src, n);
        FrameView f; parseFrame(fr, n, f);
        StreamAction a = rx.onData(f, 0, sink);
        CHECK(a.kind == StreamAction::Rst && strcmp(a.err, "E_STORAGE") == 0);
    }
    // NAK najwyzej raz na 500 ms
    {
        MemSink sink;
        static uint8_t blk[kBlock];
        StreamRx rx; rx.init(blk, sizeof(blk)); rx.open(2, 1, 0);
        FrameHdr h; h.type = T_DATA; h.chan = 2; h.seq = 1; h.off = 1000; h.len = 4;
        uint8_t fr[64]; const uint8_t p[4] = {1, 2, 3, 4};
        size_t n = encodeFrame(fr, sizeof(fr), h, p);
        FrameView f; parseFrame(fr, n, f);
        CHECK(rx.onData(f, 0, sink).kind == StreamAction::Nak);
        CHECK(rx.onData(f, 100, sink).kind == StreamAction::None);
        CHECK(rx.onData(f, 600, sink).kind == StreamAction::Nak);
    }
}

// =====================================================================
// Errata p.10: luka w bloku, zly CRC, zgubiony koncowy ACK, limit NAK, duplikaty
// =====================================================================
struct Link {
    MemSrc src;
    MemSink sink;
    uint8_t blk[kBlock];
    StreamRx rx;
    StreamTx tx;
    Link(size_t total, uint32_t win) {
        src.d.resize(total);
        for (size_t i = 0; i < total; i++) src.d[i] = (uint8_t)rnd();
        src.availN = (uint32_t)total;
        src.end = true;
        sink.win = win;
        rx.init(blk, sizeof(blk));
        rx.open(1, 1, 0);
        tx.open(1, 1, 0, win, kBlock);
    }
    std::vector<std::vector<uint8_t>> burst(uint32_t now) {
        std::vector<std::vector<uint8_t>> v;
        uint8_t fr[600]; size_t n;
        while (tx.next(fr, sizeof(fr), 498, now, src, n)) v.emplace_back(fr, fr + n);
        return v;
    }
    StreamAction feed(const std::vector<uint8_t>& b, uint32_t now) {
        FrameView f;
        if (parseFrame(b.data(), b.size(), f) != ParseResult::Ok) return StreamAction();
        return rx.onData(f, now, sink);
    }
    bool apply(const StreamAction& a) {
        if (a.kind == StreamAction::Ack) tx.onAck(a.off, a.window);
        else if (a.kind == StreamAction::Nak) return tx.onNak(a.off);
        return true;
    }
    // Do konca bez zaklocen; false = RST / brak postepu.
    bool finish(uint32_t& now) {
        for (int r = 0; r < 1000 && !tx.done(); r++) {
            now += 10;
            if (!tx.tick(now)) return false;
            for (auto& b : burst(now))
                if (!apply(feed(b, now))) return false;
        }
        return tx.done() && sink.got == src.d;
    }
};

static uint32_t offOf(const std::vector<uint8_t>& b) { return getU32(b.data() + 6); }

static void testNakErrata() {
    printf("[N] NAK / wznawianie (errata p.10)\n");
    {   // luka w srodku bloku: jeden NAK(poczatek bloku), bez burzy NAK, bez timeoutu
        Link L(10000, 16384);
        auto fs = L.burst(0);
        int acks = 0, naks = 0;
        uint32_t nakOff = 0;
        for (size_t i = 0; i < fs.size(); i++) {
            if (offOf(fs[i]) < 4096) { L.apply(L.feed(fs[i], 0)); continue; }
            if (offOf(fs[i]) == 4096 + 498) continue;   // zgubiona 2. ramka bloku 1
            StreamAction a = L.feed(fs[i], 1);
            if (a.kind == StreamAction::Ack) acks++;
            if (a.kind == StreamAction::Nak) { naks++; nakOff = a.off; }
        }
        CHECK_EQ(acks, 0);
        CHECK_EQ(naks, 1);
        CHECK_EQ(nakOff, 4096u);
        CHECK_EQ(L.rx.committed(), 4096u);
        CHECK(L.tx.onNak(nakOff));
        CHECK_EQ(L.tx.sent(), 4096u);
        uint32_t now = 2;
        CHECK(L.finish(now));
        CHECK_EQ(L.tx.timeouts(), 0);
        CHECK_EQ(L.tx.naks(), 0);
    }
    {   // uszkodzony CRC bloku -> NAK(poczatek bloku) -> poprawne ponowienie
        Link L(9000, 16384);
        auto fs = L.burst(0);
        bool corrupted = false;
        for (auto& b : fs) {
            if (!corrupted && (b[1] & F_BLOCK_END) && offOf(b) >= 4096) { b[kHdrLen] ^= 0x5A; corrupted = true; }
            StreamAction a = L.feed(b, 0);
            if (corrupted && a.kind == StreamAction::Nak) CHECK_EQ(a.off, 4096u);
            CHECK(L.apply(a));
        }
        CHECK_EQ(L.tx.sent(), 4096u);
        uint32_t now = 1;
        CHECK(L.finish(now));
        CHECK_EQ(L.tx.timeouts(), 0);
    }
    {   // zgubiony koncowy ACK: po timeoucie duplikat LAST -> ponowny ACK
        Link L(5000, 16384);
        for (auto& b : L.burst(0)) {
            StreamAction a = L.feed(b, 0);
            if (a.kind == StreamAction::Ack && a.off == 4096) L.apply(a);   // ACK(5000) ginie
        }
        CHECK(L.rx.finished() && !L.tx.done());
        CHECK(L.tx.tick(2000));
        auto again = L.burst(2000);
        CHECK(again.size() == 2 && (again.back()[1] & F_LAST));
        CHECK(L.feed(again[0], 2000).kind == StreamAction::None);   // nie-BLOCK_END: cisza
        StreamAction a = L.feed(again[1], 2000);
        CHECK(a.kind == StreamAction::Ack && a.off == 5000);
        L.apply(a);
        CHECK(L.tx.done() && L.sink.got == L.src.d);
    }
    {   // zgubiony ACK w srodku: duplikat konca bloku -> ponowny ACK(committed)
        Link L(8192, 4096);
        for (auto& b : L.burst(0)) L.feed(b, 0);   // ACK(4096) ginie
        CHECK(L.tx.tick(2000));
        int acks = 0;
        for (auto& b : L.burst(2000)) {
            StreamAction a = L.feed(b, 2000);
            if (a.kind == StreamAction::Ack) { acks++; CHECK_EQ(a.off, 4096u); }
            else CHECK(a.kind == StreamAction::None);
        }
        CHECK_EQ(acks, 1);
    }
    {   // uporczywe uszkodzenie: kNakMaxNoProgress kolejnych NAK bez postepu -> E_TIMEOUT {nak_limit}
        Link L(6000, 16384);
        uint32_t now = 0;
        bool ok = true;
        for (int r = 0; r < 100 && ok; r++) {
            now += 10;
            if (!L.tx.tick(now)) { ok = false; break; }
            for (auto& b : L.burst(now)) {
                if ((b[1] & F_BLOCK_END) && offOf(b) < 4096) b[kHdrLen] ^= 0x5A;
                if (!L.apply(L.feed(b, now))) { ok = false; break; }
            }
        }
        CHECK(!ok);
        CHECK(L.tx.failErr() && strcmp(L.tx.failErr(), "E_TIMEOUT") == 0);
        CHECK(L.tx.failDetail() && strcmp(L.tx.failDetail(), "nak_limit") == 0);
        CHECK_EQ(L.tx.naks(), kNakMaxNoProgress);
        CHECK_EQ(L.tx.timeouts(), 0);
        CHECK(!L.tx.tick(now + 1));
    }
    {   // duplikaty w trakcie bloku: ignorowane, bez NAK
        Link L(3000, 16384);
        auto fs = L.burst(0);
        std::vector<std::vector<uint8_t>> seq = {fs[0], fs[0], fs[1], fs[0], fs[1]};
        for (size_t i = 2; i < fs.size(); i++) seq.push_back(fs[i]);
        int acks = 0, other = 0;
        for (auto& b : seq) {
            StreamAction a = L.feed(b, 0);
            if (a.kind == StreamAction::Ack) acks++;
            else if (a.kind != StreamAction::None) other++;
        }
        CHECK_EQ(acks, 1);
        CHECK_EQ(other, 0);
        CHECK(L.sink.got == L.src.d);
    }
}

// =====================================================================
// JSON
// =====================================================================
static void testJson() {
    printf("[J] JSON\n");
    JNode nodes[64];
    JsonDoc d;
    d.init(nodes, 64);
    auto P = [&](const char* s) { static char b[4096]; strcpy(b, s); return d.parse(b, strlen(b)); };
    CHECK(P("{\"a\":{\"b\":{\"c\":{\"d\":1}}}}") == JsonDoc::Err::Ok);          // glebokosc 4
    CHECK(P("{\"a\":{\"b\":{\"c\":{\"d\":{}}}}}") == JsonDoc::Err::Depth);      // 5 -> E_BAD_REQ
    CHECK(P("[[[[[1]]]]]") == JsonDoc::Err::Depth);
    CHECK(P("{\"a\":1,}") == JsonDoc::Err::Syntax);
    CHECK(P("{\"a\":1} x") == JsonDoc::Err::Syntax);
    CHECK(P("") == JsonDoc::Err::Empty);
    CHECK(P("{\"a\":01}") == JsonDoc::Err::Syntax);
    CHECK(P("{\"a\":\"\\uD83D\\uDE00 \\u0105\\n\\\"\"}") == JsonDoc::Err::Ok);
    const char* s; size_t sl;
    CHECK(d.getStr("a", s, &sl) && sl == 4 + 1 + 2 + 1 + 1 && memcmp(s, "\xF0\x9F\x98\x80 \xC4\x85\n\"", sl) == 0);
    CHECK(P("{\"a\":\"\\uD83D\"}") == JsonDoc::Err::Utf8);                       // samotny surogat
    CHECK(P("{\"a\":\"\\u0000\"}") == JsonDoc::Err::Utf8);
    CHECK(P("{\"a\":\"\xC3\x28\"}") == JsonDoc::Err::Utf8);                       // zly UTF-8
    CHECK(P("{\"a\":\"\xC0\xAF\"}") == JsonDoc::Err::Utf8);                       // overlong
    CHECK(P("{\"a\":\"zażółć\"}") == JsonDoc::Err::Ok);
    CHECK(P("{\"i\":-42,\"f\":1.5,\"e\":1e3,\"big\":99999999999999999999,\"t\":true,\"n\":null}") == JsonDoc::Err::Ok);
    int64_t v; bool b;
    CHECK(d.getInt("i", v) && v == -42);
    CHECK(!d.getInt("f", v));          // ulamki nie sa int -> E_BAD_REQ
    CHECK(!d.getInt("e", v));
    CHECK(!d.getInt("big", v));
    CHECK(d.getBool("t", b) && b);
    CHECK(d.has("n") && !d.has("zz"));
    // limit wezlow
    JNode few[3];
    JsonDoc d2; d2.init(few, 3);
    char t[] = "[1,2,3,4]";
    CHECK(d2.parse(t, strlen(t)) == JsonDoc::Err::TooMany);

    // generator
    char out[256];
    JsonWriter w(out, sizeof(out));
    w.beginObj().kvBool("ok", true).kv("s", "a\"b\\c\n\x01").kvInt("n", -5).key("arr").beginArr().i64(1).str("x").beginObj().endObj().endArr()
     .key("o").beginObj().kv("k", "\xF0\x9F\x98\x80").endObj().kv("bad", "\xC3\x28").key("z").null().endObj();
    CHECK(w.ok());
    CHECK(strstr(out, "\"s\":\"a\\\"b\\\\c\\n\\u0001\"") != nullptr);
    CHECK(strstr(out, "\"arr\":[1,\"x\",{}]") != nullptr);
    CHECK(strstr(out, "\"bad\":\"\xEF\xBF\xBD(\"") != nullptr);
    JsonWriter w2(out, sizeof(out));
    w2.beginObj().kvBool("ok", true).kvInt("p", 1).key("caps").beginArr().str("tun").str("ota").endArr().endObj();
    CHECK(strcmp(out, "{\"ok\":true,\"p\":1,\"caps\":[\"tun\",\"ota\"]}") == 0);
    // przepelnienie
    char tiny[8];
    JsonWriter w3(tiny, sizeof(tiny));
    w3.beginObj().kv("long", "value").endObj();
    CHECK(!w3.ok());
    // round-trip
    char rt[256];
    JsonWriter w4(rt, sizeof(rt));
    w4.beginObj().kv("t", "Notatka \"1\" — ąę").kvInt("x", 2147483647).endObj();
    CHECK(d.parse(rt, w4.len()) == JsonDoc::Err::Ok);
    CHECK(d.getStr("t", s) && strcmp(s, "Notatka \"1\" — ąę") == 0);
}

// =====================================================================
// Sesja: polityka komend, wersje, auth.unlock
// =====================================================================
static void testSession() {
    printf("[P] polityka, wersje, auth\n");
    CHECK(checkPolicy(findCmd("nope"), true, false, ST_MENU) == PolicyResult::UnknownCmd);
    CHECK(checkPolicy(findCmd("ping"), false, true, ST_MENU) == PolicyResult::NeedHello);
    CHECK(checkPolicy(findCmd("hello"), false, true, ST_CALC) == PolicyResult::Ok);
    CHECK(checkPolicy(findCmd("settings.get"), true, true, ST_MENU) == PolicyResult::Locked);
    CHECK(checkPolicy(findCmd("status.get"), true, true, ST_OTA) == PolicyResult::Ok);
    CHECK(checkPolicy(findCmd("auth.unlock"), true, true, ST_PAIRING) == PolicyResult::Ok);
    CHECK(checkPolicy(findCmd("sec.setAiCode"), true, false, ST_SETTINGS) == PolicyResult::Busy);
    CHECK(checkPolicy(findCmd("sec.setAiCode"), true, false, ST_PHONE) == PolicyResult::Ok);
    CHECK(checkPolicy(findCmd("settings.set"), true, false, ST_SETTINGS) == PolicyResult::Busy);
    CHECK(checkPolicy(findCmd("settings.set"), true, false, ST_BUSY) == PolicyResult::Ok);
    CHECK(checkPolicy(findCmd("wifi.scan"), true, false, ST_CAMERA) == PolicyResult::Busy);
    CHECK(checkPolicy(findCmd("hist.list"), true, false, ST_OTA) == PolicyResult::Busy);   // „*" bez ota
    CHECK(checkPolicy(findCmd("ota.prepare"), true, false, ST_OTA) == PolicyResult::Ok);   // wznowienie
    CHECK(checkPolicy(findCmd("ota.commit"), true, false, ST_MENU) == PolicyResult::Busy);
    CHECK(findCmd("ping")->immediate && findCmd("status.get")->immediate && findCmd("ota.status")->immediate);
    CHECK(!findCmd("hello")->immediate);
    CHECK(strcmp(stateName(ST_PHONE), "phone") == 0);

    CHECK_EQ(negotiateVersion(1, 1, 1, 1), 1);
    CHECK_EQ(negotiateVersion(2, 1, 1, 1), 1);
    CHECK_EQ(negotiateVersion(3, 2, 1, 1), -1);   // aplikacja wymaga >= 2
    CHECK_EQ(negotiateVersion(1, 1, 3, 2), -1);   // kalkulator wymaga >= 2

    AuthGuard g;
    uint32_t t = 1000;
    for (int i = 0; i < 4; i++) CHECK(g.attempt(false, t) == AuthGuard::Result::Bad);
    CHECK_EQ(g.left(), 1);
    CHECK(g.attempt(false, t) == AuthGuard::Result::Lockout);   // 5. -> 60 s
    CHECK_EQ(g.retryAfterMs(t), 60000u);
    CHECK(g.attempt(true, t + 1000) == AuthGuard::Result::Lockout);   // w blokadzie kod nie jest sprawdzany
    t += 60001;
    CHECK(!g.lockedOut(t));
    CHECK(g.attempt(false, t) == AuthGuard::Result::Lockout);   // 6. -> 120 s
    CHECK_EQ(g.retryAfterMs(t), 120000u);
    for (int i = 0; i < 10; i++) { t += 4000000; g.attempt(false, t); }
    CHECK_EQ(g.retryAfterMs(t), 3600000u);   // max 1 h
    t += 3600001;
    CHECK(g.attempt(true, t) == AuthGuard::Result::Ok);
    CHECK_EQ(g.left(), 5);
    // zawijanie licznika ms
    AuthGuard g2;
    uint32_t tw = 0xFFFFFF00u;
    for (int i = 0; i < 5; i++) g2.attempt(false, tw);
    CHECK(g2.lockedOut(tw + 59000));
    CHECK(!g2.lockedOut(tw + 60001));

    CHECK(ctEqual("1234", "1234"));
    CHECK(!ctEqual("1234", "12345"));
    CHECK(!ctEqual("1234", "1235"));
    CHECK(!ctEqual("", "1"));
    CHECK(ctEqual("", ""));
}

// =====================================================================
// Walidatory
// =====================================================================
static void testUtil() {
    printf("[U] walidatory\n");
    CHECK(validDigitsCode("1") && validDigitsCode("12345678901") && !validDigitsCode("123456789012") && !validDigitsCode("") && !validDigitsCode("12a"));
    CHECK(validWifiPass("", 0));
    CHECK(!validWifiPass("1234567", 7));
    CHECK(validWifiPass("12345678", 8));
    std::string p63(63, 'a'), p64h(64, 'f'), p64x(64, 'g');
    CHECK(validWifiPass(p63.c_str(), 63) && validWifiPass(p64h.c_str(), 64) && !validWifiPass(p64x.c_str(), 64));
    CHECK(!validWifiPass("zażółć12", strlen("zażółć12")));
    CHECK(validSsid("a", 1) && !validSsid("", 0) && !validSsid(std::string(33, 'a').c_str(), 33));
    int vv[3];
    CHECK(parseVersion("3.0.1", vv) && vv[0] == 3 && vv[1] == 0 && vv[2] == 1);
    CHECK(!parseVersion("3.0", vv) && !parseVersion("3.0.1.2", vv) && !parseVersion("3..1", vv) && !parseVersion("v3.0.1", vv) && !parseVersion("3.0.1-beta", vv));
    CHECK(cmpVersion("2.10.0", "2.9.9") > 0 && cmpVersion("3.0.0", "3.0.0") == 0 && cmpVersion("2.4.0", "3.0.1") < 0);
    CHECK_EQ(otaVersionPolicy("3.0.0", "3.0.1", false), 0);
    CHECK_EQ(otaVersionPolicy("3.0.0", "3.0.0", true), 1);
    CHECK_EQ(otaVersionPolicy("3.0.1", "2.4.0", false), 2);
    CHECK_EQ(otaVersionPolicy("3.0.1", "2.4.0", true), 3);
    CHECK_EQ(panicKeyFromName("MU"), 27);
    CHECK_EQ(panicKeyFromName("MUL"), 19);
    CHECK_EQ(panicKeyFromName("EQ"), 0);
    CHECK(strcmp(panicKeyName(25), "SQRT") == 0 && panicKeyName(4) == nullptr);
    CHECK(bleModeFromName("always") == 2 && bleModeFromName("x") == -1 && strcmp(netPrefName(3), "phone") == 0);
    CHECK_EQ(utf16Length("abc", 3), 3);
    CHECK_EQ(utf16Length("ą", 2), 1);
    CHECK_EQ(utf16Length("\xF0\x9F\x98\x80", 4), 2);   // emoji = 2 jednostki UTF-16 (JS)
    CHECK_EQ(utf16Length("\xC3", 1), -1);
    CHECK_EQ(utf8Truncate("aąb", 4, 2), 1u);            // nie tnie w srodku „ą"
    CHECK_EQ(utf8Truncate("aąb", 4, 3), 3u);
    CHECK_EQ(utf8Truncate("abc", 3, 80), 3u);
    uint8_t raw[64];
    CHECK_EQ(base64Decode("TWFu", 4, raw, sizeof(raw)), 3);
    CHECK(memcmp(raw, "Man", 3) == 0);
    CHECK_EQ(base64Decode("TWE=", 4, raw, sizeof(raw)), 2);
    CHECK_EQ(base64Decode("TW!=", 4, raw, sizeof(raw)), -1);
    uint8_t h32[32];
    char hx[65];
    for (int i = 0; i < 32; i++) h32[i] = (uint8_t)(i * 7);
    hexEncode(h32, 32, hx);
    uint8_t back[32];
    CHECK(hexDecode(hx, back, 32) && memcmp(back, h32, 32) == 0);
    CHECK(!hexDecode("zz", back, 1));
    char bid[9];
    bondIdFromHash(h32, bid);
    CHECK(strcmp(bid, "00070e15") == 0);

    // naglowek obrazu
    uint8_t img[128] = {};
    img[0] = 0xE9; img[12] = 0x09; img[13] = 0x00;
    putU32(img + 32, kAppDescMagic);
    memcpy(img + 48, "3.0.1", 5);
    CHECK(checkImageHeader(img, sizeof(img), "3.0.1") == ImgCheck::Ok);
    CHECK(checkImageHeader(img, sizeof(img), "3.0.2") == ImgCheck::Version);
    CHECK(checkImageHeader(img, 40, "3.0.1") == ImgCheck::TooShort);
    img[12] = 0x05;
    CHECK(checkImageHeader(img, sizeof(img), "3.0.1") == ImgCheck::Chip);
    img[12] = 0x09; img[32] = 0;
    CHECK(checkImageHeader(img, sizeof(img), "3.0.1") == ImgCheck::AppDesc);
    img[0] = 0;
    CHECK(checkImageHeader(img, sizeof(img), "3.0.1") == ImgCheck::Magic);
    CHECK(maxPayloadForMtu(517) == 498 && maxPayloadForMtu(185) == 166 && maxPayloadForMtu(103) == 0);
}

// =====================================================================
// Fuzzing (losowe ramki i JSON; z -fsanitize=address,undefined)
// =====================================================================
static void testFuzz() {
    printf("[F] fuzzing\n");
    static uint8_t mbuf[kMaxMsg + 1];
    CtrlReassembler ra;
    ra.init(mbuf, kMaxMsg);
    static uint8_t blk[kBlock];
    StreamRx rx;
    rx.init(blk, sizeof(blk));
    rx.open(1, 1, 0);
    MemSink sink;
    JNode nodes[128];
    JsonDoc d;
    d.init(nodes, 128);
    uint8_t fr[600];
    for (int it = 0; it < 300000; it++) {
        size_t n = rnd() % 540;
        for (size_t i = 0; i < n; i++) fr[i] = (uint8_t)rnd();
        if (n >= kHdrLen && (rnd() & 1)) {   // czesciej poprawna dlugosc
            fr[0] = (uint8_t)((rnd() & 1) ? (1 + rnd() % 4) : (0x10 + rnd() % 4));
            fr[2] = (uint8_t)(rnd() % 3); fr[3] = 0;
            fr[4] = 1; fr[5] = 0;
            const uint16_t len = (uint16_t)(n - kHdrLen - ((fr[1] & F_CRC) ? 4 : 0));
            if (n >= kHdrLen + ((fr[1] & F_CRC) ? 4 : 0)) putU16(fr + 10, len);
            if (rnd() % 4 == 0) putU32(fr + 6, 0);
        }
        FrameView f;
        if (parseFrame(fr, n, f) != ParseResult::Ok) continue;
        if (isCtrlType(f.h.type)) {
            auto o = ra.push(f, (uint32_t)it);
            if (o.kind == CtrlReassembler::Kind::Message) {
                d.parse((char*)mbuf, o.len);
            }
            ra.tick((uint32_t)it * 3);
        } else if (f.h.type == T_DATA) {
            StreamAction a = rx.onData(f, (uint32_t)it, sink);
            (void)a;
            if (rnd() % 1000 == 0) { rx.open(1, (uint16_t)(rnd() % 3), (uint32_t)sink.got.size()); }
        }
    }
    // losowy tekst w stylu JSON
    const char alpha[] = "{}[]\":,0123456789-.eE truefalsnul\\u\xC4\x85";
    for (int it = 0; it < 200000; it++) {
        char t[200];
        size_t n = rnd() % 199;
        for (size_t i = 0; i < n; i++) t[i] = alpha[rnd() % (sizeof(alpha) - 1)];
        t[n] = 0;
        d.parse(t, n);
    }
    CHECK(true);
}

int main() {
    testAnnexA();
    testCtrlErrors();
    testStreams();
    testNakErrata();
    testJson();
    testSession();
    testUtil();
    testFuzz();
    printf("\n%d OK, %d FAIL\n", g_pass, g_fail);
    return g_fail ? 1 : 0;
}
