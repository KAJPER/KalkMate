// ble/ble_rpc.cpp — zadanie bleRpc: komendy JSON od telefonu (rozdz. 9),
// polityka Unl./Stany (ble/proto/km_session), limit prob auth.unlock (7.3),
// zdarzenia state/battery/solve. Komendy z dialogiem na OLED czekaja na watek
// UI (bleModalRequest). ping/status.get/ota.status obsluguje od razu bleLink.
#include "ble/ble_priv.h"

#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <sys/time.h>

#include "app/config.h"
#include "app/lang.h"
#include "app/settings.h"
#include "ble/ble.h"
#include "ble/proto/km_crc32.h"
#include "ble/proto/km_frame.h"
#include "ble/proto/km_json.h"
#include "ble/proto/km_session.h"
#include "ble/proto/km_util.h"
#include "data/event_log.h"
#include "data/history.h"
#include "data/notes.h"
#include "data/offline_queue.h"
#include "data/tests.h"
#include "hw/battery.h"
#include "hw/input.h"
#include "net/certs.h"
#include "net/device_account.h"
#include "net/ota_update.h"
#include "net/wifi_persist.h"
#include "solve/solve_common.h"
#include "kalk/core.h"
#include "kalk/fs.h"
#include "kalk/http.h"
#include "kalk/wifi.h"

#include "esp_app_desc.h"
#include "esp_heap_caps.h"
#include "esp_idf_version.h"
#include "esp_log.h"
#include "esp_mac.h"
#include "esp_ota_ops.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/semphr.h"
#include "freertos/task.h"

static const char* TAG = "ble_rpc";

// Klawisze panic: wartosci w km_util musza byc zgodne z enumem KalkKey.
static_assert(KEY_MUL == 19 && KEY_MC == 20 && KEY_MR == 21 && KEY_MMINUS == 22 && KEY_MPLUS == 23 &&
              KEY_DIV == 24 && KEY_SQRT == 25 && KEY_PERCENT == 26 && KEY_MU == 27,
              "km::kPanicKeys niezgodne z KalkKey (hw/input.h)");

namespace {

constexpr int kQueueLen = 4;            // 6.4: maks. 4 zadania w toku
constexpr size_t kRespCap = km::kMaxMsg + 1;
constexpr size_t kNodes = 1024;         // tests.json do 160 KB
constexpr size_t kNotesMaxBytes = 61440;
constexpr size_t kTestsMaxBytes = 160 * 1024;
constexpr int kNotesMax = 50;
constexpr long kNoteTitleMax = 60;      // jednostki UTF-16 (12.2)
constexpr long kNoteContentMax = 4000;

struct RpcItem {
    uint16_t seq;
    uint32_t len;
    uint8_t* data;
};

QueueHandle_t s_q = nullptr;
TaskHandle_t s_task = nullptr;
volatile bool s_stop = false;
char* s_resp = nullptr;          // odpowiedz (PSRAM)
km::JNode* s_nodes = nullptr;    // wezly JSON zadania (PSRAM)
km::JNode* s_fnodes = nullptr;   // wezly JSON plikow notatek/sprawdzianow (PSRAM)
SemaphoreHandle_t s_authMtx = nullptr;
km::AuthGuard s_auth;

// Bateria: odczyt w watku UI (I2C), tu tylko cache (status.get, evt battery).
volatile uint16_t s_batMv = 0;
volatile int s_batPct = -1;
volatile bool s_batChg = false, s_batUsb = false;
const char* volatile s_batSrc = "none";
volatile bool s_batValid = false;
int s_batSentPct = -100;
bool s_batSentChg = false, s_batSentUsb = false;

// Ostatnio znany stan konta (status.get / account.refresh).
struct AccountCache {
    bool have = false;
    bool paired = false;
    char email[64] = "";
    char licenseStatus[12] = "";
    int daysLeft = -1;
    char aiModel[48] = "";
    uint32_t atUpS = 0;
} s_acc;
int s_claimed = -1;   // notatki: -1 nieznane, 0/1

uint32_t upS() { return millis() / 1000; }

uint32_t unixNow() {
    const time_t t = time(nullptr);
    return t > 1600000000 ? (uint32_t)t : 0;
}

// ---------------------------------------------------------------------
// Kontekst odpowiedzi
// ---------------------------------------------------------------------
struct Ctx {
    km::JsonWriter* w;
    const char* err = nullptr;
    const char* msg = nullptr;
    const char* sKey = nullptr;
    char sVal[48] = "";
    const char* iKey[2] = {nullptr, nullptr};
    int64_t iVal[2] = {0, 0};
    bool noResp = false;     // odpowiedz juz wyslana (bye, blob)

    void fail(const char* e) { if (!err) err = e; }
    void failS(const char* e, const char* k, const char* v) {
        fail(e);
        sKey = k;
        snprintf(sVal, sizeof(sVal), "%s", v ? v : "");
    }
    void failI(const char* e, const char* k, int64_t v, const char* k2 = nullptr, int64_t v2 = 0) {
        fail(e);
        iKey[0] = k;
        iVal[0] = v;
        iKey[1] = k2;
        iVal[1] = v2;
    }
    void badField(const char* f) { failS("E_BAD_REQ", "field", f); }
};

void sendJson(uint8_t type, uint16_t seq, const km::JsonWriter& w) {
    if (!w.ok()) {
        ESP_LOGE(TAG, "odpowiedz za duza");
        static const char e[] = "{\"ok\":false,\"err\":\"E_TOO_BIG\",\"max\":32768}";
        bleLinkSendCtrl(type, seq, e, sizeof(e) - 1);
        return;
    }
    bleLinkSendCtrl(type, seq, w.c_str(), w.len());
}

void sendErr(uint16_t seq, const Ctx& c) {
    char buf[256];
    km::JsonWriter w(buf, sizeof(buf));
    w.beginObj().kvBool("ok", false).kv("err", c.err);
    if (c.msg) w.kv("msg", c.msg);
    if (c.sKey) w.kv(c.sKey, c.sVal);
    for (int i = 0; i < 2; i++)
        if (c.iKey[i]) w.kvInt(c.iKey[i], c.iVal[i]);
    w.endObj();
    sendJson(km::T_RESP, seq, w);
}

const char* stateStr() { return km::stateName(bleState()); }

// ---------------------------------------------------------------------
// Pomocnicze: siec (Wi-Fi albo tunel), naglowki urzadzenia
// ---------------------------------------------------------------------
String deviceId() {
    uint8_t mac[6];
    esp_read_mac(mac, ESP_MAC_WIFI_STA);
    char did[16];
    snprintf(did, sizeof(did), "%02X%02X%02X%02X%02X%02X", mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]);
    return String(did);
}

// Przypina bleRpc do tunelu, gdy Wi-Fi nie jest polaczone (3, 10.1).
struct NetScope {
    bool relay = false;
    bool ok = false;
    NetScope() {
        if (WiFi.status() == WL_CONNECTED) { ok = true; return; }
        relay = bleRelayBegin();
        ok = relay;
    }
    ~NetScope() { if (relay) bleRelayEnd(); }
};

// Zadanie HTTPS do api/device/* z naglowkami urzadzenia. Zwraca kod HTTP
// (<= 0 = blad transportu, -1000 = brak sieci).
int deviceHttp(const char* method, const char* path, const char* body, String& out, const char* hName = nullptr,
               const char* hVal = nullptr) {
    NetScope net;
    if (!net.ok) return -1000;
    WiFiClientSecure client;
    client.setCACert(KALKMATE_CA_CERT);
    client.setTimeout(30);
    HTTPClient http;
    http.setConnectTimeout(12000);
    http.begin(client, String(KALK_SERVER_URL) + path);
    http.addHeader("Content-Type", "application/json");
    http.addHeader("x-api-key", KALK_API_KEY);
    http.addHeader("x-device-id", deviceId());
    http.addHeader("x-fw-version", FW_VERSION);
    {
        char lic[40];
        wifiLoadLicense(lic, sizeof(lic));
        if (lic[0]) http.addHeader("x-license-key", lic);
        char tok[68] = "";
        wifiLoadDeviceToken(tok, sizeof(tok));
        if (tok[0]) http.addHeader("x-device-token", tok);
        memset(tok, 0, sizeof(tok));
    }
    if (hName && hVal) http.addHeader(hName, hVal);
    http.setTimeout(30000);
    const int code = http.sendRequest(method, (uint8_t*)body, body ? strlen(body) : 0);
    if (code > 0) out = http.getString();
    http.end();
    if (code == 200) otaConfirmServerOk();   // tez przez tunel (3.2 p.5)
    return code;
}

void serverError(Ctx& c, int code, const String& body) {
    if (code == -1000) { c.failS("E_NET", "detail", "offline"); return; }
    if (code <= 0) { c.failS("E_NET", "detail", "timeout"); return; }
    if (code == 409) { c.fail("E_NOT_CLAIMED"); return; }
    c.failI("E_SERVER", "http", code);
    // komunikat serwera (ASCII < 64 znaki — 17.3)
    km::JsonDoc d;
    km::JNode n[16];
    d.init(n, 16);
    char tmp[256];
    snprintf(tmp, sizeof(tmp), "%s", body.c_str());
    const char* e;
    if (d.parse(tmp, strlen(tmp)) == km::JsonDoc::Err::Ok && d.getStr("error", e)) c.failS("E_SERVER", "msg", e);
}

// ---------------------------------------------------------------------
// Pliki JSON (notatki, sprawdziany) — tablica [{"t","c","i"?}]
// ---------------------------------------------------------------------
struct JsonFile {
    char* buf = nullptr;
    size_t len = 0;
    km::JsonDoc doc;
    ~JsonFile() { if (buf) heap_caps_free(buf); }
};

bool fsReady() { return SPIFFS.begin(false); }

// Wczytuje plik (brak pliku = pusta tablica). false = blad SPIFFS/formatu.
bool loadEntries(const char* path, size_t maxBytes, JsonFile& jf) {
    if (!fsReady()) return false;
    size_t sz = 0;
    File f;
    if (SPIFFS.exists(path)) {
        f = SPIFFS.open(path, "r");
        if (!f) return false;
        sz = f.size();
        if (sz > maxBytes + 4096) { f.close(); return false; }
    }
    jf.buf = (char*)heap_caps_malloc(sz + 3, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (!jf.buf) { if (f) f.close(); return false; }
    if (sz) {
        const size_t r = f.read((uint8_t*)jf.buf, sz);
        f.close();
        if (r != sz) return false;
    } else {
        memcpy(jf.buf, "[]", 2);
        sz = 2;
    }
    jf.buf[sz] = '\0';
    jf.len = sz;
    jf.doc.init(s_fnodes, kNodes);
    if (jf.doc.parse(jf.buf, jf.len, 4) != km::JsonDoc::Err::Ok) return false;
    return jf.doc.root() && jf.doc.root()->type == km::JType::Arr;
}

const km::JNode* entryAt(const JsonFile& jf, int idx) {
    int i = 0;
    for (const km::JNode* n = jf.doc.first(jf.doc.root()); n; n = jf.doc.next(n), i++)
        if (i == idx) return n->type == km::JType::Obj ? n : nullptr;
    return nullptr;
}

const char* entryStr(const JsonFile& jf, const km::JNode* e, const char* key, size_t* len = nullptr) {
    const char* s = "";
    size_t l = 0;
    if (!jf.doc.getStr(key, s, &l, e)) { s = ""; l = 0; }
    if (len) *len = l;
    return s;
}

// ---------------------------------------------------------------------
// Blob (9.7): RESP {blob:{chan,size,crc32,ctype}} + strumien DATA
// ---------------------------------------------------------------------
void respondBlob(uint16_t seq, Ctx& c, uint8_t* data, size_t size, const char* ctype) {
    const uint16_t chan = bleLinkAllocChan();
    if (!chan) {   // 5. otwarty strumien (errata p.4)
        free(data);
        c.failI("E_LIMIT", "max", 4);
        return;
    }
    const uint32_t crc = km::crc32(data, size);
    char buf[160];
    km::JsonWriter w(buf, sizeof(buf));
    w.beginObj().kvBool("ok", true).key("blob").beginObj().kvInt("chan", chan).kvInt("size", (int64_t)size)
        .kvInt("crc32", crc).kv("ctype", ctype).endObj().endObj();
    sendJson(km::T_RESP, seq, w);
    bleLinkStartBlob(chan, data, size);   // ruszy po RESP (ta sama kolejka TX)
    c.noResp = true;
}

uint8_t* psAlloc(size_t n) { return (uint8_t*)heap_caps_malloc(n ? n : 1, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT); }

// ---------------------------------------------------------------------
// Handlery (rozdz. 9). w: obiekt odpowiedzi po {"ok":true
// ---------------------------------------------------------------------
void writeBattery(km::JsonWriter& w) {
    w.beginObj().kvInt("mv", s_batMv).kvInt("pct", s_batPct).kvBool("charging", s_batChg).kvBool("usb", s_batUsb)
        .kv("src", s_batSrc).endObj();
}

void writeAccount(km::JsonWriter& w) {
    if (!s_acc.have) { w.null(); return; }
    w.beginObj().kvBool("paired", s_acc.paired);
    if (s_acc.email[0]) w.kv("email", s_acc.email);
    if (s_acc.licenseStatus[0]) w.kv("licenseStatus", s_acc.licenseStatus);
    if (s_acc.daysLeft >= 0) w.kvInt("daysLeft", s_acc.daysLeft);
    if (s_acc.aiModel[0]) w.kv("aiModel", s_acc.aiModel);
    w.kvInt("at", s_acc.atUpS).endObj();
}

void hStatus(Ctx& c) {
    km::JsonWriter& w = *c.w;
    w.kv("fw", FW_VERSION).kv("otaChannel", kalkSettings.otaBeta ? "beta" : "stable").kv("state", stateStr())
        .kvInt("upS", upS());
    w.key("bat");
    writeBattery(w);
    w.key("queue").beginObj().kvInt("count", offlineQueueCount()).kvInt("max", 3).endObj();
    if (!g_bleSess.locked) {
        w.key("wifi").beginObj().kvInt("saved", wifiSavedCount());
        const bool conn = WiFi.status() == WL_CONNECTED;
        w.kvBool("connected", conn);
        if (conn) w.kv("ssid", WiFi.SSID().c_str()).kvInt("rssi", WiFi.RSSI());
        w.endObj();
        w.key("account");
        writeAccount(w);
    }
}

void hPing(Ctx& c) { c.w->kvInt("time", unixNow()).kvInt("upS", upS()); }

void hHello(Ctx& c, const km::JsonDoc& d) {
    int64_t p, pm;
    if (!d.getInt("p", p)) return c.badField("p");
    if (!d.getInt("pm", pm)) return c.badField("pm");
    const int sel = km::negotiateVersion((int)p, (int)pm, km::kProtoP, km::kProtoPm);
    if (sel < 0) return c.failS("E_PROTO", "detail", "version");
    if (g_bleSess.mtu < km::kMinMtu) return c.failS("E_PROTO", "detail", "mtu");
    auto copyStr = [&](const char* key, char* out, size_t cap) {
        const char* s;
        size_t l;
        if (!d.getStr(key, s, &l)) { out[0] = '\0'; return; }
        l = km::utf8Truncate(s, l, 24 < cap - 1 ? 24 : cap - 1);
        memcpy(out, s, l);
        out[l] = '\0';
    };
    copyStr("phone", g_bleSess.phone, sizeof(g_bleSess.phone));
    copyStr("os", g_bleSess.os, sizeof(g_bleSess.os));
    {
        // app -> naglowek x-relay-app: tylko [A-Za-z0-9./_-] (17.1)
        const char* a = "";
        d.getStr("app", a);
        size_t k = 0;
        for (const char* q = a; *q && k < 24; q++) {
            const char ch = *q;
            if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9') || ch == '.' ||
                ch == '/' || ch == '_' || ch == '-')
                g_bleSess.app[k++] = ch;
        }
        g_bleSess.app[k] = '\0';
    }
    int64_t t;
    if (d.getInt("time", t) && t > 1600000000 && unixNow() == 0) {
        // Zegar tylko dla znacznikow event_log (TLS nie sprawdza dat — 9.1).
        struct timeval tv;
        tv.tv_sec = (time_t)t;
        tv.tv_usec = 0;
        settimeofday(&tv, nullptr);
    }
    const km::JNode* net = d.get(d.root(), "net");
    bool online = false;
    const char* kind = "none";
    if (net) {
        d.getBool("online", online, net);
        d.getStr("kind", kind, nullptr, net);
    }
    g_bleSess.netOnline = online;
    snprintf(g_bleSess.netKind, sizeof(g_bleSess.netKind), "%s", kind);
    bleCoreSaveBondName(g_bleSess.phone[0] ? g_bleSess.phone : "telefon", unixNow());
    g_bleSess.locked = true;
    g_bleSess.helloDone = true;

    uint8_t mac[6];
    esp_read_mac(mac, ESP_MAC_WIFI_STA);
    char dev[13], name[16];
    snprintf(dev, sizeof(dev), "%02X%02X%02X%02X%02X%02X", mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]);
    snprintf(name, sizeof(name), "KalkMate-%02X%02X", mac[4], mac[5]);
    km::JsonWriter& w = *c.w;
    w.kvInt("p", sel).kvInt("pm", km::kProtoPm).kv("fw", FW_VERSION).kv("dev", dev).kv("name", name).kv("hw", "s3");
    w.key("caps").beginArr().str("tun").str("ota").str("notes.w").str("hist").str("tests").str("wifi").str("queue")
        .str("diag").endArr();
    w.kvInt("maxMsg", (int64_t)km::kMaxMsg).kvInt("block", km::kBlock).kvInt("rxWindow", km::kRxWindow)
        .kvBool("locked", true).kv("state", stateStr()).kv("bondId", g_bleSess.bondId);
    logEventf("BLE", "hello %s", g_bleSess.app);
    // 10.5: zalegle zadania + telefon online + menu -> propozycja na OLED.
    if (online && offlineQueueCount() > 0) bleRequestQueueOffer();
}

void hAuthUnlock(Ctx& c, const km::JsonDoc& d) {
    const char* code;
    if (!d.getStr("code", code) || !km::validDigitsCode(code)) return c.badField("code");
    xSemaphoreTake(s_authMtx, portMAX_DELAY);
    const uint32_t now = millis();
    if (s_auth.lockedOut(now)) {
        const uint32_t ra = s_auth.retryAfterMs(now);
        xSemaphoreGive(s_authMtx);
        return c.failI("E_AUTH_LOCKOUT", "retryAfterMs", ra);
    }
    const bool ok = km::ctEqual(code, kalkSettings.aiUnlockCode);
    const auto r = s_auth.attempt(ok, now);
    const int left = s_auth.left();
    const uint32_t ra = s_auth.retryAfterMs(now);
    xSemaphoreGive(s_authMtx);
    if (r == km::AuthGuard::Result::Ok) {
        g_bleSess.locked = false;
        c.w->kvBool("locked", false);
        return;
    }
    logEvent("BLE", "auth.unlock: zly kod");   // bez wartosci kodu (Z12)
    if (r == km::AuthGuard::Result::Lockout) return c.failI("E_AUTH_LOCKOUT", "retryAfterMs", ra);
    c.failI("E_AUTH", "left", left);
}

// Sprawdzenie „current" w sec.* — liczy sie do limitu prob (9.4 p.1).
bool checkCurrent(Ctx& c, const km::JsonDoc& d) {
    const char* cur;
    if (!d.getStr("current", cur) || !km::validDigitsCode(cur)) { c.badField("current"); return false; }
    xSemaphoreTake(s_authMtx, portMAX_DELAY);
    const uint32_t now = millis();
    if (s_auth.lockedOut(now)) {
        const uint32_t ra = s_auth.retryAfterMs(now);
        xSemaphoreGive(s_authMtx);
        c.failI("E_AUTH_LOCKOUT", "retryAfterMs", ra);
        return false;
    }
    const auto r = s_auth.attempt(km::ctEqual(cur, kalkSettings.aiUnlockCode), now);
    const int left = s_auth.left();
    const uint32_t ra = s_auth.retryAfterMs(now);
    xSemaphoreGive(s_authMtx);
    if (r == km::AuthGuard::Result::Ok) return true;
    logEvent("BLE", "sec: zly obecny kod");
    if (r == km::AuthGuard::Result::Lockout) c.failI("E_AUTH_LOCKOUT", "retryAfterMs", ra);
    else c.failI("E_AUTH", "left", left);
    return false;
}

void modalResult(Ctx& c, int r) {
    if (r == 1) return;
    if (r == -1) c.fail("E_CANCELLED");
    else if (r == -2) c.fail("E_TIMEOUT");
    else if (r == -3) c.fail("E_STORAGE");
    else c.failS("E_BUSY", "state", stateStr());
}

void hSetAiCode(Ctx& c, const km::JsonDoc& d) {
    const char* nw;
    if (!d.getStr("new", nw) || !km::validDigitsCode(nw)) return c.badField("new");
    if (!checkCurrent(c, d)) return;
    BleModal m;
    m.kind = BleModalKind::SetAiCode;
    snprintf(m.arg, sizeof(m.arg), "%s", nw);
    const int r = bleModalRequest(m, 75000);
    memset(m.arg, 0, sizeof(m.arg));
    modalResult(c, r);
}

void hSetPanicKey(Ctx& c, const km::JsonDoc& d) {
    const char* key;
    if (!d.getStr("key", key)) return c.badField("key");
    const uint8_t k = km::panicKeyFromName(key);
    if (!k) return c.badField("key");
    if (!checkCurrent(c, d)) return;
    BleModal m;
    m.kind = BleModalKind::SetPanicKey;
    m.argKey = k;
    snprintf(m.arg, sizeof(m.arg), "%s", key);
    modalResult(c, bleModalRequest(m, 75000));
}

void writeSettingsValues(km::JsonWriter& w, const KalkMateSettings& s) {
    w.key("values").beginObj().kvInt("brightness", s.brightness).kvInt("language", s.language)
        .kvInt("solveMode", s.solveMode).kvBool("autoSleep", s.autoSleep).kvInt("sleepMinutes", s.sleepMinutes)
        .kvBool("rotate180", s.rotate180).kvInt("camWbMode", s.camWbMode).kvInt("camBrightness", s.camBrightness)
        .kvInt("camModel", s.camModel).kvInt("wifiKeep", s.wifiKeep).kvInt("aiEffort", s.aiEffort)
        .kvInt("otaBeta", s.otaBeta).endObj();
}

void hSettingsGet(Ctx& c) {
    km::JsonWriter& w = *c.w;
    writeSettingsValues(w, kalkSettings);
    w.key("langs").beginArr();
    for (int i = 0; i <= _LANG_MAX; i++)
        w.beginObj().kvInt("i", i).kv("code", KALK_LANG_CODES[i]).kv("name", _LANG_NAMES[i]).endObj();
    w.endArr();
}

void hSettingsSet(Ctx& c, const km::JsonDoc& d) {
    const km::JNode* v = d.get(d.root(), "values");
    if (!v || v->type != km::JType::Obj) return c.badField("values");
    KalkMateSettings s = kalkSettings;
    // Walidacja calosci przed zapisem (wszystko albo nic).
    for (const km::JNode* n = d.first(v); n; n = d.next(n)) {
        const char* k = n->key;
        auto intIn = [&](int lo, int hi, int64_t& out) -> bool {
            if (n->type != km::JType::Int || n->i < lo || n->i > hi) return false;
            out = n->i;
            return true;
        };
        int64_t x = 0;
        if (!strcmp(k, "brightness")) { if (!intIn(0, 15, x)) return c.badField(k); s.brightness = (uint8_t)x; }
        else if (!strcmp(k, "language")) { if (!intIn(0, _LANG_MAX, x)) return c.badField(k); s.language = (uint8_t)x; }
        else if (!strcmp(k, "solveMode")) { if (!intIn(0, 2, x)) return c.badField(k); s.solveMode = (uint8_t)x; }
        else if (!strcmp(k, "autoSleep")) { if (n->type != km::JType::Bool) return c.badField(k); s.autoSleep = n->b; }
        else if (!strcmp(k, "sleepMinutes")) { if (!intIn(0, 10, x)) return c.badField(k); s.sleepMinutes = (uint8_t)x; }
        else if (!strcmp(k, "rotate180")) { if (n->type != km::JType::Bool) return c.badField(k); s.rotate180 = n->b; }
        else if (!strcmp(k, "camWbMode")) { if (!intIn(0, 4, x)) return c.badField(k); s.camWbMode = (uint8_t)x; }
        else if (!strcmp(k, "camBrightness")) { if (!intIn(-2, 2, x)) return c.badField(k); s.camBrightness = (int8_t)x; }
        else if (!strcmp(k, "camModel")) { if (!intIn(0, 2, x)) return c.badField(k); s.camModel = (uint8_t)x; }
        else if (!strcmp(k, "wifiKeep")) { if (!intIn(0, 3, x)) return c.badField(k); s.wifiKeep = (uint8_t)x; }
        else if (!strcmp(k, "aiEffort")) { if (!intIn(0, 4, x)) return c.badField(k); s.aiEffort = (uint8_t)x; }
        else if (!strcmp(k, "otaBeta")) { if (!intIn(0, 1, x)) return c.badField(k); s.otaBeta = (uint8_t)x; }
        // nieznane pola — ignoruj (8.2)
    }
    if (!bleUiApplySettings(s, 3000)) return c.failS("E_BUSY", "state", stateStr());
    writeSettingsValues(*c.w, kalkSettings);
}

void hBleGet(Ctx& c) { c.w->kv("mode", km::bleModeName(bleMode())).kv("netPref", km::netPrefName(bleNetPref())); }

void hBleSet(Ctx& c, const km::JsonDoc& d) {
    int mode = -1, pref = -1;
    const char* s;
    if (d.has("mode")) {
        if (!d.getStr("mode", s) || (mode = km::bleModeFromName(s)) < 0) return c.badField("mode");
    }
    if (d.has("netPref")) {
        if (!d.getStr("netPref", s) || (pref = km::netPrefFromName(s)) < 0) return c.badField("netPref");
    }
    if (pref >= 0) bleSetNetPref((uint8_t)pref);
    c.w->kv("mode", km::bleModeName(mode >= 0 ? (uint8_t)mode : bleMode())).kv("netPref", km::netPrefName(bleNetPref()));
    // Zmiana trybu (np. "off" -> bye + stop stosu) — po odpowiedzi, z watku UI.
    if (mode >= 0 && mode != bleMode()) bleRequestModeChange((uint8_t)mode);
}

void hWifiList(Ctx& c) {
    km::JsonWriter& w = *c.w;
    w.key("nets").beginArr();
    const uint8_t n = wifiSavedCount();
    for (uint8_t i = 0; i < n; i++) {
        char ssid[33], pass[65];
        if (!wifiGetSavedNet(i, ssid, sizeof(ssid), pass, sizeof(pass))) continue;
        memset(pass, 0, sizeof(pass));   // hasla nigdy nie wychodza (7.3)
        w.beginObj().kvInt("idx", i).kv("ssid", ssid).endObj();
    }
    w.endArr().kvInt("max", _WP_MAX_NETS);
}

void hWifiAdd(Ctx& c, const km::JsonDoc& d) {
    const char* ssid;
    const char* pass;
    size_t sl, pl;
    if (!d.getStr("ssid", ssid, &sl) || !km::validSsid(ssid, sl)) return c.badField("ssid");
    if (!d.getStr("pass", pass, &pl) || !km::validWifiPass(pass, pl)) return c.badField("pass");
    bool test = false;
    d.getBool("test", test);
    wifiAddNetwork(ssid, pass);
    c.w->kvInt("idx", 0).kvInt("count", wifiSavedCount());
    if (test) {
        const bool wasOff = WiFi.getMode() == WIFI_OFF;
        WiFi.disconnect(false, false);
        wifiStaOnLimited();
        WiFi.begin(ssid, pass);
        const uint32_t t0 = millis();
        while (WiFi.status() != WL_CONNECTED && millis() - t0 < 25000) delay(100);
        const bool ok = WiFi.status() == WL_CONNECTED;
        c.w->kvBool("connected", ok);
        if (!ok) c.w->kvInt("reason", wifiLastDiscReason());
        if (wasOff) WiFi.mode(WIFI_OFF);
    }
    // Haslo wyzerowane w buforze zadania (parser dekodowal w miejscu).
    memset((void*)pass, 0, pl);
}

void hWifiForget(Ctx& c, const km::JsonDoc& d) {
    int64_t idx;
    if (!d.getInt("idx", idx)) return c.badField("idx");
    if (idx < 0 || idx >= wifiSavedCount()) return c.fail("E_NOT_FOUND");
    wifiForgetNetwork((uint8_t)idx);
    c.w->kvInt("count", wifiSavedCount());
}

const char* authName(uint8_t a) {
    switch (a) {
        case WIFI_AUTH_OPEN: return "open";
        case WIFI_AUTH_WEP: return "wep";
        case WIFI_AUTH_WPA_PSK: return "wpa";
        case WIFI_AUTH_WPA2_PSK: case WIFI_AUTH_WPA_WPA2_PSK: return "wpa2";
        case WIFI_AUTH_WPA3_PSK: case WIFI_AUTH_WPA2_WPA3_PSK: return "wpa3";
        case WIFI_AUTH_WPA2_ENTERPRISE: return "wpa2-ent";
        default: return "other";
    }
}

void hWifiScan(Ctx& c, const km::JsonDoc& d) {
    int64_t mx = 20;
    if (d.has("max") && (!d.getInt("max", mx) || mx < 1 || mx > 20)) return c.badField("max");
    if (bleTunnelCount() > 0) return c.failS("E_BUSY", "state", stateStr());
    const wifi_mode_t before = WiFi.getMode();
    wifiStaOnLimited();
    const int16_t n = WiFi.scanNetworks(false, false, false, 300);
    struct Ap { char ssid[33]; int32_t rssi; uint8_t auth; int32_t ch; };
    Ap* aps = (Ap*)psAlloc(sizeof(Ap) * 64);
    int cnt = 0;
    for (int i = 0; aps && i < n && cnt < 64; i++) {
        String s;
        uint8_t enc;
        int32_t rssi, ch;
        uint8_t* bssid;
        if (!WiFi.getNetworkInfo((uint8_t)i, s, enc, rssi, bssid, ch) || s.length() == 0) continue;
        int dup = -1;
        for (int k = 0; k < cnt; k++)
            if (strcmp(aps[k].ssid, s.c_str()) == 0) { dup = k; break; }
        if (dup >= 0) {   // bez duplikatow SSID — zostaje najsilniejszy
            if (rssi > aps[dup].rssi) { aps[dup].rssi = rssi; aps[dup].auth = enc; aps[dup].ch = ch; }
            continue;
        }
        snprintf(aps[cnt].ssid, sizeof(aps[cnt].ssid), "%s", s.c_str());
        aps[cnt].rssi = rssi;
        aps[cnt].auth = enc;
        aps[cnt].ch = ch;
        cnt++;
    }
    WiFi.scanDelete();
    if (before == WIFI_OFF) WiFi.mode(WIFI_OFF);   // stan sprzed komendy
    // sortowanie malejaco po RSSI
    for (int i = 1; aps && i < cnt; i++)
        for (int k = i; k > 0 && aps[k].rssi > aps[k - 1].rssi; k--) {
            Ap t = aps[k]; aps[k] = aps[k - 1]; aps[k - 1] = t;
        }
    km::JsonWriter& w = *c.w;
    w.key("aps").beginArr();
    const uint8_t saved = wifiSavedCount();
    for (int i = 0; aps && i < cnt && i < mx; i++) {
        bool isSaved = false;
        for (uint8_t k = 0; k < saved && !isSaved; k++) {
            char ss[33], pp[65];
            if (wifiGetSavedNet(k, ss, sizeof(ss), pp, sizeof(pp)) && strcmp(ss, aps[i].ssid) == 0) isSaved = true;
            memset(pp, 0, sizeof(pp));
        }
        w.beginObj().kv("ssid", aps[i].ssid).kvInt("rssi", aps[i].rssi).kv("auth", authName(aps[i].auth))
            .kvInt("ch", aps[i].ch).kvBool("saved", isSaved).endObj();
    }
    w.endArr();
    if (aps) heap_caps_free(aps);
}

void hBondsList(Ctx& c) {
    BleBond b[3];
    const int n = bleCoreBonds(b, 3);
    km::JsonWriter& w = *c.w;
    w.key("bonds").beginArr();
    for (int i = 0; i < n; i++)
        w.beginObj().kv("id", b[i].id).kv("name", b[i].name).kvBool("self", b[i].self).kvInt("lastSeen", b[i].lastSeen).endObj();
    w.endArr().kvInt("max", 3);
}

void hBondsRemove(uint16_t seq, Ctx& c, const km::JsonDoc& d) {
    const char* id;
    if (!d.getStr("id", id) || strlen(id) != 8) return c.badField("id");
    const bool self = strcmp(id, g_bleSess.bondId) == 0;
    if (self) {
        // Najpierw odpowiedz, potem bye {bond_removed} i rozlaczenie (4.3).
        BleBond b[3];
        const int n = bleCoreBonds(b, 3);
        bool found = false;
        for (int i = 0; i < n; i++) found = found || strcmp(b[i].id, id) == 0;
        if (!found) return c.fail("E_NOT_FOUND");
        static const char ok[] = "{\"ok\":true}";
        bleLinkSendCtrl(km::T_RESP, seq, ok, sizeof(ok) - 1);
        delay(150);
        c.noResp = true;
    }
    if (!bleCoreBondRemove(id) && !self) c.fail("E_NOT_FOUND");
}

void hHistList(Ctx& c) {
    km::JsonWriter& w = *c.w;
    w.key("items").beginArr();
    const uint8_t n = historyCount();
    for (uint8_t i = 0; i < n; i++) {
        HistoryEntry e;
        if (!historyGet(i, e)) continue;
        const size_t ql = km::utf8Truncate(e.question.c_str(), e.question.length(), 80);
        w.beginObj().kvInt("idx", i).key("q").strn(e.question.c_str(), ql).kvInt("qLen", e.question.length())
            .kvInt("aLen", e.answer.length()).kvInt("upS", e.timestamp).endObj();
    }
    w.endArr().kvInt("max", 5);
}

void hHistGet(uint16_t seq, Ctx& c, const km::JsonDoc& d) {
    int64_t idx;
    if (!d.getInt("idx", idx)) return c.badField("idx");
    HistoryEntry e;
    if (idx < 0 || idx >= historyCount() || !historyGet((uint8_t)idx, e)) return c.fail("E_NOT_FOUND");
    bool img = false;            // "img": true = aplikacja umie narysowac linie @IMG
    d.getBool("img", img);
    if (!img) _solImgToLabels(e.answer);   // starsza aplikacja: sam podpis zamiast base64
    const size_t cap = 2 * (e.question.length() + e.answer.length()) + 128;   // escapowanie
    uint8_t* buf = psAlloc(cap);
    if (!buf) return c.failS("E_INTERNAL", "detail", "nomem");
    km::JsonWriter w((char*)buf, cap);
    w.beginObj().kv("q", e.question.c_str()).kv("a", e.answer.c_str()).kvInt("upS", e.timestamp).endObj();
    if (!w.ok()) { free(buf); return c.failS("E_INTERNAL", "detail", "size"); }
    respondBlob(seq, c, buf, w.len(), "application/json");
}

void hNotesList(Ctx& c) {
    JsonFile jf;
    if (!loadEntries("/notes.json", kNotesMaxBytes, jf)) return c.fail("E_STORAGE");
    km::JsonWriter& w = *c.w;
    w.key("notes").beginArr();
    int i = 0;
    for (const km::JNode* e = jf.doc.first(jf.doc.root()); e; e = jf.doc.next(e), i++) {
        if (e->type != km::JType::Obj) continue;
        size_t cl;
        const char* t = entryStr(jf, e, "t");
        entryStr(jf, e, "c", &cl);
        const char* id;
        w.beginObj().kvInt("idx", i).key("i");
        if (jf.doc.getStr("i", id, nullptr, e)) w.str(id); else w.null();
        w.kv("t", t).kvInt("cLen", (int64_t)cl).endObj();
    }
    w.endArr().kvInt("bytes", (int64_t)jf.len).kvInt("maxBytes", kNotesMaxBytes).kvInt("max", kNotesMax).key("claimed");
    if (s_claimed < 0) w.null(); else w.boolean(s_claimed == 1);
}

void hNotesGet(Ctx& c, const km::JsonDoc& d) {
    int64_t idx;
    if (!d.getInt("idx", idx)) return c.badField("idx");
    JsonFile jf;
    if (!loadEntries("/notes.json", kNotesMaxBytes, jf)) return c.fail("E_STORAGE");
    const km::JNode* e = entryAt(jf, (int)idx);
    if (!e) return c.fail("E_NOT_FOUND");
    const char* id;
    c.w->kvInt("idx", idx).key("i");
    if (jf.doc.getStr("i", id, nullptr, e)) c.w->str(id); else c.w->null();
    c.w->kv("t", entryStr(jf, e, "t")).kv("c", entryStr(jf, e, "c"));
}

// Zapis listy notatek do /notes.json (zapis atomowy jak notesSync).
bool writeNotesFile(const km::JsonWriter& w) {
    const char* tmp = "/notes.tmp";
    if (SPIFFS.exists(tmp)) SPIFFS.remove(tmp);
    File f = SPIFFS.open(tmp, "w");
    if (!f) return false;
    const bool ok = f.write((const uint8_t*)w.c_str(), w.len()) == w.len();
    f.close();
    if (!ok) { SPIFFS.remove(tmp); return false; }
    if (SPIFFS.exists("/notes.json")) SPIFFS.remove("/notes.json");
    return SPIFFS.rename(tmp, "/notes.json");
}

// Edycja lokalna (urzadzenie bez konta, 12.2 p.2): put (idx<0 = nowa) / delete.
void notesLocalEdit(Ctx& c, bool del, int idx, const char* t, const char* body) {
    JsonFile jf;
    if (!loadEntries("/notes.json", kNotesMaxBytes, jf)) return c.fail("E_STORAGE");
    int count = 0;
    for (const km::JNode* e = jf.doc.first(jf.doc.root()); e; e = jf.doc.next(e)) count++;
    if (idx >= count) return c.fail("E_NOT_FOUND");
    if (!del && idx < 0 && count >= kNotesMax) return c.failI("E_LIMIT", "max", kNotesMax);
    char* out = (char*)psAlloc(kNotesMaxBytes + 1024);
    if (!out) return c.fail("E_STORAGE");
    km::JsonWriter w(out, kNotesMaxBytes + 1024);
    w.beginArr();
    int i = 0;
    for (const km::JNode* e = jf.doc.first(jf.doc.root()); e; e = jf.doc.next(e), i++) {
        if (i == idx && del) continue;
        if (i == idx) { w.beginObj().kv("t", t).kv("c", body).endObj(); continue; }
        const char* id;
        w.beginObj().kv("t", entryStr(jf, e, "t")).kv("c", entryStr(jf, e, "c"));
        if (jf.doc.getStr("i", id, nullptr, e)) w.kv("i", id);
        w.endObj();
    }
    if (!del && idx < 0) w.beginObj().kv("t", t).kv("c", body).endObj();
    w.endArr();
    if (!w.ok() || w.len() > kNotesMaxBytes) { free(out); return c.failI("E_LIMIT", "max", kNotesMaxBytes); }
    const bool ok = writeNotesFile(w);
    free(out);
    if (!ok) return c.fail("E_STORAGE");
    c.w->kv("mode", "local");
}

int notesSyncNow() {
    char lic[40];
    wifiLoadLicense(lic, sizeof(lic));
    NetScope net;
    if (!net.ok) return -1000;
    return notesSync(lic, KALK_API_KEY);
}

void hNotesPut(Ctx& c, const km::JsonDoc& d) {
    const char* t;
    const char* body;
    size_t tl, bl;
    if (!d.getStr("t", t, &tl)) return c.badField("t");
    if (!d.getStr("c", body, &bl)) return c.badField("c");
    const long tu = km::utf16Length(t, tl), cu = km::utf16Length(body, bl);
    if (tu < 0 || tu > kNoteTitleMax) return c.badField("t");
    if (cu < 0 || cu > kNoteContentMax) return c.badField("c");
    const char* id = nullptr;
    const bool hasId = d.getStr("i", id);
    int64_t idx = -1;
    d.getInt("idx", idx);
    // Serwer (Wi-Fi albo tunel): POST nowa / PUT edycja (17.3).
    char* req = (char*)psAlloc(bl * 2 + tl * 2 + 128);
    if (!req) return c.failS("E_INTERNAL", "detail", "nomem");
    km::JsonWriter rw(req, bl * 2 + tl * 2 + 128);
    rw.beginObj();
    if (hasId) rw.kv("id", id);
    rw.kv("title", t).kv("content", body).endObj();
    String out;
    const int code = deviceHttp(hasId ? "PUT" : "POST", "/api/device/notes", req, out);
    free(req);
    if (code == 200) {
        s_claimed = 1;
        notesSyncNow();
        km::JNode n[32];
        km::JsonDoc rd;
        rd.init(n, 32);
        const char* nid = "";
        char* tmp = (char*)psAlloc(out.length() + 1);
        if (tmp) {
            memcpy(tmp, out.c_str(), out.length() + 1);
            if (rd.parse(tmp, out.length()) == km::JsonDoc::Err::Ok) {
                const km::JNode* note = rd.get(rd.root(), "note");
                if (note) rd.getStr("id", nid, nullptr, note);
            }
        }
        c.w->kv("i", nid).kv("mode", "server");
        if (tmp) free(tmp);
        return;
    }
    if (code == 409) {   // urzadzenie bez konta -> edycja lokalna
        s_claimed = 0;
        // Lokalnie nie ma id serwera; edycja istniejacej notatki po "idx"
        // (rozszerzenie — 9.7 nie definiuje idx w notes.put), bez idx = nowa.
        if (hasId) return c.fail("E_NOT_FOUND");
        notesLocalEdit(c, false, (int)idx, t, body);
        if (!c.err) c.w->kv("i", "");
        return;
    }
    if (code == 404) return c.fail("E_NOT_FOUND");
    if (code == 400) return c.failI("E_LIMIT", "max", kNotesMax);
    serverError(c, code, out);
}

void hNotesDelete(Ctx& c, const km::JsonDoc& d) {
    const char* id;
    int64_t idx = -1;
    const bool hasId = d.getStr("i", id);
    if (!hasId && !d.getInt("idx", idx)) return c.badField("i");
    String out;
    if (hasId) {
        const String path = String("/api/device/notes?id=") + id;
        const int code = deviceHttp("DELETE", path.c_str(), nullptr, out);
        if (code == 200) {
            s_claimed = 1;
            notesSyncNow();
            c.w->kv("mode", "server");
            return;
        }
        if (code == 404) return c.fail("E_NOT_FOUND");
        if (code != 409) return serverError(c, code, out);
        s_claimed = 0;
        return c.fail("E_NOT_CLAIMED");
    }
    // Tryb lokalny: najpierw upewnij sie, ze nie ma konta (inaczej sync nadpisze).
    const int code = deviceHttp("GET", "/api/device/notes", nullptr, out);
    if (code == 200 && strstr(out.c_str(), "\"userClaimed\":false") == nullptr) return c.badField("i");
    if (code != 200 && code != 409) return serverError(c, code, out);
    s_claimed = 0;
    notesLocalEdit(c, true, (int)idx, "", "");
}

void hNotesSync(Ctx& c) {
    const int n = notesSyncNow();
    if (n == -1000) return c.failS("E_NET", "detail", "offline");
    if (n < 0) return c.fail("E_SERVER");
    c.w->kvInt("count", n).key("claimed");
    if (s_claimed < 0) c.w->null(); else c.w->boolean(s_claimed == 1);
}

void hTestsList(Ctx& c) {
    JsonFile jf;
    if (!loadEntries("/tests.json", kTestsMaxBytes, jf)) return c.fail("E_STORAGE");
    km::JsonWriter& w = *c.w;
    w.key("tests").beginArr();
    int i = 0;
    for (const km::JNode* e = jf.doc.first(jf.doc.root()); e; e = jf.doc.next(e), i++) {
        if (e->type != km::JType::Obj) continue;
        size_t cl;
        const char* t = entryStr(jf, e, "t");
        entryStr(jf, e, "c", &cl);
        w.beginObj().kvInt("idx", i).kv("t", t).kvInt("cLen", (int64_t)cl).endObj();
    }
    w.endArr();
}

void hTestsGet(uint16_t seq, Ctx& c, const km::JsonDoc& d) {
    int64_t idx;
    if (!d.getInt("idx", idx)) return c.badField("idx");
    JsonFile jf;
    if (!loadEntries("/tests.json", kTestsMaxBytes, jf)) return c.fail("E_STORAGE");
    const km::JNode* e = entryAt(jf, (int)idx);
    if (!e) return c.fail("E_NOT_FOUND");
    size_t tl, cl;
    const char* t = entryStr(jf, e, "t", &tl);
    const char* body = entryStr(jf, e, "c", &cl);
    const size_t cap = 2 * (tl + cl) + 64;
    uint8_t* buf = psAlloc(cap);
    if (!buf) return c.failS("E_INTERNAL", "detail", "nomem");
    km::JsonWriter w((char*)buf, cap);
    w.beginObj().key("t").strn(t, tl).key("c").strn(body, cl).endObj();
    respondBlob(seq, c, buf, w.len(), "application/json");
}

void hTestsSync(Ctx& c) {
    char lic[40];
    wifiLoadLicense(lic, sizeof(lic));
    NetScope net;
    if (!net.ok) return c.failS("E_NET", "detail", "offline");
    const int n = testsSyncFromServer(lic, KALK_API_KEY);
    if (n < 0) return c.fail("E_SERVER");
    c.w->kvInt("count", n);
}

void hQueueList(Ctx& c) {
    const uint8_t n = offlineQueueCount();
    km::JsonWriter& w = *c.w;
    w.kvInt("count", n).kvInt("max", 3).key("items").beginArr();
    for (uint8_t i = 0; i < n; i++) {
        OfflineTask t;
        if (!offlineQueuePeek(i, t)) continue;
        size_t sz = t.text.length();
        if (t.type == 1 && fsReady()) {
            File f = SPIFFS.open(t.path, "r");
            if (f) { sz = f.size(); f.close(); }
        }
        w.beginObj().kvInt("idx", i).kv("type", t.type == 1 ? "photo" : "text").kvInt("attempts", t.attempts)
            .kvInt("size", (int64_t)sz).endObj();
    }
    w.endArr();
}

void hQueueFlush(Ctx& c) {
    if (!blePhoneOnline() && WiFi.status() != WL_CONNECTED) return c.failS("E_NET", "detail", "offline");
    if (offlineQueueCount() == 0) { c.w->kvBool("started", false); return; }
    bleRequestQueueOffer();   // te same reguly UI co po hello (10.5)
    c.w->kvBool("started", true);
}

void hDiagEvlog(uint16_t seq, Ctx& c) {
    uint8_t* buf = psAlloc(_EVLOG_MAX_BYTES + 64);
    if (!buf) return c.failS("E_INTERNAL", "detail", "nomem");
    const size_t n = logEventRead((char*)buf, _EVLOG_MAX_BYTES + 64);
    if (n == 0) { free(buf); return c.fail("E_NOT_FOUND"); }
    respondBlob(seq, c, buf, n, "text/plain");
}

void hFwInfo(Ctx& c) {
    const esp_partition_t* run = esp_ota_get_running_partition();
    c.w->kv("version", FW_VERSION).kv("otaChannel", kalkSettings.otaBeta ? "beta" : "stable")
        .kv("partition", run ? run->label : "?").kvBool("pendingValidation", otaIsPendingValidation());
    char idf[16];
    snprintf(idf, sizeof(idf), "%d.%d.%d", ESP_IDF_VERSION_MAJOR, ESP_IDF_VERSION_MINOR, ESP_IDF_VERSION_PATCH);
    c.w->kv("idf", idf);
}

void hAccountRefresh(Ctx& c) {
    NetScope net;
    if (!net.ok) return c.failS("E_NET", "detail", "offline");
    if (!accountReportCode()) return c.failS("E_SERVER", "msg", "register");
    AccountStatus st;
    if (!accountFetchStatus(st)) return c.failS("E_SERVER", "msg", st.error.c_str());
    s_acc.have = true;
    s_acc.paired = st.paired;
    snprintf(s_acc.email, sizeof(s_acc.email), "%s", st.userEmail.c_str());
    snprintf(s_acc.licenseStatus, sizeof(s_acc.licenseStatus), "%s", st.licenseStatus.c_str());
    s_acc.daysLeft = st.daysLeft;
    snprintf(s_acc.aiModel, sizeof(s_acc.aiModel), "%s", st.aiModel.c_str());
    s_acc.atUpS = upS();
    c.w->key("account");
    writeAccount(*c.w);
}

void hFwTicket(Ctx& c) {
    String out;
    const int code = deviceHttp("POST", "/api/device/firmware/ticket", "", out, "x-fw-channel",
                                kalkSettings.otaBeta ? "beta" : "stable");
    if (code != 200) return serverError(c, code, out);
    char* tmp = (char*)psAlloc(out.length() + 1);
    if (!tmp) return c.failS("E_INTERNAL", "detail", "nomem");
    memcpy(tmp, out.c_str(), out.length() + 1);
    km::JNode n[48];
    km::JsonDoc d;
    d.init(n, 48);
    if (d.parse(tmp, out.length()) != km::JsonDoc::Err::Ok) { free(tmp); return c.failS("E_SERVER", "msg", "json"); }
    const char* s;
    int64_t v;
    bool b = false;
    km::JsonWriter& w = *c.w;
    const char* ver = "";
    d.getStr("version", ver);
    w.kv("version", ver);
    if (d.getStr("channel", s)) w.kv("channel", s);
    d.getBool("downgrade", b);
    w.kvBool("downgrade", b);
    if (d.getStr("notes", s)) w.kv("notes", s);
    if (d.getInt("size", v)) w.kvInt("size", v);
    if (d.getStr("sha256", s)) w.kv("sha256", s);
    if (d.getStr("sig", s)) w.kv("sig", s);
    if (d.getStr("url", s)) w.kv("url", s);
    if (d.getInt("expiresAt", v)) w.kvInt("expiresAt", v);
    const int cmp = km::cmpVersion(ver, FW_VERSION);
    w.kvBool("newer", cmp != 0 && (cmp > 0 || b));
    free(tmp);
}

// ---------------------------------------------------------------------
// Dyspozytor
// ---------------------------------------------------------------------
void dispatch(uint16_t seq, char* json, size_t len, km::JNode* nodes, size_t nodeCap, char* resp, size_t respCap) {
    km::JsonDoc d;
    d.init(nodes, nodeCap);
    Ctx c;
    km::JsonWriter w(resp, respCap);
    c.w = &w;
    w.beginObj().kvBool("ok", true);
    const km::JsonDoc::Err pe = d.parse(json, len, 4);
    const char* cmd = nullptr;
    if (pe != km::JsonDoc::Err::Ok || !d.root() || d.root()->type != km::JType::Obj) {
        c.failS("E_BAD_REQ", "field", pe == km::JsonDoc::Err::Depth ? "depth" : "json");
    } else if (!d.getStr("cmd", cmd)) {
        c.badField("cmd");
    }
    const km::CmdSpec* spec = cmd ? km::findCmd(cmd) : nullptr;
    if (!c.err) {
        switch (km::checkPolicy(spec, g_bleSess.helloDone, g_bleSess.locked, bleState())) {
            case km::PolicyResult::UnknownCmd: c.fail("E_UNKNOWN_CMD"); break;
            case km::PolicyResult::NeedHello: c.failS("E_PROTO", "detail", "hello"); break;
            case km::PolicyResult::Locked: c.fail("E_LOCKED"); break;
            case km::PolicyResult::Busy: c.failS("E_BUSY", "state", stateStr()); break;
            default: break;
        }
        // 13.1: strumienie zablokowane przy duzym transferze Wi-Fi/OTA.
        // 13.1/13.2 + errata p.6: strumienie zablokowane przy solve (Wi-Fi) i pracy kamery.
        if (!c.err && spec->stream && (bleState() == BLE_ST_SOLVE || bleState() == BLE_ST_CAMERA))
            c.failS("E_BUSY", "state", stateStr());
    }
    if (!c.err) {
        using km::CmdId;
        switch (spec->id) {
            case CmdId::Hello: hHello(c, d); break;
            case CmdId::Ping: hPing(c); break;
            case CmdId::AuthUnlock: hAuthUnlock(c, d); break;
            case CmdId::AuthLock: g_bleSess.locked = true; w.kvBool("locked", true); break;
            case CmdId::Bye: {
                static const char ok[] = "{\"ok\":true}";
                bleLinkSendCtrl(km::T_RESP, seq, ok, sizeof(ok) - 1);
                c.noResp = true;
                delay(200);   // odpowiedz, potem rozlaczenie po 200 ms (9.1)
                bleCoreDisconnect();
                break;
            }
            case CmdId::StatusGet: hStatus(c); break;
            case CmdId::AccountRefresh: hAccountRefresh(c); break;
            case CmdId::FwInfo: hFwInfo(c); break;
            case CmdId::SettingsGet: hSettingsGet(c); break;
            case CmdId::SettingsSet: hSettingsSet(c, d); break;
            case CmdId::BleGet: hBleGet(c); break;
            case CmdId::BleSet: hBleSet(c, d); break;
            case CmdId::SecSetAiCode: hSetAiCode(c, d); break;
            case CmdId::SecSetPanicKey: hSetPanicKey(c, d); break;
            case CmdId::WifiList: hWifiList(c); break;
            case CmdId::WifiAdd: hWifiAdd(c, d); break;
            case CmdId::WifiForget: hWifiForget(c, d); break;
            case CmdId::WifiScan: hWifiScan(c, d); break;
            case CmdId::BondsList: hBondsList(c); break;
            case CmdId::BondsRemove: hBondsRemove(seq, c, d); break;
            case CmdId::HistList: hHistList(c); break;
            case CmdId::HistGet: hHistGet(seq, c, d); break;
            case CmdId::NotesList: hNotesList(c); break;
            case CmdId::NotesGet: hNotesGet(c, d); break;
            case CmdId::NotesPut: hNotesPut(c, d); break;
            case CmdId::NotesDelete: hNotesDelete(c, d); break;
            case CmdId::NotesSync: hNotesSync(c); break;
            case CmdId::TestsList: hTestsList(c); break;
            case CmdId::TestsGet: hTestsGet(seq, c, d); break;
            case CmdId::TestsSync: hTestsSync(c); break;
            case CmdId::QueueList: hQueueList(c); break;
            case CmdId::QueueFlush: hQueueFlush(c); break;
            case CmdId::DiagEvlog: hDiagEvlog(seq, c); break;
            case CmdId::FwTicket: hFwTicket(c); break;
            case CmdId::OtaPrepare:
            case CmdId::OtaCommit: {
                BleErrExtra ex;
                const char* e = spec->id == CmdId::OtaPrepare ? bleOtaPrepare(d, w, ex) : bleOtaCommit(w, ex);
                if (e) {
                    c.fail(e);
                    if (ex.sKey) c.failS(e, ex.sKey, ex.sVal);
                    if (ex.iKey[0]) c.failI(e, ex.iKey[0], ex.iVal[0], ex.iKey[1], ex.iVal[1]);
                }
                break;
            }
            case CmdId::OtaStatus: bleOtaStatus(w); break;
            case CmdId::OtaAbort: bleOtaAbort(); break;
            default: c.fail("E_UNKNOWN_CMD"); break;
        }
    }
    if (c.noResp) return;
    if (c.err) { sendErr(seq, c); return; }
    w.endObj();
    sendJson(km::T_RESP, seq, w);
}

void rpcTask(void*) {
    RpcItem it;
    while (!s_stop) {
        if (xQueueReceive(s_q, &it, pdMS_TO_TICKS(100)) != pdTRUE) continue;
        if (s_stop) { free(it.data); break; }
        dispatch(it.seq, (char*)it.data, it.len, s_nodes, kNodes, s_resp, kRespCap);
        // Bufor zadania mogl zawierac haslo Wi-Fi albo kod — wyzeruj (Z12).
        memset(it.data, 0, it.len);
        free(it.data);
    }
    s_task = nullptr;
    vTaskDelete(nullptr);
}

}  // namespace

// =====================================================================
// API
// =====================================================================
bool bleRpcStart() {
    if (s_task) return true;
    if (!s_authMtx) s_authMtx = xSemaphoreCreateMutex();
    if (!s_q) s_q = xQueueCreate(kQueueLen, sizeof(RpcItem));
    if (!s_resp) s_resp = (char*)heap_caps_malloc(kRespCap, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (!s_nodes) s_nodes = (km::JNode*)heap_caps_malloc(sizeof(km::JNode) * kNodes, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (!s_fnodes) s_fnodes = (km::JNode*)heap_caps_malloc(sizeof(km::JNode) * kNodes, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (!s_authMtx || !s_q || !s_resp || !s_nodes || !s_fnodes) return false;
    s_stop = false;
    // 12 KB wewnetrznego stosu: TLS (account/notes/ticket przez tunel), zapisy NVS/flash.
    if (xTaskCreatePinnedToCore(rpcTask, "bleRpc", 12288, nullptr, 2, &s_task, 0) != pdPASS) {
        s_task = nullptr;
        return false;
    }
    return true;
}

void bleRpcStop() {
    if (!s_task) return;
    s_stop = true;
    // Zadanie moze czekac na dialog/HTTP — czekamy do 3 s, potem zostawiamy je
    // (zakonczy sie samo po powrocie z handlera).
    for (int i = 0; i < 300 && s_task; i++) delay(10);
    RpcItem it;
    while (s_q && xQueueReceive(s_q, &it, 0) == pdTRUE) free(it.data);
}

bool bleRpcEnqueue(uint16_t seq, const uint8_t* data, size_t len) {
    if (!s_q) return false;
    RpcItem it;
    it.seq = seq;
    it.len = (uint32_t)len;
    it.data = psAlloc(len + 1);
    if (!it.data) return false;
    memcpy(it.data, data, len);
    it.data[len] = 0;
    if (xQueueSend(s_q, &it, 0) != pdTRUE) {
        free(it.data);
        return false;
    }
    return true;
}

bool bleRpcImmediate(uint16_t seq, const uint8_t* data, size_t len) {
    // Szybka sciezka (6.4) — tylko krotkie komendy; reszta do kolejki.
    if (len > 256) return false;
    char tmp[260];
    memcpy(tmp, data, len);
    tmp[len] = '\0';
    if (!strstr(tmp, "\"ping\"") && !strstr(tmp, "\"status.get\"") && !strstr(tmp, "\"ota.status\"")) return false;
    km::JNode nodes[24];
    km::JsonDoc d;
    d.init(nodes, 24);
    char probe[260];
    memcpy(probe, tmp, len + 1);
    const char* cmd;
    if (d.parse(probe, len) != km::JsonDoc::Err::Ok || !d.getStr("cmd", cmd)) return false;
    const km::CmdSpec* spec = km::findCmd(cmd);
    if (!spec || !spec->immediate) return false;
    static char resp[1536];
    static km::JNode n2[24];
    dispatch(seq, tmp, len, n2, 24, resp, sizeof(resp));
    return true;
}

void bleRpcOnEvent(const uint8_t* data, size_t len) {
    if (len > 256) return;
    char tmp[260];
    memcpy(tmp, data, len);
    tmp[len] = '\0';
    km::JNode n[12];
    km::JsonDoc d;
    d.init(n, 12);
    const char* evt;
    if (d.parse(tmp, len) != km::JsonDoc::Err::Ok || !d.getStr("evt", evt)) return;
    if (strcmp(evt, "net") == 0) {
        bool online = false;
        const char* kind = "none";
        d.getBool("online", online);
        d.getStr("kind", kind);
        g_bleSess.netOnline = online;
        snprintf(g_bleSess.netKind, sizeof(g_bleSess.netKind), "%s", kind);
    }
    // nieznane zdarzenia — ignoruj (7.4)
}

void bleRpcOnDisconnect() {}

void bleRpcAuthReset() {
    if (!s_authMtx) return;
    xSemaphoreTake(s_authMtx, portMAX_DELAY);
    s_auth.reset();
    xSemaphoreGive(s_authMtx);
}

void bleRpcSendState(const char* reason) {
    if (!g_bleSess.helloDone) return;
    char j[96];
    km::JsonWriter w(j, sizeof(j));
    w.beginObj().kv("evt", "state").kv("state", stateStr());
    if (reason) w.kv("reason", reason);
    w.endObj();
    bleLinkSendCtrl(km::T_EVT, bleLinkNextSeq(), w.c_str(), w.len());
}

void bleRpcBatteryCache() {
    static uint32_t last = 0;
    if (s_batValid && millis() - last < 5000) return;
    last = millis();
    if (batteryIsAvailable()) {
        s_batMv = batteryReadMillivolts();
        s_batPct = batteryReadPercent();
        s_batSrc = strcmp(batterySourceName(), "MAX17048") == 0 ? "max17048" : "adc";
    } else {
        s_batMv = 0;
        s_batPct = -1;
        s_batSrc = "none";
    }
    s_batChg = batteryIsCharging();
    s_batUsb = batteryIsUsbPresent();
    s_batValid = true;
}

void bleRpcBatteryTick() {
    if (!s_batValid || !g_bleSess.helloDone) return;
    const int pct = s_batPct;
    if (abs(pct - s_batSentPct) < 5 && s_batChg == s_batSentChg && s_batUsb == s_batSentUsb) return;
    s_batSentPct = pct;
    s_batSentChg = s_batChg;
    s_batSentUsb = s_batUsb;
    char j[160];
    km::JsonWriter w(j, sizeof(j));
    w.beginObj().kv("evt", "battery").kvInt("mv", s_batMv).kvInt("pct", pct).kvBool("charging", s_batChg)
        .kvBool("usb", s_batUsb).kv("src", s_batSrc).endObj();
    bleLinkSendCtrl(km::T_EVT, bleLinkNextSeq(), w.c_str(), w.len());
}

void bleRpcSendError(uint16_t seq, const char* err, const char* extraKey, const char* extraVal) {
    char j[128];
    km::JsonWriter w(j, sizeof(j));
    w.beginObj().kvBool("ok", false).kv("err", err);
    if (extraKey && extraVal) w.kv(extraKey, extraVal);
    w.endObj();
    bleLinkSendCtrl(km::T_RESP, seq, w.c_str(), w.len());
}
