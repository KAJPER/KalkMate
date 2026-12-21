// ble/ble_main.cpp — publiczne API modulu BLE (ble/ble.h): tryb BLE i polityka
// stosu (rozdz. 4.2), panic/sleep, stan UI (7.2), relay dla solve (10),
// akcje i dialogi wykonywane w watku UI (14.4: BLE nigdy nie rysuje samo).
#include "ble/ble.h"

#include <cstdio>
#include <cstring>

#include "app/globals.h"
#include "app/settings.h"
#include "ble/ble_priv.h"
#include "data/kalk_translit.h"
#include "data/offline_queue.h"
#include "hw/battery.h"
#include "kalk/core.h"
#include "kalk/prefs.h"
#include "ui/phone_screen.h"

#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "freertos/task.h"

namespace {

uint8_t s_mode = BLE_MODE_AI;
uint8_t s_netPref = BLE_NET_ASK;
volatile bool s_aiMode = false;
volatile bool s_silenced = false;   // po panic — do nastepnego wejscia w tryb AI
volatile bool s_sleeping = false;
volatile uint16_t s_state = BLE_ST_CALC;
volatile int s_bondsCache = -1;

SemaphoreHandle_t s_mtx = nullptr;

// Dialog modalny (bleRpc czeka, watek UI wykonuje).
BleModal* volatile s_modal = nullptr;
volatile bool s_modalTaken = false;
volatile bool s_modalCancel = false;
SemaphoreHandle_t s_modalDone = nullptr;
// Propozycja wyslania kolejki offline przez telefon (10.5) — bez czekania.
volatile bool s_queueOffer = false;

// Akcje UI z bleUiPump().
volatile bool s_applyPending = false;
KalkMateSettings s_applyVal;
SemaphoreHandle_t s_applyDone = nullptr;
volatile int s_pendingMode = -1;   // ble.set {mode} — stop stosu z watku UI

// Zadania przypiete do tunelu (solPost, bleRpc).
TaskHandle_t s_relay[3] = {nullptr, nullptr, nullptr};

void lock() { if (s_mtx) xSemaphoreTake(s_mtx, portMAX_DELAY); }
void unlock() { if (s_mtx) xSemaphoreGive(s_mtx); }

bool wantStack() {
    if (s_mode == BLE_MODE_OFF) return false;
    return s_mode == BLE_MODE_ALWAYS || s_aiMode;
}

void applyStack() {
    if (wantStack()) {
        if (!bleCoreRunning() && bleCoreStart()) bleCoreAdvFast();
        else bleCoreAdvUpdate();
    } else if (bleCoreRunning()) {
        bleLinkBye(s_mode == BLE_MODE_OFF ? "off" : "calc_mode", true);
        bleCoreStop();
    }
}

void saveU8(const char* key, uint8_t v) {
    Preferences p;
    if (p.begin("kalkble", false)) {
        if (p.getUChar(key, 0xFF) != v) p.putUChar(key, v);
        p.end();
    }
}

}  // namespace

bool bleAdvAllowed() {
    return !s_silenced && !s_sleeping && wantStack();
}

void bleInit() {
    if (!s_mtx) s_mtx = xSemaphoreCreateMutex();
    if (!s_modalDone) s_modalDone = xSemaphoreCreateBinary();
    if (!s_applyDone) s_applyDone = xSemaphoreCreateBinary();
    Preferences p;
    if (p.begin("kalkble", true)) {
        s_mode = p.getUChar("mode", BLE_MODE_AI);
        s_netPref = p.getUChar("netPref", BLE_NET_ASK);
        p.end();
    }
    if (s_mode > BLE_MODE_ALWAYS) s_mode = BLE_MODE_AI;
    if (s_netPref > BLE_NET_PHONE) s_netPref = BLE_NET_ASK;
    bleTunnelInstallHooks();
}

void bleEnterAiMode() {
    s_aiMode = true;
    s_silenced = false;
    s_state = BLE_ST_MENU;
    bleRpcAuthReset();   // kod AI wpisany poprawnie na klawiaturze (7.3)
    applyStack();
    if (bleCoreRunning()) bleCoreAdvFast();   // RECONNECT 30 ms przez 15 s po wejsciu w tryb AI
    if (g_bleSess.helloDone) bleRpcSendState(nullptr);
}

void bleEnterCalcMode() {
    s_aiMode = false;
    s_state = BLE_ST_CALC;
    g_bleSess.locked = true;   // odblokowanie konczy sie przy powrocie do „calc" (7.3)
    if (s_mode == BLE_MODE_ALWAYS) {
        if (g_bleSess.helloDone) bleRpcSendState("calc_mode");
        bleCoreAdvUpdate();
    } else {
        applyStack();
    }
}

void blePanic() {
    s_silenced = true;
    g_bleSess.locked = true;
    if (!bleCoreRunning()) return;
    bleTunnelAbortAll("E_CANCELLED");
    bleOtaPanic();
    if (g_bleSess.connected) bleLinkBye("panic", false);
    bleCoreAdvUpdate();   // advertising OFF (bleAdvAllowed() == false)
}

void bleOnSleep() {
    s_sleeping = true;
    if (!bleCoreRunning()) return;
    if (g_bleSess.connected) bleLinkBye("sleep", true);
    // Light sleep z BLE nie jest wspierany w v1 (13.3) — stos stop, po wybudzeniu start.
    bleCoreStop();
}

void bleOnWake() {
    s_sleeping = false;
    applyStack();
    if (bleCoreRunning()) bleCoreAdvFast();
}

bool bleTransferActive() {
    return bleCoreRunning() && (bleLinkStreamsActive() || bleOtaActive() || bleTunnelCount() > 0);
}

void bleFactoryReset() {
    if (bleCoreRunning() && g_bleSess.connected) bleLinkBye("user", true);
    bleCoreWipe();
    s_bondsCache = 0;
}

void bleSetState(uint16_t st) {
    if (s_state == st) return;
    s_state = st;
    if (g_bleSess.helloDone) bleRpcSendState(nullptr);
}

uint16_t bleState() { return s_state; }

uint8_t bleMode() { return s_mode; }

void bleSetMode(uint8_t m) {
    if (m > BLE_MODE_ALWAYS) return;
    s_mode = m;
    saveU8("mode", m);
    applyStack();
}

uint8_t bleNetPref() { return s_netPref; }

void bleSetNetPref(uint8_t p) {
    if (p > BLE_NET_PHONE) return;
    s_netPref = p;
    saveU8("netPref", p);
}

bool bleStackRunning() { return bleCoreRunning(); }

bool bleConnected() { return bleCoreRunning() && g_bleSess.helloDone; }

bool blePhoneOnline() { return bleConnected() && g_bleSess.netOnline; }

bool bleHasBonds() {
    if (bleCoreRunning()) s_bondsCache = bleCoreBondCount();
    return s_bondsCache > 0;
}

void blePhoneName(char* out, size_t n) {
    if (!n) return;
    String a = _kalkUtf8ToAscii(String(g_bleSess.phone));
    snprintf(out, n, "%s", a.length() ? a.c_str() : "telefon");
}

void bleAdvertiseFast() {
    if (bleCoreRunning()) bleCoreAdvFast();
}

// ---------------------------------------------------------------------
// Relay (10.1): przypiecie zadania do tunelu
// ---------------------------------------------------------------------
bool bleRelayIsBound() {
    const TaskHandle_t me = xTaskGetCurrentTaskHandle();
    for (TaskHandle_t t : s_relay)
        if (t == me) return true;
    return false;
}

bool bleRelayBegin() {
    if (!blePhoneOnline()) return false;
    const TaskHandle_t me = xTaskGetCurrentTaskHandle();
    lock();
    bool ok = false;
    for (TaskHandle_t& t : s_relay) {
        if (t == me) { ok = true; break; }
    }
    if (!ok) {
        for (TaskHandle_t& t : s_relay) {
            if (!t) { t = me; ok = true; break; }
        }
    }
    unlock();
    return ok;
}

void bleRelayEnd() {
    const TaskHandle_t me = xTaskGetCurrentTaskHandle();
    lock();
    for (TaskHandle_t& t : s_relay)
        if (t == me) t = nullptr;
    unlock();
}

void bleSolveEvent(const char* phase, bool viaPhone, const char* rid, int http) {
    if (!g_bleSess.helloDone) return;
    char j[160];
    int n = snprintf(j, sizeof(j), "{\"evt\":\"solve\",\"phase\":\"%s\",\"transport\":\"%s\",\"rid\":\"%s\"",
                     phase, viaPhone ? "ble" : "wifi", rid ? rid : "");
    if (http && n > 0 && n < (int)sizeof(j)) n += snprintf(j + n, sizeof(j) - (size_t)n, ",\"http\":%d", http);
    if (n > 0 && n < (int)sizeof(j) - 1) {
        j[n++] = '}';
        bleLinkSendCtrl(0x03 /*EVT*/, bleLinkNextSeq(), j, (size_t)n);
    }
}

// ---------------------------------------------------------------------
// Watek UI: akcje i dialogi
// ---------------------------------------------------------------------
bool bleUiApplySettings(const KalkMateSettings& s, uint32_t timeoutMs) {
    xSemaphoreTake(s_applyDone, 0);
    s_applyVal = s;
    s_applyPending = true;
    if (xSemaphoreTake(s_applyDone, pdMS_TO_TICKS(timeoutMs)) == pdTRUE) return true;
    s_applyPending = false;   // watek UI zajety (np. dluga operacja) — E_BUSY
    return false;
}

void bleRequestModeChange(uint8_t m) { s_pendingMode = m; }

void bleRequestQueueOffer() { s_queueOffer = true; }

void bleUiPump() {
    if (s_applyPending) {
        // Kod AI i panic key nie przychodza przez settings.* (9.3) — zachowaj.
        KalkMateSettings v = s_applyVal;
        memcpy(v.aiUnlockCode, kalkSettings.aiUnlockCode, sizeof(v.aiUnlockCode));
        v.panicKey = kalkSettings.panicKey;
        const bool rotChanged = v.rotate180 != kalkSettings.rotate180;
        kalkSettings = v;
        kalkSaveSettings();
        u8g2.setContrast(kalkContrastFor(kalkSettings.brightness));
        if (rotChanged) kalkApplyRotation(u8g2);
        s_applyPending = false;
        xSemaphoreGive(s_applyDone);
    }
    if (s_pendingMode >= 0) {
        const int m = s_pendingMode;
        s_pendingMode = -1;
        bleSetMode((uint8_t)m);
    }
    bleRpcBatteryCache();
}

int bleModalRequest(BleModal& m, uint32_t timeoutMs) {
    lock();
    if (s_modal) { unlock(); return -3; }
    xSemaphoreTake(s_modalDone, 0);
    m.result = 0;
    s_modalCancel = false;
    s_modalTaken = false;
    s_modal = &m;
    unlock();
    bleLinkKeepalive(true);
    bool done = xSemaphoreTake(s_modalDone, pdMS_TO_TICKS(timeoutMs)) == pdTRUE;
    if (!done) {
        lock();
        if (!s_modalTaken) {   // UI nawet go nie otworzylo (np. inny ekran)
            s_modal = nullptr;
            unlock();
            bleLinkKeepalive(false);
            return -2;
        }
        s_modalCancel = true;   // UI zamknie dialog w najblizszym obiegu
        unlock();
        xSemaphoreTake(s_modalDone, portMAX_DELAY);
        if (m.result == 0) m.result = -2;
    }
    bleLinkKeepalive(false);
    return m.result;
}

bool bleModalPending() {
    if (s_modal && !s_modalTaken) return true;
    return s_queueOffer && (s_state == BLE_ST_MENU || s_state == BLE_ST_PHONE) && offlineQueueCount() > 0 && blePhoneOnline();
}

void bleModalRun(U8G2& d) {
    lock();
    BleModal* m = (s_modal && !s_modalTaken) ? s_modal : nullptr;
    if (m) s_modalTaken = true;
    unlock();
    if (!m) {
        if (s_queueOffer) {
            s_queueOffer = false;
            if (offlineQueueCount() > 0 && blePhoneOnline()) phoneOfferQueue(d);
        }
        return;
    }
    const uint16_t prev = s_state;
    const BleModalKind kind = m->kind;
    const int r = phoneRunModal(d, *m, &s_modalCancel);
    lock();
    m->result = s_modalCancel && r == 0 ? -2 : r;   // po Give m (stos bleRpc) jest niewazny
    s_modal = nullptr;
    s_modalTaken = false;
    unlock();
    xSemaphoreGive(s_modalDone);
    // OTA: watek UI zostaje na ekranie postepu az do konca/bledu (state "ota").
    if (kind == BleModalKind::OtaConfirm && r == 1) phoneOtaProgress(d);
    if (s_state == BLE_ST_OTA || s_state == BLE_ST_PAIRING) bleSetState(prev);
}
