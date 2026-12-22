// ble/ble_link.cpp — zadanie bleLink: ramki z CTRL_RX/DATA_RX, reasemblacja
// CTRL, strumienie (blob, OTA, tunel) z oknem kredytowym, notyfikacje z
// ponawianiem przy braku mbufow (BLE_HS_ENOMEM -> czekaj na NOTIFY_TX).
// docs/ble-protocol.md rozdz. 6. Logika ramek/strumieni: ble/proto (testy hostowe).
#include "ble/ble_priv.h"

#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <new>

#include "ble/ble.h"
#include "ble/proto/km_crc32.h"
#include "ble/proto/km_ctrl.h"
#include "ble/proto/km_frame.h"
#include "ble/proto/km_json.h"
#include "ble/proto/km_stream.h"
#include "data/event_log.h"
#include "ui/panic.h"   // _panicRequested — panic z dowolnego ekranu (4.2)
#include "kalk/core.h"

#include "esp_heap_caps.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/idf_additions.h"
#include "freertos/queue.h"
#include "freertos/semphr.h"
#include "freertos/task.h"

static const char* TAG = "ble_link";

namespace {

constexpr int kRxQueueLen = 48;
constexpr int kTxQueueLen = 16;
constexpr int kMaxSlots = 4;          // 6.5: maks. 4 otwarte strumienie
constexpr int kMaxPending = 4;        // zadania kalkulator -> telefon w toku
constexpr uint32_t kHelloTimeoutMs = 10000;
constexpr uint32_t kKeepaliveMs = 5000;
constexpr uint32_t kIdleSlowMs = 3000;
constexpr uint32_t kBlobWindow = 65536;   // 6.5: domyslne okno telefonu dla blobow
constexpr size_t kFrameMax = 517;

struct RxItem {
    uint8_t data;      // 0 = CTRL_RX, 1 = DATA_RX
    uint16_t len;
    uint8_t buf[kFrameMax];
};

enum : uint8_t { TX_CTRL = 1, TX_BLOB = 2 };
struct TxItem {
    uint8_t kind;
    uint8_t type;
    uint16_t seq;     // CTRL: seq; BLOB: chan
    uint32_t len;
    uint8_t* data;    // PSRAM (free() po wyslaniu)
};

// Zrodlo blobu w pamieci.
class MemSource : public km::StreamSource {
 public:
    const uint8_t* data = nullptr;
    uint32_t size = 0;
    size_t read(uint32_t off, uint8_t* dst, size_t len) override {
        if (off >= size) return 0;
        size_t n = size - off;
        if (n > len) n = len;
        memcpy(dst, data + off, n);
        return n;
    }
    uint32_t avail() override { return size; }
    bool ended() override { return true; }
};

// Zrodlo/ujscie tunelu nad BleTunPipe (pod mutexem linku).
class PipeSource : public km::StreamSource {
 public:
    BleTunPipe* p = nullptr;
    size_t read(uint32_t off, uint8_t* dst, size_t len) override {
        if (off < p->txBase || off >= p->txEnd) return 0;
        size_t n = p->txEnd - off;
        if (n > len) n = len;
        for (size_t i = 0; i < n; i++) dst[i] = p->txBuf[(off + i) % p->txCap];
        return n;
    }
    uint32_t avail() override { return p->txEnd; }
    bool ended() override { return p->txFin; }
};

class PipeSink : public km::StreamSink {
 public:
    BleTunPipe* p = nullptr;
    const char* commit(uint32_t, const uint8_t* data, size_t len, bool last) override {
        const uint32_t used = p->rxHead - p->rxTail;
        if (len > p->rxCap - used) return "E_INTERNAL";   // telefon przekroczyl okno
        for (size_t i = 0; i < len; i++) p->rxBuf[(p->rxHead + i) % p->rxCap] = data[i];
        p->rxHead += (uint32_t)len;
        if (last) p->rxEof = true;
        return nullptr;
    }
    uint32_t window() override {
        const uint32_t w = p->rxCap - (p->rxHead - p->rxTail);
        p->lastWindow = w;
        return w;
    }
};

enum : uint8_t { SK_NONE = 0, SK_BLOB, SK_OTA, SK_TUN };

struct Slot {
    uint8_t kind = SK_NONE;
    uint16_t chan = 0;
    bool txOn = false;
    bool rxOn = false;
    km::StreamTx tx;
    km::StreamRx rx;
    km::StreamSink* sink = nullptr;
    uint8_t* blk = nullptr;         // bufor bloku odbiorcy (PSRAM)
    MemSource mem;
    uint8_t* blobData = nullptr;
    PipeSource psrc;
    PipeSink psink;
    BleTunPipe* pipe = nullptr;
    void (*onReset)(const char*) = nullptr;
    bool closeReq = false;
    char rstErr[24] = "";
    bool pendingAck = false;        // ACK do wyslania (np. po zwolnieniu bufora)
};

struct Pending {
    bool used = false;
    uint16_t seq = 0;
    SemaphoreHandle_t sem = nullptr;
    char* resp = nullptr;
    size_t cap = 0;
    volatile bool ok = false;
};

TaskHandle_t s_task = nullptr;
volatile bool s_stop = false;
QueueHandle_t s_rxq = nullptr;
QueueHandle_t s_txq = nullptr;
SemaphoreHandle_t s_mtx = nullptr;
uint8_t* s_reasmBuf = nullptr;
km::CtrlReassembler s_reasm;
km::SeqGen s_seq(true);
Slot s_slots[kMaxSlots];
Pending s_pend[kMaxPending];
uint16_t s_nextChan = 1;
uint8_t s_frame[kFrameMax];

volatile bool s_readyPending = false;
volatile uint32_t s_readyAtMs = 0;
volatile int s_keepaliveRefs = 0;
uint32_t s_lastKeepalive = 0;
uint32_t s_lastActive = 0;
bool s_fast = false;
uint32_t s_lastBattery = 0;

void lock() { xSemaphoreTakeRecursive(s_mtx, portMAX_DELAY); }
void unlock() { xSemaphoreGiveRecursive(s_mtx); }

uint32_t s_txNaks = 0, s_txBusy = 0;   // diagnostyka nadawania strumieni

// Dziennik zdarzen (panel admina) + port USB.
template <typename... A> void bleDiag(const char* fmt, A... a) {
    char m[120];
    snprintf(m, sizeof(m), fmt, a...);
    logEvent("BLE", m);
    Serial.printf("[BLE] %s\n", m);
}

size_t maxPayload() { return km::maxPayloadForMtu(g_bleSess.mtu); }

// Notyfikacja z ponowieniami przy braku mbufow.
bool sendFrame(bool data, const uint8_t* buf, size_t len, uint32_t budgetMs) {
    const uint32_t t0 = millis();
    for (;;) {
        if (!g_bleSess.connected || !g_bleSess.subscribed) return false;
        if (bleCoreNotify(data, buf, len)) return true;
        if (millis() - t0 >= budgetMs) return false;
        bleCoreWaitTx(10);
    }
}

bool sendCtrlNow(uint8_t type, uint16_t seq, const uint8_t* msg, size_t len) {
    const size_t mp = maxPayload();
    if (!mp) return false;
    km::CtrlFragmenter fr;
    fr.begin(type, seq, msg, len, mp);
    size_t n;
    while (fr.next(s_frame, sizeof(s_frame), n)) {
        if (!sendFrame(false, s_frame, n, 1000)) return false;
    }
    return true;
}

void sendCtrlErr(uint16_t seq, const char* err) {
    char j[48];
    const int n = snprintf(j, sizeof(j), "{\"err\":\"%s\"}", err);
    sendCtrlNow(km::T_ERR, seq, (const uint8_t*)j, (size_t)n);
}

void sendAckNak(uint16_t chan, uint16_t gen, const km::StreamAction& a, bool onDataTx) {
    km::FrameHdr h;
    h.chan = chan;
    h.seq = gen;
    h.off = a.off;
    uint8_t w[4];
    if (a.kind == km::StreamAction::Ack) {
        h.type = km::T_ACK;
        h.len = 4;
        km::putU32(w, a.window);
    } else {
        h.type = km::T_NAK;
        h.len = 0;
    }
    const size_t n = km::encodeFrame(s_frame, sizeof(s_frame), h, w);
    if (n) sendFrame(onDataTx, s_frame, n, 200);
}

void sendRst(uint16_t chan, uint16_t gen, const char* err) {
    char j[64];
    const int jl = snprintf(j, sizeof(j), "{\"err\":\"%s\"}", err ? err : "E_INTERNAL");
    km::FrameHdr h;
    h.type = km::T_RST;
    h.chan = chan;
    h.seq = gen;
    h.len = (uint16_t)jl;
    const size_t n = km::encodeFrame(s_frame, sizeof(s_frame), h, (const uint8_t*)j);
    if (n) sendFrame(true, s_frame, n, 200);
}

Slot* findSlot(uint16_t chan) {
    for (Slot& s : s_slots)
        if (s.kind != SK_NONE && s.chan == chan) return &s;
    return nullptr;
}

Slot* freeSlot() {
    for (Slot& s : s_slots)
        if (s.kind == SK_NONE) return &s;
    return nullptr;
}

void releaseSlot(Slot& s) {
    if (s.blobData) free(s.blobData);
    if (s.blk) heap_caps_free(s.blk);
    if (s.pipe) {
        s.pipe->reset = s.pipe->reset || !s.pipe->rxEof;
        if (s.pipe->orphan) bleTunPipeFree(s.pipe);
    }
    s = Slot();
}

// Zamkniecie z RST (wyslanym przez nas) albo po RST od telefonu (sendIt=false).
void resetSlot(Slot& s, const char* err, bool sendIt) {
    if (sendIt) sendRst(s.chan, s.txOn ? s.tx.gen() : s.rx.gen(), err);
    if (s.pipe) {
        s.pipe->reset = true;
        snprintf(s.pipe->err, sizeof(s.pipe->err), "%s", err ? err : "E_NET");
    }
    if (s.onReset) s.onReset(err ? err : "E_CANCELLED");
    releaseSlot(s);
}

void failAllPending() {
    for (Pending& p : s_pend) {
        if (p.used && p.sem) {
            p.ok = false;
            xSemaphoreGive(p.sem);
        }
    }
}

void dropAllSlots(const char* err) {
    for (Slot& s : s_slots) {
        if (s.kind == SK_NONE) continue;
        if (s.pipe) {
            s.pipe->reset = true;
            snprintf(s.pipe->err, sizeof(s.pipe->err), "%s", err);
        }
        releaseSlot(s);
    }
}

// ---------------------------------------------------------------------
// Odbior
// ---------------------------------------------------------------------
void onCtrlMessage(const km::CtrlReassembler::Out& o) {
    switch (o.type) {
        case km::T_REQ:
            if (!km::SeqGen::isPhoneSeq(o.seq)) { sendCtrlErr(o.seq, "E_PROTO"); return; }
            if (bleRpcImmediate(o.seq, o.data, o.len)) return;
            if (!bleRpcEnqueue(o.seq, o.data, o.len))
                bleRpcSendError(o.seq, "E_BUSY", "state", "inflight");   // 5. zadanie w toku (errata p.4)
            return;
        case km::T_RESP:
        case km::T_ERR:
            for (Pending& p : s_pend) {
                if (p.used && p.seq == o.seq) {
                    const size_t n = o.len < p.cap - 1 ? o.len : p.cap - 1;
                    memcpy(p.resp, o.data, n);
                    p.resp[n] = '\0';
                    p.ok = (o.type == km::T_RESP);
                    xSemaphoreGive(p.sem);
                    return;
                }
            }
            if (o.type == km::T_ERR) ESP_LOGE(TAG, "ERR od telefonu dla seq %u", (unsigned)o.seq);
            return;
        case km::T_EVT:
            bleRpcOnEvent(o.data, o.len);
            return;
        default:
            return;
    }
}

void handleData(const km::FrameView& f, uint32_t now) {
    Slot* s = findSlot(f.h.chan);
    if (!s || !s->rxOn) {
        sendRst(f.h.chan, f.h.seq, "E_NO_STREAM");
        return;
    }
    const km::StreamAction a = s->rx.onData(f, now, *s->sink);
    switch (a.kind) {
        case km::StreamAction::Ack:
        case km::StreamAction::Nak:
            sendAckNak(s->chan, s->rx.gen(), a, true);
            break;
        case km::StreamAction::Rst:
            resetSlot(*s, a.err, true);
            return;
        default:
            break;
    }
    s_lastActive = now;
    if (s->kind == SK_OTA && s->rx.finished()) {
        // Caly obraz przyjety — slot zwolniony, kontekst Update zostaje w ble_ota.
        s->rxOn = false;
        releaseSlot(*s);
    }
}

void handleAckNak(const km::FrameView& f, uint32_t now) {
    Slot* s = findSlot(f.h.chan);
    if (!s || !s->txOn || f.h.seq != s->tx.gen()) return;   // obce/stare — ignoruj
    if (f.h.type == km::T_ACK) {
        if (f.h.len < 4) return;
        const uint32_t before = s->tx.acked();
        s->tx.onAck(f.h.off, km::getU32(f.payload));
        if (s->tx.acked() > before) s->tx.touch(now);   // postep: timeout ACK liczymy od nowa
        if (s->pipe) s->pipe->txBase = s->tx.acked();   // zwolnij potwierdzone dane
    } else {
        s->tx.onNak(f.h.off);
        s_txNaks++;
    }
    s_lastActive = now;
    if (s->tx.done()) {
        s->txOn = false;
        if (s->kind == SK_BLOB || (s->kind == SK_TUN && s->pipe && (s->pipe->rxEof || s->pipe->orphan))) releaseSlot(*s);
    }
}

void handleRx(const RxItem& it, uint32_t now) {
    km::FrameView f;
    if (km::parseFrame(it.buf, it.len, f) != km::ParseResult::Ok) {
        ESP_LOGE(TAG, "zla ramka (%u B)", (unsigned)it.len);
        return;
    }
    const km::RxChar ch = it.data ? km::RxChar::DataRx : km::RxChar::CtrlRx;
    if (!km::frameTypeAllowed(f.h.type, ch)) {
        ESP_LOGE(TAG, "typ 0x%02x niedozwolony na tej charakterystyce", f.h.type);
        return;
    }
    if (km::isCtrlType(f.h.type)) {
        const auto o = s_reasm.push(f, now);
        if (o.kind == km::CtrlReassembler::Kind::Message) onCtrlMessage(o);
        else if (o.kind == km::CtrlReassembler::Kind::Error) sendCtrlErr(o.seq, km::ctrlErrName(o.err));
        return;
    }
    lock();
    switch (f.h.type) {
        case km::T_DATA: handleData(f, now); break;
        case km::T_ACK:
        case km::T_NAK: handleAckNak(f, now); break;
        case km::T_RST: {
            Slot* s = findSlot(f.h.chan);
            if (s) {
                char err[24] = "E_CANCELLED";
                char tmp[128];
                const size_t n = f.h.len < sizeof(tmp) - 1 ? f.h.len : sizeof(tmp) - 1;
                memcpy(tmp, f.payload, n);
                tmp[n] = '\0';
                km::JNode nodes[8];
                km::JsonDoc d;
                d.init(nodes, 8);
                const char* e;
                if (d.parse(tmp, n) == km::JsonDoc::Err::Ok && d.getStr("err", e)) snprintf(err, sizeof(err), "%s", e);
                if (s->kind == SK_TUN && s->txOn && !s->tx.done())
                    bleDiag("tunel RST od telefonu %.*s ack=%u", (int)n, tmp, (unsigned)s->tx.acked());
                resetSlot(*s, err, false);   // odbiorca RST nie odpowiada
            }
            break;
        }
        default: break;
    }
    unlock();
}

// ---------------------------------------------------------------------
// Nadawanie
// ---------------------------------------------------------------------
void processTxQueue() {
    TxItem t;
    while (xQueueReceive(s_txq, &t, 0) == pdTRUE) {
        if (t.kind == TX_CTRL) {
            if (g_bleSess.subscribed) sendCtrlNow(t.type, t.seq, t.data, t.len);
            free(t.data);
        } else if (t.kind == TX_BLOB) {
            lock();
            Slot* s = findSlot(t.seq);
            if (s && s->kind == SK_BLOB) {
                s->blobData = t.data;
                s->mem.data = t.data;
                s->mem.size = t.len;
                s->tx.open(s->chan, 1, 0, kBlobWindow, km::kBlock);
                s->txOn = true;
            } else {
                free(t.data);
            }
            unlock();
        }
    }
}

void pumpStreams(uint32_t now) {
    lock();
    const size_t mp = maxPayload();
    for (Slot& s : s_slots) {
        if (s.kind == SK_NONE) continue;
        if (s.closeReq) {
            resetSlot(s, s.rstErr[0] ? s.rstErr : "E_CANCELLED", s.rstErr[0] != 0);
            continue;
        }
        if (s.kind == SK_TUN && s.pipe) {
            BleTunPipe* p = s.pipe;
            if (!s.txOn && p->txReady && !s.tx.done()) {
                s.tx.open(s.chan, 1, 0, p->phoneWindow, km::kBlock);
                s.txOn = true;
            }
            if (p->wantAck && s.rxOn) {
                p->wantAck = false;
                sendAckNak(s.chan, s.rx.gen(), s.rx.currentAck(*s.sink), true);
            }
            if (p->orphan && !s.txOn && (p->rxEof || p->reset)) { releaseSlot(s); continue; }
        }
        if (s.txOn) {
            if (!s.tx.tick(now)) {
                if (s.kind == SK_TUN) bleDiag("tunel TX %s ack=%u nadane=%u nak=%u busy=%u mtu=%u",
                    s.tx.failErr() ? s.tx.failErr() : "?", (unsigned)s.tx.acked(), (unsigned)s.tx.sent(),
                    (unsigned)s_txNaks, (unsigned)s_txBusy, (unsigned)g_bleSess.mtu);
                resetSlot(s, s.tx.failErr() ? s.tx.failErr() : "E_TIMEOUT", true);
                continue;
            }
            km::StreamSource& src = (s.kind == SK_TUN) ? (km::StreamSource&)s.psrc : (km::StreamSource&)s.mem;
            int budget = 8;   // ramek na obieg — CTRL i inne strumienie tez maja szanse
            size_t n;
            for (; budget-- > 0 && mp; ) {
                const km::StreamTx before = s.tx;
                if (!s.tx.next(s_frame, sizeof(s_frame), mp, now, src, n)) break;
                if (!sendFrame(true, s_frame, n, 100)) {
                    // Brak mbufow: cofnij ramke, zeby nie powstala luka (NAK i nadawanie
                    // calego bloku od nowa) — pojdzie w nastepnym obiegu.
                    s.tx = before;
                    s_txBusy++;
                    break;
                }
                s_lastActive = now;
            }
        }
    }
    unlock();
}

bool anySlot() {
    for (Slot& s : s_slots)
        if (s.kind != SK_NONE) return true;
    return false;
}

void linkTask(void*) {
    RxItem* it = (RxItem*)heap_caps_malloc(sizeof(RxItem), MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    while (!s_stop) {
        if (it && xQueueReceive(s_rxq, it, pdMS_TO_TICKS(10)) == pdTRUE) {
            const uint32_t now = millis();
            handleRx(*it, now);
            int more = 16;
            while (more-- > 0 && xQueueReceive(s_rxq, it, 0) == pdTRUE) handleRx(*it, now);
        }
        if (s_stop) break;
        const uint32_t now = millis();
        // Panic: flaga ustawiana przez kazda petle UI (panicCheck/_setPanicCheck/...).
        // Zbocze -> bye{panic}, RST tuneli, rozlaczenie, advertising OFF (<= ~20 ms).
        {
            static bool lastPanic = false;
            const bool p = _panicRequested;
            if (p && !lastPanic) blePanic();
            lastPanic = p;
        }
        bleCoreTick();
        bleOtaTick();
        {
            const auto o = s_reasm.tick(now);
            if (o.kind == km::CtrlReassembler::Kind::Error) sendCtrlErr(o.seq, km::ctrlErrName(o.err));
        }
        processTxQueue();
        pumpStreams(now);

        // Brak hello 10 s po zaszyfrowaniu i subskrypcji -> bye no_hello (6.6).
        if (s_readyPending && !g_bleSess.helloDone && now - s_readyAtMs > kHelloTimeoutMs) {
            s_readyPending = false;
            bleLinkBye("no_hello", true);
        }
        if (g_bleSess.helloDone) s_readyPending = false;

        // evt keepalive co 5 s przy tunelu / dialogu w imieniu telefonu.
        if (g_bleSess.helloDone && (bleTunnelCount() > 0 || s_keepaliveRefs > 0) && now - s_lastKeepalive >= kKeepaliveMs) {
            s_lastKeepalive = now;
            static const char ka[] = "{\"evt\":\"keepalive\"}";
            sendCtrlNow(km::T_EVT, s_seq.next(), (const uint8_t*)ka, sizeof(ka) - 1);
        }
        // Parametry lacza: transfer przy strumieniu, spoczynek 3 s po ostatnim.
        // Postep wysylki przez telefon co 2 s (tylko port USB).
        {
            static uint32_t lastDiag = 0;
            if (bleTunnelCount() > 0 && now - lastDiag >= 2000) {
                lastDiag = now;
                lock();
                for (Slot& t : s_slots)
                    if (t.kind == SK_TUN && t.pipe)
                        Serial.printf("[BLE] tunel %u: w buforze=%u nadane=%u ack=%u okno=%u nak=%u busy=%u\n",
                            (unsigned)t.chan, (unsigned)t.pipe->txEnd, (unsigned)t.tx.sent(), (unsigned)t.tx.acked(),
                            (unsigned)t.tx.window(), (unsigned)s_txNaks, (unsigned)s_txBusy);
                unlock();
            }
        }
        const bool active = anySlot() && bleState() != BLE_ST_CAMERA;
        if (active) s_lastActive = now;
        const bool wantFast = active || (now - s_lastActive < kIdleSlowMs && bleState() != BLE_ST_CAMERA);
        // s_fast zmienia sie dopiero, gdy prosba faktycznie poszla (bleCoreSetFast
        // odklada ja przez 6 s po polaczeniu / przy procedurze w toku) — ponowi sie.
        if (g_bleSess.connected && wantFast != s_fast && bleCoreSetFast(wantFast)) s_fast = wantFast;
        if (g_bleSess.helloDone && now - s_lastBattery >= 5000) {
            s_lastBattery = now;
            bleRpcBatteryTick();
        }
    }
    if (it) heap_caps_free(it);
    s_task = nullptr;
    vTaskDelete(nullptr);
}

}  // namespace

// =====================================================================
// API
// =====================================================================
bool bleLinkStart() {
    if (s_task) return true;
    if (!s_mtx) s_mtx = xSemaphoreCreateRecursiveMutex();
    if (!s_rxq) s_rxq = xQueueCreateWithCaps(kRxQueueLen, sizeof(RxItem), MALLOC_CAP_SPIRAM);
    if (!s_txq) s_txq = xQueueCreate(kTxQueueLen, sizeof(TxItem));
    if (!s_reasmBuf) s_reasmBuf = (uint8_t*)heap_caps_malloc(km::kMaxMsg + 1, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (!s_mtx || !s_rxq || !s_txq || !s_reasmBuf) {
        ESP_LOGE(TAG, "brak pamieci na bufory BLE");
        return false;
    }
    s_reasm.init(s_reasmBuf, km::kMaxMsg);
    s_stop = false;
    // Stos wewnetrzny: commit OTA pisze flash (Update.write) z tego zadania.
    // 12 KB, nie 6 KB: bleRpcImmediate -> dispatch (handlery inline'owane,
    // ramka ~2,6 KB) + sendJson zjadaly ~5,1 KB; przepelnienie nadpisywalo
    // s_txq (alokowana tuz pod stosem) i xQueueSend wisial na spinlocku ->
    // INT_WDT przy kazdym polaczeniu z aplikacja (90DA725129E8, 2026-12-22).
    if (xTaskCreatePinnedToCore(linkTask, "bleLink", 12288, nullptr, 3, &s_task, 0) != pdPASS) {
        s_task = nullptr;
        return false;
    }
    return true;
}

void bleLinkStop() {
    if (!s_task) return;
    s_stop = true;
    for (int i = 0; i < 100 && s_task; i++) delay(5);
    lock();
    dropAllSlots("E_NET");
    failAllPending();
    unlock();
    TxItem t;
    while (s_txq && xQueueReceive(s_txq, &t, 0) == pdTRUE) free(t.data);
    if (s_rxq) xQueueReset(s_rxq);
}

void bleLinkLock() { lock(); }
void bleLinkUnlock() { unlock(); }

void bleLinkOnRx(bool data, const uint8_t* buf, size_t len) {
    if (!s_rxq || len > kFrameMax) return;
    static RxItem it;   // tylko watek hosta NimBLE
    it.data = data ? 1 : 0;
    it.len = (uint16_t)len;
    memcpy(it.buf, buf, len);
    if (xQueueSend(s_rxq, &it, 0) != pdTRUE) ESP_LOGE(TAG, "kolejka RX pelna — ramka porzucona");
}

void bleLinkOnConnect() {
    s_reasm.reset();
    s_readyPending = false;
    s_fast = false;
    s_lastActive = millis();
}

void bleLinkOnReady() {
    s_readyAtMs = millis();
    s_readyPending = true;
}

void bleLinkOnDisconnect() {
    if (!s_mtx) return;
    if (bleTunnelCount() > 0) bleDiag("rozlaczenie w trakcie wysylki");
    lock();
    dropAllSlots("E_NET");   // rozlaczenie = niejawny RST wszystkich strumieni
    failAllPending();
    unlock();
    s_reasm.reset();
    s_readyPending = false;
    bleRpcOnDisconnect();
    bleOtaOnDisconnect();
}

void bleLinkOnTxDone() {}

bool bleLinkSendCtrl(uint8_t type, uint16_t seq, const char* json, size_t len) {
    if (!s_txq || !g_bleSess.connected) return false;
    TxItem t;
    t.kind = TX_CTRL;
    t.type = type;
    t.seq = seq;
    t.len = (uint32_t)len;
    t.data = (uint8_t*)heap_caps_malloc(len ? len : 1, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (!t.data) return false;
    memcpy(t.data, json, len);
    if (xQueueSend(s_txq, &t, pdMS_TO_TICKS(1000)) != pdTRUE) {
        free(t.data);
        return false;
    }
    return true;
}

uint16_t bleLinkNextSeq() {
    lock();
    const uint16_t s = s_seq.next();
    unlock();
    return s;
}

bool bleLinkRequest(const char* json, size_t len, char* resp, size_t respCap, uint32_t timeoutMs) {
    if (!g_bleSess.helloDone || !resp || respCap < 2) return false;
    Pending* p = nullptr;
    lock();
    for (Pending& q : s_pend) {
        if (!q.used) { p = &q; break; }
    }
    if (p) {
        if (!p->sem) p->sem = xSemaphoreCreateBinary();
        xSemaphoreTake(p->sem, 0);
        p->used = true;
        p->seq = s_seq.next();
        p->resp = resp;
        p->cap = respCap;
        p->ok = false;
    }
    unlock();
    if (!p || !p->sem) return false;
    resp[0] = '\0';
    bool ok = bleLinkSendCtrl(km::T_REQ, p->seq, json, len);
    if (ok) ok = xSemaphoreTake(p->sem, pdMS_TO_TICKS(timeoutMs)) == pdTRUE && p->ok;
    lock();
    p->used = false;
    unlock();
    return ok;
}

uint16_t bleLinkAllocChan() {
    lock();
    uint16_t c = 0;
    if (freeSlot()) {
        for (int tries = 0; tries < 0xFFFE; tries++) {
            const uint16_t cand = s_nextChan;
            s_nextChan = (s_nextChan >= 0xFFFE) ? 1 : (uint16_t)(s_nextChan + 1);   // bez ponownego uzycia otwartego chan
            if (!findSlot(cand)) { c = cand; break; }
        }
    }
    unlock();
    return c;
}

bool bleLinkStartBlob(uint16_t chan, uint8_t* data, size_t size) {
    lock();
    Slot* s = freeSlot();
    if (!s || !chan) {
        unlock();
        free(data);
        return false;
    }
    s->kind = SK_BLOB;
    s->chan = chan;
    unlock();
    // Aktywacja przez kolejke TX — po wczesniej zakolejkowanym RESP (6.5).
    TxItem t;
    t.kind = TX_BLOB;
    t.type = 0;
    t.seq = chan;
    t.len = (uint32_t)size;
    t.data = data;
    if (xQueueSend(s_txq, &t, pdMS_TO_TICKS(1000)) != pdTRUE) {
        lock();
        Slot* x = findSlot(chan);
        if (x) releaseSlot(*x);
        unlock();
        free(data);
        return false;
    }
    return true;
}

bool bleLinkOpenRx(uint16_t chan, uint16_t gen, uint32_t startOff, km::StreamSink* sink, void (*onReset)(const char*)) {
    lock();
    Slot* s = findSlot(chan);
    if (!s) s = freeSlot();
    if (!s) { unlock(); return false; }
    if (!s->blk) s->blk = (uint8_t*)heap_caps_malloc(km::kBlock, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (!s->blk) { s->kind = SK_NONE; unlock(); return false; }
    s->kind = SK_OTA;
    s->chan = chan;
    s->sink = sink;
    s->onReset = onReset;
    s->rx.init(s->blk, km::kBlock);
    s->rx.open(chan, gen, startOff);
    s->rxOn = true;
    unlock();
    return true;
}

void bleLinkCloseStream(uint16_t chan, const char* rstErr) {
    if (!s_mtx) return;
    lock();
    Slot* s = findSlot(chan);
    if (s) {
        s->closeReq = true;
        snprintf(s->rstErr, sizeof(s->rstErr), "%s", rstErr ? rstErr : "");
        s->onReset = nullptr;   // zamyka wlasciciel — bez wywolania zwrotnego
    }
    unlock();
}

bool bleLinkStreamsActive() {
    if (!s_mtx) return false;
    lock();
    const bool a = anySlot();
    unlock();
    return a;
}

void bleLinkKeepalive(bool on) {
    lock();
    s_keepaliveRefs += on ? 1 : -1;
    if (s_keepaliveRefs < 0) s_keepaliveRefs = 0;
    unlock();
}

bool bleLinkTunnelAttach(uint16_t chan, BleTunPipe* pipe) {
    lock();
    Slot* s = freeSlot();
    if (!s || findSlot(chan)) { unlock(); return false; }
    s->blk = (uint8_t*)heap_caps_malloc(km::kBlock, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (!s->blk) { unlock(); return false; }
    s->kind = SK_TUN;
    s->chan = chan;
    s->pipe = pipe;
    s->psrc.p = pipe;
    s->psink.p = pipe;
    s->sink = &s->psink;
    s->rx.init(s->blk, km::kBlock);
    s->rx.open(chan, 1, 0);
    s->rxOn = true;
    unlock();
    bleLinkWake();
    return true;
}

void bleLinkTunnelRelease(uint16_t chan, BleTunPipe* pipe, bool rst) {
    lock();
    Slot* s = findSlot(chan);
    if (s && s->pipe == pipe) {
        pipe->orphan = true;
        if (rst || pipe->reset || !pipe->txReady) {
            s->closeReq = true;
            snprintf(s->rstErr, sizeof(s->rstErr), "%s", pipe->reset ? "" : "E_CANCELLED");
        } else {
            pipe->txFin = true;   // polzamkniecie: DATA z LAST, potem slot sie zwolni
        }
        s->onReset = nullptr;
        unlock();
        bleLinkWake();
        return;
    }
    unlock();
    bleTunPipeFree(pipe);   // brak slotu (np. po rozlaczeniu) — zwolnij od razu
}

void bleLinkWake() {
    // Zadanie budzi sie co 10 ms samo; nic wiecej nie trzeba (prostota > latencja 10 ms).
}

void bleLinkBye(const char* reason, bool waitSent) {
    if (!g_bleSess.connected) return;
    // Bezposrednio (bez kolejki) — panic nie moze czekac na bleLink (<= 20 ms).
    char j[64];
    const int n = snprintf(j, sizeof(j), "{\"evt\":\"bye\",\"reason\":\"%s\"}", reason);
    if (g_bleSess.subscribed && s_mtx) {
        uint8_t fr[96];
        km::FrameHdr h;
        h.type = km::T_EVT;
        h.flags = km::F_FIRST | km::F_LAST | km::F_CRC;
        lock();
        h.seq = s_seq.next();
        unlock();
        h.len = (uint16_t)n;
        const size_t fl = km::encodeFrame(fr, sizeof(fr), h, (const uint8_t*)j, km::crc32(j, (size_t)n));
        if (fl && fl + 3 <= g_bleSess.mtu) {
            bool sent = bleCoreNotify(false, fr, fl);
            if (!sent && waitSent) {
                bleCoreWaitTx(20);
                sent = bleCoreNotify(false, fr, fl);
            }
        }
    }
    // RST tuneli (telefon zamknie gniazda) — slot sprzata bleLink.
    if (s_mtx) {
        lock();
        for (Slot& s : s_slots) {
            if (s.kind == SK_NONE) continue;
            s.closeReq = true;
            snprintf(s.rstErr, sizeof(s.rstErr), "%s", "E_CANCELLED");
            if (s.pipe) s.pipe->reset = true;
        }
        unlock();
    }
    if (strcmp(reason, "panic") == 0) delay(5);   // panic: lacznie <= ~20 ms
    else if (waitSent) delay(200);                // bye wyjdzie przed rozlaczeniem
    bleCoreDisconnect();
}
