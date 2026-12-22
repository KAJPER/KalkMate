// ble/ble_core.cpp — NimBLE: start/stop stosu, GATT (1 serwis, 5 charakterystyk),
// GAP (advertising PAIRING/RECONNECT/OFF), SM (LESC passkey na OLED), bondy
// (max 3, nazwy w NVS kalkble), parametry lacza. docs/ble-protocol.md 4–5.
//
// Watki: callbacki GAP/GATT biegna w zadaniu hosta NimBLE (rdzen 0) — tylko
// kopiuja ramki do bleLink i ustawiaja flagi. Zero rysowania, zero SPIFFS.
#include "ble/ble_priv.h"

#include <cstdio>
#include <cstring>

#include "app/config.h"
#include "ble/ble.h"
#include "ble/proto/km_frame.h"
#include "ble/proto/km_util.h"
#include "data/event_log.h"
#include "kalk/core.h"
#include "kalk/prefs.h"

#include "esp_bt.h"
#include "esp_heap_caps.h"
#include "esp_log.h"
#include "esp_mac.h"
#include "esp_random.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "mbedtls/sha256.h"
#include "nvs.h"

extern "C" {
#include "host/ble_hs.h"
#include "host/ble_store.h"
#include "host/util/util.h"
#include "nimble/nimble_port.h"
#include "nimble/nimble_port_freertos.h"
#include "services/gap/ble_svc_gap.h"
#include "services/gatt/ble_svc_gatt.h"
// NimBLE store/config nie ma publicznego naglowka (tak samo przyklady IDF).
void ble_store_config_init(void);
}

static const char* TAG = "ble";

BleSession g_bleSess;

// Filter Accept List (rozdz. 4.2): domyslnie WYLACZONA — rezerwa z tabeli 4.2
// (akceptuj, od razu security_initiate, rozlacz po 5 s bez szyfrowania).
// TODO(hw): rozdz. 21 p.3 — wlaczyc po potwierdzeniu resolving list z RPA telefonow.
#ifndef KALK_BLE_USE_FAL
#define KALK_BLE_USE_FAL 0
#endif

namespace {

// ---- UUID (rozdz. 5): 306eXXXX-9a17-448e-9484-63cf92cc0b29, bajty LE ----
#define KM_UUID(b0, b1) BLE_UUID128_INIT(0x29, 0x0b, 0xcc, 0x92, 0xcf, 0x63, 0x84, 0x94, 0x8e, 0x44, 0x17, 0x9a, b0, b1, 0x6e, 0x30)
const ble_uuid128_t kUuidSvc = KM_UUID(0x00, 0x01);
const ble_uuid128_t kUuidCtrlRx = KM_UUID(0x01, 0x01);
const ble_uuid128_t kUuidCtrlTx = KM_UUID(0x02, 0x01);
const ble_uuid128_t kUuidDataRx = KM_UUID(0x03, 0x01);
const ble_uuid128_t kUuidDataTx = KM_UUID(0x04, 0x01);
const ble_uuid128_t kUuidInfo = KM_UUID(0x05, 0x01);

enum : uintptr_t { CH_CTRL_RX = 1, CH_CTRL_TX, CH_DATA_RX, CH_DATA_TX, CH_INFO };

constexpr uint16_t kConnNone = BLE_HS_CONN_HANDLE_NONE;
constexpr uint32_t kPairWindowMs = 120000;
constexpr uint32_t kNoEncTimeoutMs = 5000;
constexpr uint32_t kSmpTimeoutMs = 30000;

struct ble_gatt_chr_def s_chrs[6];
struct ble_gatt_svc_def s_svcs[2];
uint16_t s_hCtrlTx = 0, s_hDataTx = 0, s_hCtrlRx = 0, s_hDataRx = 0, s_hInfo = 0;

volatile bool s_running = false;
volatile bool s_synced = false;
volatile bool s_subCtrl = false, s_subData = false;
volatile uint32_t s_connAtMs = 0;
// Wlasna procedura zmiany parametrow polaczenia w toku (do BLE_GAP_EVENT_CONN_UPDATE).
volatile bool s_connUpdPending = false;
volatile uint32_t s_connUpdAtMs = 0;
SemaphoreHandle_t s_txSem = nullptr;
char s_name[16] = "KalkMate-0000";

// Advertising
volatile uint32_t s_advFastUntil = 0;   // RECONNECT 30 ms do tej chwili
volatile uint8_t s_advMode = 0;         // 0 off, 1 reconnect, 2 pairing (aktualnie nadawany)
volatile uint16_t s_advItvl = 0;

// Parowanie
struct PairState {
    volatile bool active = false;
    volatile uint32_t startMs = 0;
    volatile int32_t passkey = -1;
    volatile uint32_t passkeyAtMs = 0;
    volatile uint8_t result = 0;
    char peerName[25] = "";
} s_pair;

void sessionReset() {
    g_bleSess.connected = false;
    g_bleSess.secure = false;
    g_bleSess.subscribed = false;
    g_bleSess.helloDone = false;
    g_bleSess.locked = true;
    g_bleSess.netOnline = false;
    g_bleSess.mtu = 23;
    g_bleSess.connHandle = kConnNone;
    strcpy(g_bleSess.netKind, "none");
    g_bleSess.app[0] = g_bleSess.phone[0] = g_bleSess.os[0] = g_bleSess.bondId[0] = '\0';
    s_subCtrl = false;
    s_subData = false;
}

// bondId = pierwsze 4 B SHA-256(typ adresu || 6 B adresu tozsamosci) (9.6).
void bondIdOf(const ble_addr_t& a, char out[9]) {
    uint8_t in[7];
    in[0] = a.type;
    memcpy(in + 1, a.val, 6);
    uint8_t h[32];
    mbedtls_sha256(in, sizeof(in), h, 0);
    km::bondIdFromHash(h, out);
}

esp_power_level_t txPowerLevel() {
    // KALK_BLE_TX_POWER_DBM -> najblizszy poziom kontrolera nie wiekszy niz zadany.
    // Limit +6 dBm: z antena modulu (3,26 dBi) daje <= ~9,3 dBm EIRP, ponizej
    // 10 dBm EIRP z certyfikatu CE modulu dla BLE (docs/ce-red-ble.md).
    static_assert(KALK_BLE_TX_POWER_DBM <= 6, "Moc BLE > +6 dBm — poza certyfikatem CE modulu (docs/ce-red-ble.md)");
    if (KALK_BLE_TX_POWER_DBM >= 6) return ESP_PWR_LVL_P6;
    if (KALK_BLE_TX_POWER_DBM >= 3) return ESP_PWR_LVL_P3;
    if (KALK_BLE_TX_POWER_DBM >= 0) return ESP_PWR_LVL_N0;
    return ESP_PWR_LVL_N3;
}

// ---------------------------------------------------------------------
// GATT
// ---------------------------------------------------------------------
int gattAccess(uint16_t conn, uint16_t, struct ble_gatt_access_ctxt* ctxt, void* arg) {
    const uintptr_t which = (uintptr_t)arg;
    if (ctxt->op == BLE_GATT_ACCESS_OP_WRITE_CHR && (which == CH_CTRL_RX || which == CH_DATA_RX)) {
        uint8_t buf[520];
        const uint16_t pkt = OS_MBUF_PKTLEN(ctxt->om);
        if (pkt > sizeof(buf)) return BLE_ATT_ERR_INVALID_ATTR_VALUE_LEN;
        uint16_t len = 0;
        if (ble_hs_mbuf_to_flat(ctxt->om, buf, sizeof(buf), &len) != 0) return BLE_ATT_ERR_UNLIKELY;
        // Stos sprawdzil ENC+AUTHEN; dodatkowo wymagamy bondu i subskrypcji (5).
        if (conn == g_bleSess.connHandle && g_bleSess.secure) bleLinkOnRx(which == CH_DATA_RX, buf, len);
        return 0;
    }
    if (ctxt->op == BLE_GATT_ACCESS_OP_READ_CHR && which == CH_INFO) {
        char j[64];
        const int n = snprintf(j, sizeof(j), "{\"p\":%d,\"pm\":%d,\"fw\":\"%s\"}", km::kProtoP, km::kProtoPm, FW_VERSION);
        return os_mbuf_append(ctxt->om, j, (uint16_t)n) == 0 ? 0 : BLE_ATT_ERR_INSUFFICIENT_RES;
    }
    return BLE_ATT_ERR_UNLIKELY;
}

void buildGatt() {
    memset(s_chrs, 0, sizeof(s_chrs));
    memset(s_svcs, 0, sizeof(s_svcs));
    const ble_gatt_chr_flags wr = BLE_GATT_CHR_F_WRITE_ENC | BLE_GATT_CHR_F_WRITE_AUTHEN;
    s_chrs[0].uuid = &kUuidCtrlRx.u;
    s_chrs[0].access_cb = gattAccess;
    s_chrs[0].arg = (void*)CH_CTRL_RX;
    s_chrs[0].flags = BLE_GATT_CHR_F_WRITE | BLE_GATT_CHR_F_WRITE_NO_RSP | wr;
    s_chrs[0].val_handle = &s_hCtrlRx;
    // TX: tylko Notify (bez Read). CCCD dziala na kazdym laczu, ale notyfikacje
    // wysylamy wylacznie na laczu secure (5, „Reguly").
    s_chrs[1].uuid = &kUuidCtrlTx.u;
    s_chrs[1].access_cb = gattAccess;
    s_chrs[1].arg = (void*)CH_CTRL_TX;
    s_chrs[1].flags = BLE_GATT_CHR_F_NOTIFY;
    s_chrs[1].val_handle = &s_hCtrlTx;
    s_chrs[2].uuid = &kUuidDataRx.u;
    s_chrs[2].access_cb = gattAccess;
    s_chrs[2].arg = (void*)CH_DATA_RX;
    s_chrs[2].flags = BLE_GATT_CHR_F_WRITE_NO_RSP | wr;
    s_chrs[2].val_handle = &s_hDataRx;
    s_chrs[3].uuid = &kUuidDataTx.u;
    s_chrs[3].access_cb = gattAccess;
    s_chrs[3].arg = (void*)CH_DATA_TX;
    s_chrs[3].flags = BLE_GATT_CHR_F_NOTIFY;
    s_chrs[3].val_handle = &s_hDataTx;
    s_chrs[4].uuid = &kUuidInfo.u;
    s_chrs[4].access_cb = gattAccess;
    s_chrs[4].arg = (void*)CH_INFO;
    s_chrs[4].flags = BLE_GATT_CHR_F_READ | BLE_GATT_CHR_F_READ_ENC | BLE_GATT_CHR_F_READ_AUTHEN;
    s_chrs[4].val_handle = &s_hInfo;
    s_svcs[0].type = BLE_GATT_SVC_TYPE_PRIMARY;
    s_svcs[0].uuid = &kUuidSvc.u;
    s_svcs[0].characteristics = s_chrs;
}

// ---------------------------------------------------------------------
// NVS kalkble: nazwy telefonow (n_<id>), ostatnie polaczenie (t_<id>), IRK
// ---------------------------------------------------------------------
void nameKey(char* k, size_t n, char prefix, const char* id) { snprintf(k, n, "%c_%s", prefix, id); }

void loadBondName(const char* id, char* out, size_t n, uint32_t* lastSeen) {
    out[0] = '\0';
    if (lastSeen) *lastSeen = 0;
    Preferences p;
    if (!p.begin("kalkble", true)) return;
    char k[16];
    nameKey(k, sizeof(k), 'n', id);
    String s = p.getString(k, "");
    snprintf(out, n, "%s", s.c_str());
    if (lastSeen) {
        nameKey(k, sizeof(k), 't', id);
        *lastSeen = p.getUInt(k, 0);
    }
    p.end();
}

void dropBondName(const char* id) {
    Preferences p;
    if (!p.begin("kalkble", false)) return;
    char k[16];
    nameKey(k, sizeof(k), 'n', id);
    if (p.isKey(k)) p.remove(k);
    nameKey(k, sizeof(k), 't', id);
    if (p.isKey(k)) p.remove(k);
    p.end();
}

// IRK urzadzenia: losowy, trwaly (kalkble/irk). Domyslny IRK NimBLE jest wspolny
// dla wszystkich urzadzen — pozwalalby kazdemu rozwiazac nasze RPA (Z8).
int genKey(uint8_t key, struct ble_store_gen_key* gk, uint16_t) {
    if (key != BLE_STORE_GEN_KEY_IRK) return -1;
    uint8_t irk[16];
    Preferences p;
    bool ok = false;
    if (p.begin("kalkble", false)) {
        if (p.getBytes("irk", irk, sizeof(irk)) == sizeof(irk)) ok = true;
        else {
            esp_fill_random(irk, sizeof(irk));
            ok = p.putBytes("irk", irk, sizeof(irk)) == sizeof(irk);
        }
        p.end();
    }
    if (!ok) return -1;
    memcpy(gk->irk, irk, sizeof(irk));
    memset(irk, 0, sizeof(irk));
    return 0;
}

// ---------------------------------------------------------------------
// Advertising (4.2)
// ---------------------------------------------------------------------
int gapEvent(struct ble_gap_event* ev, void* arg);

void advStop() {
    if (ble_gap_adv_active()) ble_gap_adv_stop();
    s_advMode = 0;
}

void advStartMode(uint8_t mode, uint16_t itvl, int32_t durationMs) {
    advStop();
    struct ble_hs_adv_fields f;
    memset(&f, 0, sizeof(f));
    struct ble_hs_adv_fields rsp;
    memset(&rsp, 0, sizeof(rsp));
    if (mode == 2) {
        // PAIRING: Flags 0x06 + pelna lista 128-bit UUID; scan response: nazwa.
        f.flags = BLE_HS_ADV_F_DISC_GEN | BLE_HS_ADV_F_BREDR_UNSUP;
        f.uuids128 = &kUuidSvc;
        f.num_uuids128 = 1;
        f.uuids128_is_complete = 1;
        rsp.name = (const uint8_t*)s_name;
        rsp.name_len = (uint8_t)strlen(s_name);
        rsp.name_is_complete = 1;
    } else {
        // RECONNECT: tylko Flags, bez nazwy i UUID (dyskrecja, Z8).
        f.flags = BLE_HS_ADV_F_BREDR_UNSUP;
    }
    int rc = ble_gap_adv_set_fields(&f);
    if (rc == 0) rc = ble_gap_adv_rsp_set_fields(&rsp);
    if (rc != 0) {
        ESP_LOGE(TAG, "adv fields rc=%d", rc);
        return;
    }
    struct ble_gap_adv_params ap;
    memset(&ap, 0, sizeof(ap));
    ap.conn_mode = BLE_GAP_CONN_MODE_UND;
    ap.disc_mode = (mode == 2) ? BLE_GAP_DISC_MODE_GEN : BLE_GAP_DISC_MODE_NON;
    ap.itvl_min = itvl;
    ap.itvl_max = itvl;
#if KALK_BLE_USE_FAL
    if (mode == 1) {
        ble_addr_t peers[3];
        int n = 0;
        if (ble_store_util_bonded_peers(peers, &n, 3) == 0 && n > 0 && ble_gap_wl_set(peers, (uint8_t)n) == 0)
            ap.filter_policy = BLE_HCI_ADV_FILT_CONN;
    }
#endif
    rc = ble_gap_adv_start(BLE_OWN_ADDR_RPA_PUBLIC_DEFAULT, nullptr, durationMs, &ap, gapEvent, nullptr);
    if (rc != 0) {
        ESP_LOGE(TAG, "adv start rc=%d", rc);
        return;
    }
    s_advMode = mode;
    s_advItvl = itvl;
}

}  // namespace


void bleCoreAdvUpdate() {
    if (!s_running || !s_synced) return;
    if (g_bleSess.connected) { advStop(); return; }   // podczas polaczenia bez advertisingu
    const uint32_t now = millis();
    if (s_pair.active) {
        const uint32_t el = now - s_pair.startMs;
        if (el >= kPairWindowMs) {
            s_pair.active = false;
        } else {
            // 30 ms przez 30 s, potem 100 ms
            const uint16_t itvl = el < 30000 ? 48 : 160;
            const int32_t dur = el < 30000 ? (int32_t)(30000 - el) : (int32_t)(kPairWindowMs - el);
            if (s_advMode != 2 || s_advItvl != itvl || !ble_gap_adv_active()) advStartMode(2, itvl, dur);
            return;
        }
    }
    if (!bleAdvAllowed() || bleCoreBondCount() == 0) { advStop(); return; }
    const bool fast = (int32_t)(s_advFastUntil - now) > 0;
    const uint16_t itvl = fast ? 48 : 1600;   // 30 ms / 1000 ms
    if (s_advMode != 1 || s_advItvl != itvl || !ble_gap_adv_active())
        advStartMode(1, itvl, fast ? (int32_t)(s_advFastUntil - now) : BLE_HS_FOREVER);
}

void bleCoreAdvFast() {
    s_advFastUntil = millis() + 15000;
    bleCoreAdvUpdate();
}

namespace {

void onSync() {
    int rc = ble_hs_util_ensure_addr(0);
    if (rc != 0) ESP_LOGE(TAG, "ensure_addr rc=%d", rc);
    ble_gap_write_sugg_def_data_len(251, 2120);
    {
        const esp_power_level_t lvl = txPowerLevel();
        const esp_err_t e1 = esp_ble_tx_power_set(ESP_BLE_PWR_TYPE_DEFAULT, lvl);
        const esp_err_t e2 = esp_ble_tx_power_set(ESP_BLE_PWR_TYPE_ADV, lvl);
        const esp_err_t e3 = esp_ble_tx_power_set(ESP_BLE_PWR_TYPE_CONN_HDL0, lvl);
        if (e1 != ESP_OK || e2 != ESP_OK || e3 != ESP_OK)
            ESP_LOGE(TAG, "tx_power_set: %d/%d/%d", (int)e1, (int)e2, (int)e3);
        ESP_LOGI(TAG, "TX power: cel %d dBm, odczyt lvl default=%d adv=%d", KALK_BLE_TX_POWER_DBM,
                 (int)esp_ble_tx_power_get(ESP_BLE_PWR_TYPE_DEFAULT), (int)esp_ble_tx_power_get(ESP_BLE_PWR_TYPE_ADV));
    }
    s_synced = true;
    bleCoreAdvUpdate();
}

void onReset(int reason) {
    s_synced = false;
    ESP_LOGE(TAG, "reset hosta NimBLE: %d", reason);
}

void checkSecure(uint16_t conn) {
    struct ble_gap_conn_desc d;
    if (ble_gap_conn_find(conn, &d) != 0) return;
    const bool ok = d.sec_state.encrypted && d.sec_state.authenticated && d.sec_state.bonded && d.sec_state.key_size == 16;
    if (!ok) {
        // Legacy / Just Works / klucz < 128 bit — odrzuc (4.3).
        ESP_LOGE(TAG, "lacze bez MITM/bondu — rozlaczam");
        if (s_pair.active) s_pair.result = 2;
        ble_gap_terminate(conn, BLE_ERR_AUTH_FAIL);
        return;
    }
    bondIdOf(d.peer_id_addr, g_bleSess.bondId);
    g_bleSess.secure = true;
    if (s_pair.active && s_pair.passkey >= 0) {
        // Nowy bond z ekranu parowania. Nazwa telefonu dojdzie z hello.
        s_pair.result = 1;
        s_pair.active = false;
        strcpy(s_pair.peerName, "");
    }
    g_bleSess.subscribed = s_subCtrl && s_subData;
    if (g_bleSess.subscribed) bleLinkOnReady();
}

int gapEvent(struct ble_gap_event* ev, void*) {
    switch (ev->type) {
        case BLE_GAP_EVENT_CONNECT:
            if (ev->connect.status != 0) {
                bleCoreAdvUpdate();
                return 0;
            }
            sessionReset();
            g_bleSess.connected = true;
            g_bleSess.connHandle = ev->connect.conn_handle;
            s_connAtMs = millis();
            s_connUpdPending = false;
            s_advMode = 0;
            ble_gap_set_data_len(ev->connect.conn_handle, 251, 2120);
            ble_gap_set_prefered_le_phy(ev->connect.conn_handle, BLE_GAP_LE_PHY_2M_MASK | BLE_GAP_LE_PHY_1M_MASK,
                                        BLE_GAP_LE_PHY_2M_MASK | BLE_GAP_LE_PHY_1M_MASK, 0);
            // Znany telefon: od razu zadanie szyfrowania (Security Request).
            if (!s_pair.active) ble_gap_security_initiate(ev->connect.conn_handle);
            bleLinkOnConnect();
            return 0;

        case BLE_GAP_EVENT_DISCONNECT:
            Serial.printf("[BLE] rozlaczenie, powod 0x%x\n", (unsigned)ev->disconnect.reason);
            if (s_pair.active && s_pair.passkey >= 0 && s_pair.result == 0) s_pair.result = 2;
            bleLinkOnDisconnect();
            sessionReset();
            bleCoreAdvFast();   // RECONNECT 30 ms przez 15 s po rozlaczeniu
            return 0;

        case BLE_GAP_EVENT_ENC_CHANGE:
            if (ev->enc_change.status != 0) {
                if (s_pair.active && s_pair.passkey >= 0) s_pair.result = 2;
                ble_gap_terminate(ev->enc_change.conn_handle, BLE_ERR_REM_USER_CONN_TERM);
                return 0;
            }
            checkSecure(ev->enc_change.conn_handle);
            return 0;

        case BLE_GAP_EVENT_PASSKEY_ACTION: {
            const uint16_t conn = ev->passkey.conn_handle;
            if (!s_pair.active || ev->passkey.params.action != BLE_SM_IOACT_DISP) {
                // Parowanie tylko z ekranu PAIRING i tylko Passkey Entry (DisplayOnly).
                ble_gap_terminate(conn, BLE_ERR_AUTH_FAIL);
                return 0;
            }
            struct ble_sm_io pk;
            memset(&pk, 0, sizeof(pk));
            pk.action = BLE_SM_IOACT_DISP;
            pk.passkey = esp_random() % 1000000;   // losowy przy kazdym parowaniu (4.3)
            s_pair.passkey = (int32_t)pk.passkey;
            s_pair.passkeyAtMs = millis();
            ble_sm_inject_io(conn, &pk);
            return 0;
        }

        case BLE_GAP_EVENT_REPEAT_PAIRING: {
            if (!s_pair.active) return BLE_GAP_REPEAT_PAIRING_IGNORE;
            // Telefon zgubil klucze — w trybie PAIRING usun stary bond i kontynuuj.
            struct ble_gap_conn_desc d;
            if (ble_gap_conn_find(ev->repeat_pairing.conn_handle, &d) == 0) {
                char id[9];
                bondIdOf(d.peer_id_addr, id);
                ble_store_util_delete_peer(&d.peer_id_addr);
                dropBondName(id);
            }
            return BLE_GAP_REPEAT_PAIRING_RETRY;
        }

        case BLE_GAP_EVENT_SUBSCRIBE:
            if (ev->subscribe.attr_handle == s_hCtrlTx) s_subCtrl = ev->subscribe.cur_notify;
            else if (ev->subscribe.attr_handle == s_hDataTx) s_subData = ev->subscribe.cur_notify;
            {
                // Subskrypcja na laczu bez secure jest ignorowana (bez notyfikacji).
                const bool sub = g_bleSess.secure && s_subCtrl && s_subData;
                const bool was = g_bleSess.subscribed;
                g_bleSess.subscribed = sub;
                if (sub && !was) bleLinkOnReady();
            }
            return 0;

        case BLE_GAP_EVENT_MTU:
            g_bleSess.mtu = ev->mtu.value;
            return 0;

        case BLE_GAP_EVENT_CONN_UPDATE:
            s_connUpdPending = false;
            return 0;

        case BLE_GAP_EVENT_NOTIFY_TX:
            if (s_txSem) xSemaphoreGive(s_txSem);
            bleLinkOnTxDone();
            return 0;

        case BLE_GAP_EVENT_ADV_COMPLETE:
            s_advMode = 0;
            bleCoreAdvUpdate();
            return 0;

        default:
            return 0;
    }
}

void hostTask(void*) {
    nimble_port_run();
    nimble_port_freertos_deinit();
}

}  // namespace

// Okresowo z bleLink (co ~20 ms): limity czasu polaczenia, okno parowania.
void bleCoreTick() {
    if (!s_running) return;
    const uint32_t now = millis();
    if (s_pair.active && now - s_pair.startMs >= kPairWindowMs) {
        s_pair.active = false;
        bleCoreAdvUpdate();
    }
    if (g_bleSess.connected && !g_bleSess.secure) {
        const uint32_t el = now - s_connAtMs;
        bool drop;
        if (s_pair.passkey >= 0 && s_pair.active) drop = now - s_pair.passkeyAtMs > kSmpTimeoutMs;
        else if (s_pair.active) drop = el > kSmpTimeoutMs;
        else drop = el > kNoEncTimeoutMs;   // poza PAIRING: 5 s na szyfrowanie znanym bondem
        if (drop) ble_gap_terminate(g_bleSess.connHandle, BLE_ERR_REM_USER_CONN_TERM);
    }
    // Faza advertisingu (szybki -> wolny) bez czekania na ADV_COMPLETE.
    if (!g_bleSess.connected && s_advMode == 1 && s_advItvl == 48 && (int32_t)(s_advFastUntil - now) <= 0) bleCoreAdvUpdate();
}

bool bleCoreStart() {
    if (s_running) return true;
    if (!s_txSem) s_txSem = xSemaphoreCreateBinary();
    {
        uint8_t mac[6];
        esp_read_mac(mac, ESP_MAC_WIFI_STA);   // Device ID (x-device-id) — ostatnie 4 znaki
        snprintf(s_name, sizeof(s_name), "KalkMate-%02X%02X", mac[4], mac[5]);
    }
    const size_t before = heap_caps_get_free_size(MALLOC_CAP_INTERNAL);
    const size_t beforeLb = heap_caps_get_largest_free_block(MALLOC_CAP_INTERNAL);
    esp_err_t e = nimble_port_init();
    if (e != ESP_OK) {
        ESP_LOGE(TAG, "nimble_port_init: %d", (int)e);
        logEventf("BLE", "nimble_port_init %d", (int)e);
        return false;
    }
    ble_hs_cfg.reset_cb = onReset;
    ble_hs_cfg.sync_cb = onSync;
    ble_hs_cfg.store_status_cb = ble_store_util_status_rr;
    ble_hs_cfg.store_gen_key_cb = genKey;
    ble_hs_cfg.sm_io_cap = BLE_SM_IO_CAP_DISP_ONLY;
    ble_hs_cfg.sm_bonding = 1;
    ble_hs_cfg.sm_mitm = 1;
    ble_hs_cfg.sm_sc = 1;
    ble_hs_cfg.sm_our_key_dist = BLE_SM_PAIR_KEY_DIST_ENC | BLE_SM_PAIR_KEY_DIST_ID;
    ble_hs_cfg.sm_their_key_dist = BLE_SM_PAIR_KEY_DIST_ENC | BLE_SM_PAIR_KEY_DIST_ID;

    ble_svc_gap_init();
    ble_svc_gatt_init();
    buildGatt();
    int rc = ble_gatts_count_cfg(s_svcs);
    if (rc == 0) rc = ble_gatts_add_svcs(s_svcs);
    if (rc != 0) {
        ESP_LOGE(TAG, "GATT rc=%d", rc);
        nimble_port_deinit();
        return false;
    }
    ble_svc_gap_device_name_set(s_name);
    ble_store_config_init();

    sessionReset();
    if (!bleLinkStart() || !bleRpcStart()) {
        bleRpcStop();
        bleLinkStop();
        nimble_port_deinit();
        return false;
    }
    s_running = true;
    nimble_port_freertos_init(hostTask);
    // Pomiar z rozdz. 14.1 (TODO(hw): porownac z budzetem na sprzecie).
    const size_t after = heap_caps_get_free_size(MALLOC_CAP_INTERNAL);
    const size_t afterLb = heap_caps_get_largest_free_block(MALLOC_CAP_INTERNAL);
    Serial.printf("[BLE] start: internal %u -> %u B (largest %u -> %u)\n", (unsigned)before, (unsigned)after,
                  (unsigned)beforeLb, (unsigned)afterLb);
    if (afterLb < 40 * 1024) logEventf("BLE", "largest internal %u B < 40 KB", (unsigned)afterLb);
    return true;
}

void bleCoreStop() {
    if (!s_running) return;
    if (g_bleSess.connected) {
        ble_gap_terminate(g_bleSess.connHandle, BLE_ERR_REM_USER_CONN_TERM);
        for (int i = 0; i < 30 && g_bleSess.connected; i++) delay(10);
    }
    advStop();
    s_pair.active = false;
    s_synced = false;
    nimble_port_stop();
    nimble_port_deinit();
    bleRpcStop();
    bleLinkStop();
    sessionReset();
    s_running = false;
    Serial.printf("[BLE] stop: internal %u B\n", (unsigned)heap_caps_get_free_size(MALLOC_CAP_INTERNAL));
}

bool bleCoreRunning() { return s_running; }

bool bleCoreNotify(bool data, const uint8_t* buf, size_t len) {
    if (!s_running || !g_bleSess.connected || !g_bleSess.secure || !g_bleSess.subscribed) return false;
    if (len + 3 > g_bleSess.mtu) return false;
    struct os_mbuf* om = ble_hs_mbuf_from_flat(buf, (uint16_t)len);
    if (!om) return false;   // brak mbufow — ponow po NOTIFY_TX
    return ble_gatts_notify_custom(g_bleSess.connHandle, data ? s_hDataTx : s_hCtrlTx, om) == 0;
}

void bleCoreWaitTx(uint32_t ms) {
    if (s_txSem) xSemaphoreTake(s_txSem, pdMS_TO_TICKS(ms));
    else delay(ms);
}

void bleCoreDisconnect() {
    if (s_running && g_bleSess.connected) ble_gap_terminate(g_bleSess.connHandle, BLE_ERR_REM_USER_CONN_TERM);
}

bool bleCoreSetFast(bool fast) {
    if (!s_running || !g_bleSess.connected) return false;
    // Kontroler BLE w ROM ESP32-S3 asertuje (lld_con.c 3275 -> INT_WDT), gdy
    // LL_CONNECTION_UPDATE_IND od telefonu trafi na nasza wlasna procedure
    // zmiany parametrow. iOS sam zmienia parametry 1-2 s po polaczeniu, wiec:
    // nic nie wysylamy przez pierwsze 6 s i nigdy dwoch procedur naraz
    // (90DA725129E8 + iPhone, 2026-12-22).
    const uint32_t now = millis();
    if (now - s_connAtMs < 6000) return false;
    if (s_connUpdPending && now - s_connUpdAtMs < 10000) return false;
    struct ble_gap_upd_params p;
    memset(&p, 0, sizeof(p));
    if (fast) {   // transfer: 15–30 ms, latency 0, supervision 5 s
        p.itvl_min = 12;
        p.itvl_max = 24;
        p.latency = 0;
        p.supervision_timeout = 500;
    } else {      // spoczynek: 45–75 ms, latency 4, supervision 6 s
        p.itvl_min = 36;
        p.itvl_max = 60;
        p.latency = 4;
        p.supervision_timeout = 600;
    }
    if (ble_gap_update_params(g_bleSess.connHandle, &p) != 0) return false;
    s_connUpdPending = true;
    s_connUpdAtMs = now;
    return true;
}

bool bleCorePairingStart() {
    if (!s_running) return false;
    if (g_bleSess.connected) {
        // Jedno polaczenie: rozlacz biezacy telefon, zeby nowy mogl sie polaczyc.
        bleLinkBye("user", true);
        for (int i = 0; i < 50 && g_bleSess.connected; i++) delay(10);
    }
    s_pair.passkey = -1;
    s_pair.result = 0;
    s_pair.peerName[0] = '\0';
    s_pair.startMs = millis();
    s_pair.active = true;
    s_advMode = 0;
    bleCoreAdvUpdate();
    return true;
}

void bleCorePairingStop() {
    s_pair.active = false;
    if (g_bleSess.connected && !g_bleSess.secure) bleCoreDisconnect();
    bleCoreAdvUpdate();
}

void bleCorePairingInfo(BlePairInfo& out) {
    out.active = s_pair.active;
    const uint32_t el = millis() - s_pair.startMs;
    out.remainingMs = (s_pair.active && el < kPairWindowMs) ? kPairWindowMs - el : 0;
    out.passkey = s_pair.passkey;
    out.passkeyAtMs = s_pair.passkeyAtMs;
    out.result = s_pair.result;
    snprintf(out.peerName, sizeof(out.peerName), "%s", s_pair.peerName);
}

void bleCorePairingAck() {
    s_pair.result = 0;
    s_pair.passkey = -1;
}

int bleCoreBonds(BleBond* out, int max) {
    if (!s_running) return 0;
    ble_addr_t peers[3];
    int n = 0;
    if (ble_store_util_bonded_peers(peers, &n, 3) != 0) return 0;
    int k = 0;
    for (int i = 0; i < n && k < max; i++) {
        bondIdOf(peers[i], out[k].id);
        loadBondName(out[k].id, out[k].name, sizeof(out[k].name), &out[k].lastSeen);
        out[k].self = g_bleSess.secure && strcmp(out[k].id, g_bleSess.bondId) == 0;
        k++;
    }
    return k;
}

int bleCoreBondCount() {
    if (!s_running) return 0;
    ble_addr_t peers[3];
    int n = 0;
    if (ble_store_util_bonded_peers(peers, &n, 3) != 0) return 0;
    return n;
}

bool bleCoreBondRemove(const char* id) {
    if (!s_running || !id) return false;
    ble_addr_t peers[3];
    int n = 0;
    if (ble_store_util_bonded_peers(peers, &n, 3) != 0) return false;
    for (int i = 0; i < n; i++) {
        char pid[9];
        bondIdOf(peers[i], pid);
        if (strcmp(pid, id) != 0) continue;
        const bool self = g_bleSess.secure && strcmp(pid, g_bleSess.bondId) == 0;
        const int rc = ble_store_util_delete_peer(&peers[i]);
        dropBondName(pid);
        logEventf("BLE", "bond usuniety %s rc=%d", pid, rc);
        if (self) {
            bleLinkBye("bond_removed", true);
        }
        bleCoreAdvUpdate();
        return rc == 0;
    }
    return false;
}

void bleCoreSaveBondName(const char* name, uint32_t unixTime) {
    if (!g_bleSess.bondId[0]) return;
    Preferences p;
    if (p.begin("kalkble", false)) {
        char k[16];
        nameKey(k, sizeof(k), 'n', g_bleSess.bondId);
        char cur[25];
        snprintf(cur, sizeof(cur), "%s", p.getString(k, "").c_str());
        if (strcmp(cur, name) != 0) p.putString(k, name);   // zapis tylko przy zmianie (NVS)
        if (unixTime > 1600000000u) {
            nameKey(k, sizeof(k), 't', g_bleSess.bondId);
            p.putUInt(k, unixTime);
        }
        p.end();
    }
    snprintf(s_pair.peerName, sizeof(s_pair.peerName), "%s", name);
}

void bleCoreWipe() {
    if (s_running) {
        ble_store_clear();
    } else {
        // Stos zatrzymany: bondy NimBLE leza w NVS namespace "nimble_bond".
        nvs_handle_t h;
        if (nvs_open("nimble_bond", NVS_READWRITE, &h) == ESP_OK) {
            nvs_erase_all(h);
            nvs_commit(h);
            nvs_close(h);
        }
    }
    Preferences p;
    if (p.begin("kalkble", false)) {
        p.clear();
        p.end();
    }
}
