// ble/ble_tunnel.cpp — tunel TCP przez telefon: KalkTransport dla
// WiFiClientSecure (mbedTLS BIO nad strumieniem BLE). TLS koncowka-koncowka
// kalkulator <-> api.kalkmate.pl — telefon widzi tylko zaszyfrowane bajty.
// docs/ble-protocol.md rozdz. 3, 9.9, 10.1.
#include "ble/ble_priv.h"

#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <new>

#include "ble/ble.h"
#include "ble/proto/km_frame.h"
#include "ble/proto/km_json.h"
#include "data/event_log.h"
#include "kalk/core.h"
#include "kalk/http.h"

#include "esp_heap_caps.h"
#include "esp_log.h"

static const char* TAG = "ble_tun";

namespace {

constexpr uint32_t kRxRing = km::kRxWindow;   // = okno ogloszone w tun.open (16384)
constexpr uint32_t kTxRing = 16384;           // niepotwierdzone dane w gore
constexpr uint32_t kOpenTimeoutMs = 15000;    // 6.6: tun.open 15 s
constexpr int kMaxTunnels = 2;

class BleTunnel;
BleTunnel* s_open[kMaxTunnels] = {nullptr, nullptr};
volatile int s_count = 0;

class BleTunnel : public KalkTransport {
 public:
    bool open(const char* host, uint16_t port, uint32_t timeoutMs) override;
    int send(const uint8_t* buf, size_t len) override;
    int recv(uint8_t* buf, size_t len) override;
    void close() override;
    const char* extraHeaders() const override { return hdr_; }

    uint16_t chan_ = 0;
    BleTunPipe* pipe_ = nullptr;

 private:
    char hdr_[80] = "";
};

BleTunPipe* allocPipe() {
    void* mem = heap_caps_malloc(sizeof(BleTunPipe), MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (!mem) return nullptr;
    BleTunPipe* p = new (mem) BleTunPipe();
    p->txBuf = (uint8_t*)heap_caps_malloc(kTxRing, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    p->rxBuf = (uint8_t*)heap_caps_malloc(kRxRing, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    p->txCap = kTxRing;
    p->rxCap = kRxRing;
    p->lastWindow = kRxRing;
    if (!p->txBuf || !p->rxBuf) {
        bleTunPipeFree(p);
        return nullptr;
    }
    return p;
}

void track(BleTunnel* t, bool add) {
    bleLinkLock();
    for (BleTunnel*& x : s_open) {
        if (add && !x) { x = t; s_count = s_count + 1; break; }
        if (!add && x == t) { x = nullptr; s_count = s_count - 1; break; }
    }
    bleLinkUnlock();
}

bool BleTunnel::open(const char* host, uint16_t port, uint32_t timeoutMs) {
    if (!blePhoneOnline() || s_count >= kMaxTunnels || !host) return false;
    chan_ = bleLinkAllocChan();
    if (!chan_) return false;
    pipe_ = allocPipe();
    if (!pipe_) return false;
    // Slot odbiorczy PRZED tun.open — telefon moze nadac DATA zaraz po RESP.
    if (!bleLinkTunnelAttach(chan_, pipe_)) {
        bleTunPipeFree(pipe_);
        pipe_ = nullptr;
        return false;
    }
    track(this, true);
    snprintf(hdr_, sizeof(hdr_), "x-transport: ble\r\nx-relay-app: %s\r\n", g_bleSess.app[0] ? g_bleSess.app : "unknown");

    char req[192];
    km::JsonWriter w(req, sizeof(req));
    w.beginObj().kv("cmd", "tun.open").kvInt("chan", chan_).kv("host", host).kvInt("port", port)
        .kvInt("window", kRxRing).kvInt("connectMs", timeoutMs < 12000 ? timeoutMs : 12000).endObj();
    char resp[256];
    const uint32_t to = timeoutMs + 3000 < kOpenTimeoutMs ? timeoutMs + 3000 : kOpenTimeoutMs;
    const bool got = bleLinkRequest(req, w.len(), resp, sizeof(resp), to);
    uint32_t window = 65536;
    bool ok = false;
    if (got) {
        km::JNode n[16];
        km::JsonDoc d;
        d.init(n, 16);
        bool okv = false;
        int64_t wv;
        if (d.parse(resp, strlen(resp)) == km::JsonDoc::Err::Ok && d.getBool("ok", okv) && okv) {
            ok = true;
            if (d.getInt("window", wv) && wv >= (int64_t)km::kBlock && wv <= 0x7FFFFFFF) window = (uint32_t)wv;
        } else {
            const char* e = "?";
            d.getStr("err", e);
            logEventf("BLE", "tun.open %s: %s", host, e);
        }
    } else {
        logEventf("BLE", "tun.open %s: brak odpowiedzi", host);
    }
    if (!ok) return false;   // close() (stop() klienta TLS) zwolni chan i pipe
    bleLinkLock();
    pipe_->phoneWindow = window;
    pipe_->txReady = true;
    bleLinkUnlock();
    ESP_LOGI(TAG, "tunel %u -> %s:%u (okno %u)", (unsigned)chan_, host, (unsigned)port, (unsigned)window);
    return true;
}

int BleTunnel::send(const uint8_t* buf, size_t len) {
    if (!pipe_) return -2;
    bleLinkLock();
    if (pipe_->reset || !pipe_->txReady) {
        bleLinkUnlock();
        return -2;
    }
    const uint32_t used = pipe_->txEnd - pipe_->txBase;
    uint32_t n = pipe_->txCap - used;
    if (n > len) n = (uint32_t)len;
    for (uint32_t i = 0; i < n; i++) pipe_->txBuf[(pipe_->txEnd + i) % pipe_->txCap] = buf[i];
    pipe_->txEnd += n;
    bleLinkUnlock();
    return (int)n;   // 0 = pierscien pelny (WANT_WRITE)
}

int BleTunnel::recv(uint8_t* buf, size_t len) {
    if (!pipe_) return -2;
    bleLinkLock();
    const uint32_t avail = pipe_->rxHead - pipe_->rxTail;
    if (avail == 0) {
        const int r = pipe_->reset ? -2 : (pipe_->rxEof ? -1 : 0);
        bleLinkUnlock();
        return r;
    }
    uint32_t n = avail < len ? avail : (uint32_t)len;
    for (uint32_t i = 0; i < n; i++) buf[i] = pipe_->rxBuf[(pipe_->rxTail + i) % pipe_->rxCap];
    pipe_->rxTail += n;
    // Zwolnione miejsce: nowe okno w ACK, gdy wczesniej bylo male (6.5, okno 0).
    const uint32_t freeNow = pipe_->rxCap - (pipe_->rxHead - pipe_->rxTail);
    if ((pipe_->lastWindow < km::kBlock && freeNow >= km::kBlock) || freeNow >= pipe_->lastWindow + 8192)
        pipe_->wantAck = true;
    bleLinkUnlock();
    return (int)n;
}

void BleTunnel::close() {
    if (pipe_) {
        bleLinkLock();
        const bool clean = pipe_->rxEof && !pipe_->reset;
        bleLinkUnlock();
        // Serwer zamknal (FIN) -> polzamkniecie LAST; inaczej przerwanie RST.
        bleLinkTunnelRelease(chan_, pipe_, !clean);
        pipe_ = nullptr;
    }
    if (chan_) track(this, false);
    delete this;
}

bool hookActive() { return bleRelayIsBound() && blePhoneOnline(); }

KalkTransport* hookCreate(const char*, uint16_t) { return new (std::nothrow) BleTunnel(); }

const KalkTransportHooks kHooks = {hookActive, hookCreate};

}  // namespace

void bleTunPipeFree(BleTunPipe* p) {
    if (!p) return;
    if (p->txBuf) heap_caps_free(p->txBuf);
    if (p->rxBuf) heap_caps_free(p->rxBuf);
    p->~BleTunPipe();
    heap_caps_free(p);
}

void bleTunnelInstallHooks() { kalkSetTransportHooks(&kHooks); }

void bleTunnelAbortAll(const char* err) {
    bleLinkLock();
    for (BleTunnel* t : s_open) {
        if (!t || !t->pipe_) continue;
        t->pipe_->reset = true;   // recv/send od razu zwroca blad (panic: solPost konczy sie sam)
        snprintf(t->pipe_->err, sizeof(t->pipe_->err), "%s", err);
        bleLinkCloseStream(t->chan_, err);
    }
    bleLinkUnlock();
}

int bleTunnelCount() { return s_count; }
