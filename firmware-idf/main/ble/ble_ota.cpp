// ble/ble_ota.cpp — aktualizacja firmware przez telefon (ota.*): te same
// kontrole co OTA Wi-Fi (wspolne otaVerify*/otaBatteryGate z net/ota_update),
// zapis przez Update (esp_ota_*), wznawianie po zerwaniu lacza (gen+1).
// docs/ble-protocol.md rozdz. 11.
#include "ble/ble_priv.h"

#include <cstdio>
#include <cstring>

#include "app/config.h"
#include "ble/ble.h"
#include "ble/proto/km_frame.h"
#include "ble/proto/km_json.h"
#include "ble/proto/km_util.h"
#include "data/event_log.h"
#include "kalk/core.h"
#include "kalk/update.h"
#include "kalk/wifi.h"
#include "net/ota_update.h"

#include "esp_system.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"

namespace {

constexpr uint32_t kWaitResumeMs = 5 * 60 * 1000;   // 11.4
constexpr uint32_t kRebootDelayMs = 1500;
constexpr uint16_t kMinBatteryMv = 3700;

struct OtaSess {
    volatile uint8_t state = BLE_OTA_IDLE;
    char version[16] = "";
    char sha[65] = "";
    String sig;
    uint32_t size = 0;
    bool downgrade = false;
    volatile uint32_t written = 0;
    uint16_t chan = 0;
    uint16_t gen = 0;
    OtaVerifier* ver = nullptr;
    uint32_t waitSince = 0;
    char error[24] = "";
} s_ota;

SemaphoreHandle_t s_mtx = nullptr;
volatile uint32_t s_rebootAt = 0;

void lock() {
    if (!s_mtx) s_mtx = xSemaphoreCreateRecursiveMutex();
    xSemaphoreTakeRecursive(s_mtx, portMAX_DELAY);
}
void unlock() { xSemaphoreGiveRecursive(s_mtx); }

// Przerwanie sesji: Update.abort() kasuje pierwszy sektor (obraz nie do bootowania).
void abortLocked(const char* why) {
    if (s_ota.state == BLE_OTA_IDLE || s_ota.state == BLE_OTA_DONE) return;
    Update.abort();
    otaVerifyFree(s_ota.ver);
    s_ota.ver = nullptr;
    s_ota.sig = String();
    snprintf(s_ota.error, sizeof(s_ota.error), "%s", why);
    s_ota.state = BLE_OTA_FAILED;
    logEventf("BLE", "OTA przerwana: %s (%u/%u B)", why, (unsigned)s_ota.written, (unsigned)s_ota.size);
}

class OtaSink : public km::StreamSink {
 public:
    const char* commit(uint32_t off, const uint8_t* data, size_t len, bool) override {
        lock();
        const char* err = nullptr;
        if (s_ota.state != BLE_OTA_RECEIVING || off != s_ota.written || off + len > s_ota.size) {
            err = "E_IMAGE";
        } else {
            if (off == 0) {
                // Pierwszy blok: magic 0xE9, chip ESP32-S3, esp_app_desc.version (11.3).
                const km::ImgCheck r = km::checkImageHeader(data, len, s_ota.version);
                if (r != km::ImgCheck::Ok) {
                    logEventf("BLE", "OTA obraz: %s", km::imgCheckDetail(r));
                    err = "E_IMAGE";
                }
            }
            if (!err && Update.write((uint8_t*)data, len) != len) err = "E_STORAGE";
            if (!err) {
                // ACK dopiero po trwalym zapisie i aktualizacji SHA-256 (6.5).
                otaVerifyUpdate(s_ota.ver, data, len);
                s_ota.written += (uint32_t)len;
            }
        }
        if (err) abortLocked(err);
        unlock();
        return err;
    }
    uint32_t window() override { return km::kRxWindow; }
} s_sink;

void onStreamReset(const char* err) {
    lock();
    if (s_ota.state == BLE_OTA_RECEIVING) abortLocked(err && err[0] ? err : "E_CANCELLED");
    unlock();
}

bool validSig(const char* s, size_t len) {
    uint8_t der[128];
    const long n = km::base64Decode(s, len, der, sizeof(der));
    return n >= 8 && n <= 128;   // ECDSA P-256 DER: 70–72 B
}

}  // namespace

const char* bleOtaPrepare(const km::JsonDoc& d, km::JsonWriter& w, BleErrExtra& ex) {
    const char* version;
    const char* sha;
    const char* sig = "";
    size_t sigLen = 0;
    int64_t size;
    bool downgrade = false;
    int vparts[3];
    if (!d.getStr("version", version) || !km::parseVersion(version, vparts) || strlen(version) >= sizeof(s_ota.version))
        return "E_BAD_REQ";
    if (!d.getInt("size", size)) return "E_BAD_REQ";
    uint8_t shaBin[32];
    if (!d.getStr("sha256", sha) || !km::hexDecode(sha, shaBin, 32)) return "E_BAD_REQ";
    d.getStr("sig", sig, &sigLen);
    d.getBool("downgrade", downgrade);

    // Wznowienie tej samej sesji (11.4): bez ponownego potwierdzenia na OLED.
    lock();
    if (s_ota.state == BLE_OTA_RECEIVING || s_ota.state == BLE_OTA_WAITING) {
        const bool same = strcmp(sha, s_ota.sha) == 0 && (uint32_t)size == s_ota.size && strcmp(version, s_ota.version) == 0;
        if (!same) { unlock(); return "E_BUSY"; }
        s_ota.gen++;
        const uint16_t chan = s_ota.chan, gen = s_ota.gen;
        const uint32_t off = s_ota.written;
        s_ota.state = BLE_OTA_RECEIVING;
        unlock();
        if (!bleLinkOpenRx(chan, gen, off, &s_sink, onStreamReset)) return "E_BUSY";
        bleSetState(BLE_ST_OTA);
        w.kvInt("chan", chan).kvInt("gen", gen).kvInt("offset", off).kvInt("block", km::kBlock).kvInt("window", km::kRxWindow);
        return nullptr;
    }
    unlock();

    if (s_ota.state == BLE_OTA_VERIFYING || s_ota.state == BLE_OTA_DONE) return "E_BUSY";
    uint16_t mv = 0;
    if (!otaBatteryGate(&mv)) {
        ex.iKey[0] = "mv";
        ex.iVal[0] = mv;
        ex.iKey[1] = "minMv";
        ex.iVal[1] = kMinBatteryMv;
        return "E_BATTERY";
    }
    if (size <= (int64_t)km::kImgMinSize || size > (int64_t)km::kImgMaxSize) {
        ex.sKey = "detail";
        snprintf(ex.sVal, sizeof(ex.sVal), "size");
        return "E_IMAGE";
    }
    if (sigLen == 0 || sigLen > 172 || !validSig(sig, sigLen)) return "E_SIG";
    const int pol = km::otaVersionPolicy(FW_VERSION, version, downgrade);
    if (pol == 1 || pol == 2) {
        ex.sKey = "current";
        snprintf(ex.sVal, sizeof(ex.sVal), "%s", FW_VERSION);
        return "E_VERSION";
    }

    // Potwierdzenie na OLED — zawsze (telefon w kieszeni nie wgra firmware sam).
    BleModal m;
    m.kind = BleModalKind::OtaConfirm;
    snprintf(m.arg, sizeof(m.arg), "%s", version);
    snprintf(m.current, sizeof(m.current), "%s", FW_VERSION);
    m.downgrade = (pol == 3);
    const int r = bleModalRequest(m, 75000);
    if (r == -1) return "E_CANCELLED";
    if (r != 1) return "E_TIMEOUT";

    if (!Update.begin((size_t)size)) {
        logEventf("BLE", "OTA Update.begin: %s", Update.errorString());
        return "E_STORAGE";
    }
    OtaVerifier* ver = otaVerifyBegin();
    const uint16_t chan = bleLinkAllocChan();
    if (!ver || !chan) {
        otaVerifyFree(ver);
        Update.abort();
        if (!chan) {
            ex.iKey[0] = "max";
            ex.iVal[0] = 4;
            return "E_LIMIT";
        }
        return "E_INTERNAL";
    }
    lock();
    snprintf(s_ota.version, sizeof(s_ota.version), "%s", version);
    snprintf(s_ota.sha, sizeof(s_ota.sha), "%s", sha);
    for (char* p = s_ota.sha; *p; p++) if (*p >= 'A' && *p <= 'F') *p = (char)(*p - 'A' + 'a');
    s_ota.sig = String(sig);
    s_ota.size = (uint32_t)size;
    s_ota.downgrade = downgrade;
    s_ota.written = 0;
    s_ota.chan = chan;
    s_ota.gen = 1;
    s_ota.ver = ver;
    s_ota.error[0] = '\0';
    s_ota.state = BLE_OTA_RECEIVING;
    unlock();
    if (!bleLinkOpenRx(chan, 1, 0, &s_sink, onStreamReset)) {
        lock();
        abortLocked("E_BUSY");
        unlock();
        return "E_BUSY";
    }
    // Cale radio dla BLE (13.1); auto-usypianie wstrzymane (bleTransferActive).
    WiFi.mode(WIFI_OFF);
    bleSetState(BLE_ST_OTA);
    logEventf("BLE", "OTA start %s -> %s (%u B)", FW_VERSION, version, (unsigned)size);
    w.kvInt("chan", chan).kvInt("gen", 1).kvInt("offset", 0).kvInt("block", km::kBlock).kvInt("window", km::kRxWindow);
    return nullptr;
}

const char* bleOtaCommit(km::JsonWriter& w, BleErrExtra& ex) {
    lock();
    if (s_ota.state != BLE_OTA_RECEIVING) { unlock(); return "E_BUSY"; }
    if (s_ota.written != s_ota.size) {
        abortLocked("E_IMAGE");
        unlock();
        ex.sKey = "detail";
        snprintf(ex.sVal, sizeof(ex.sVal), "size");
        return "E_IMAGE";
    }
    s_ota.state = BLE_OTA_VERIFYING;
    OtaVerifier* ver = s_ota.ver;
    s_ota.ver = nullptr;
    const String sig = s_ota.sig;
    char shaExp[65];
    snprintf(shaExp, sizeof(shaExp), "%s", s_ota.sha);
    unlock();

    uint16_t mv = 0;
    if (!otaBatteryGate(&mv)) {   // bramka ponownie przed commit (11.3)
        otaVerifyFree(ver);
        lock();
        s_ota.state = BLE_OTA_RECEIVING;   // abortLocked wymaga stanu aktywnego
        abortLocked("E_BATTERY");
        unlock();
        ex.iKey[0] = "mv";
        ex.iVal[0] = mv;
        ex.iKey[1] = "minMv";
        ex.iVal[1] = kMinBatteryMv;
        return "E_BATTERY";
    }
    uint8_t hash[32];
    const int vr = otaVerifyFinish(ver, sig, hash);
    char hashHex[65];
    km::hexEncode(hash, 32, hashHex);
    const char* err = nullptr;
    if (strcmp(hashHex, shaExp) != 0) err = "E_HASH";
    else if (vr != OTA_VERIFY_OK) err = "E_SIG";
    else if (!Update.end(true) || !Update.isFinished()) {
        err = "E_IMAGE";
        ex.sKey = "detail";
        snprintf(ex.sVal, sizeof(ex.sVal), "verify");
    }
    lock();
    if (err) {
        s_ota.state = BLE_OTA_RECEIVING;   // abortLocked wymaga stanu aktywnego
        abortLocked(err);
        unlock();
        return err;
    }
    otaMarkPendingValidation();   // PRZED restartem (rollback NVS, docs/COMPAT.md 3)
    s_ota.state = BLE_OTA_DONE;
    s_ota.sig = String();
    unlock();
    logEventf("BLE", "OTA OK %s", s_ota.version);
    w.kvInt("rebootInMs", kRebootDelayMs);
    s_rebootAt = millis() + kRebootDelayMs;   // bye {reboot} + restart w bleOtaTick
    if (!s_rebootAt) s_rebootAt = 1;
    return nullptr;
}

void bleOtaAbort() {
    lock();
    const uint16_t chan = s_ota.chan;
    const bool active = s_ota.state == BLE_OTA_RECEIVING || s_ota.state == BLE_OTA_WAITING;
    if (active) abortLocked("E_CANCELLED");
    s_ota.state = BLE_OTA_IDLE;
    unlock();
    if (active && chan) bleLinkCloseStream(chan, "E_CANCELLED");
}

void bleOtaStatus(km::JsonWriter& w) {
    static const char* const names[] = {"idle", "receiving", "waiting", "verifying", "done", "idle"};
    lock();
    w.kv("state", names[s_ota.state < 6 ? s_ota.state : 0]).kvInt("written", s_ota.written).kvInt("size", s_ota.size)
        .kv("version", s_ota.version);
    unlock();
}

void bleOtaOnDisconnect() {
    lock();
    if (s_ota.state == BLE_OTA_RECEIVING) {
        // 11.4: bez Update.abort() — kontekst Update i SHA-256 zostaje, czekamy 5 min.
        s_ota.state = BLE_OTA_WAITING;
        s_ota.waitSince = millis();
    }
    unlock();
}

void bleOtaTick() {
    if (s_rebootAt && (int32_t)(millis() - s_rebootAt) >= 0) {
        s_rebootAt = 0;
        bleLinkBye("reboot", true);
        delay(100);
        esp_restart();
    }
    if (s_ota.state != BLE_OTA_WAITING) return;
    lock();
    if (s_ota.state == BLE_OTA_WAITING && millis() - s_ota.waitSince > kWaitResumeMs) abortLocked("E_TIMEOUT");
    unlock();
}

bool bleOtaActive() {
    const uint8_t s = s_ota.state;
    return s == BLE_OTA_RECEIVING || s == BLE_OTA_WAITING || s == BLE_OTA_VERIFYING || s == BLE_OTA_DONE;
}

void bleOtaPanic() {
    lock();
    const uint16_t chan = s_ota.chan;
    const bool active = s_ota.state == BLE_OTA_RECEIVING || s_ota.state == BLE_OTA_WAITING;
    if (active) abortLocked("E_CANCELLED");
    unlock();
    if (active && chan) bleLinkCloseStream(chan, "E_CANCELLED");
}

void bleOtaUserCancel() { bleOtaPanic(); }

void bleOtaUiInfo(BleOtaUi& out) {
    lock();
    out.state = s_ota.state;
    out.written = s_ota.written;
    out.size = s_ota.size;
    const uint32_t el = millis() - s_ota.waitSince;
    out.waitLeftMs = (s_ota.state == BLE_OTA_WAITING && el < kWaitResumeMs) ? kWaitResumeMs - el : 0;
    snprintf(out.version, sizeof(out.version), "%s", s_ota.version);
    snprintf(out.error, sizeof(out.error), "%s", s_ota.error);
    unlock();
}

// Po pokazaniu bledu na OLED: z powrotem IDLE.
void bleOtaUiAckFailed() {
    lock();
    if (s_ota.state == BLE_OTA_FAILED) s_ota.state = BLE_OTA_IDLE;
    unlock();
}
