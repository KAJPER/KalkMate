// KalkMate — Wi-Fi STA na ESP-IDF z semantyka Arduino-ESP32 4.0 (patrz kalk/wifi.h).
// Struktura celowo odpowiada plikom rdzenia (WiFiGeneric.cpp, STA.cpp,
// WiFiSTA.cpp, WiFiScan.cpp, NetworkInterface.cpp, NetworkManager.cpp),
// zeby roznice dalo sie sprawdzic linia po linii.
#include "kalk/wifi.h"

#include <cstring>
#include <cstdlib>
#include <cstdio>

#include "freertos/FreeRTOS.h"
#include "freertos/event_groups.h"
#include "freertos/queue.h"
#include "freertos/semphr.h"
#include "esp_task.h"
#include "esp_log.h"
#include "sdkconfig.h"
#include "lwip/netdb.h"
#include "lwip/dns.h"
#include "lwip/sockets.h"

static const char* TAG = "kalk_wifi";

WiFiClass WiFi;

// ---- IPAddress --------------------------------------------------------------------
String IPAddress::toString() const {
  char buf[16];
  snprintf(buf, sizeof(buf), "%u.%u.%u.%u", addr_.bytes[0], addr_.bytes[1], addr_.bytes[2], addr_.bytes[3]);
  return String(buf);
}

bool IPAddress::fromString(const char* s) {
  if (!s) return false;
  uint32_t acc = 0;
  int dots = 0;
  bool digit = false;
  uint8_t out[4] = {0, 0, 0, 0};
  for (const char* p = s; *p; p++) {
    const char c = *p;
    if (c >= '0' && c <= '9') {
      acc = acc * 10 + (uint32_t)(c - '0');
      if (acc > 255) return false;
      digit = true;
    } else if (c == '.') {
      if (dots == 3 || !digit) return false;
      out[dots++] = (uint8_t)acc;
      acc = 0;
      digit = false;
    } else {
      return false;
    }
  }
  if (dots != 3 || !digit) return false;
  out[3] = (uint8_t)acc;
  for (int i = 0; i < 4; i++) addr_.bytes[i] = out[i];
  return true;
}

// ---- stan (odpowiedniki pol statycznych WiFiGeneric/STAClass/WiFiScan) -------------
namespace {

// Bity jak ESP_NETIF_*_BIT / WIFI_SCAN*_BIT w Arduino (wlasna grupa).
constexpr EventBits_t BIT_STA_STARTED = BIT0;
constexpr EventBits_t BIT_STA_CONNECTED = BIT1;
constexpr EventBits_t BIT_STA_HAS_IP = BIT2;
constexpr EventBits_t BIT_STA_HAS_STATIC_IP = BIT3;
constexpr EventBits_t BIT_SCANNING = BIT4;
constexpr EventBits_t BIT_SCAN_DONE = BIT5;

EventGroupHandle_t s_bits = nullptr;
SemaphoreHandle_t s_lock = nullptr;           // rekurencyjny: przejscia mode()/connect vs task zdarzen
QueueHandle_t s_evQueue = nullptr;
TaskHandle_t s_evTask = nullptr;
SemaphoreHandle_t s_cbLock = nullptr;

bool s_lowLevelInit = false;
bool s_wifiStarted = false;
bool s_persistent = true;                     // Arduino: WiFiGenericClass::_persistent = true
wifi_ps_type_t s_sleep = WIFI_PS_MIN_MODEM;   // Arduino (nie-S2): WIFI_PS_MIN_MODEM
char s_hostname[32] = {0};

esp_netif_t* s_staNetif = nullptr;
volatile bool s_staEnabled = false;           // STAClass::_esp_netif != NULL
volatile wl_status_t s_status = WL_STOPPED;   // STAClass::_status
bool s_autoReconnect = true;
bool s_firstConnect = true;                   // static first_connect w _onStaArduinoEvent
wifi_auth_mode_t s_minSecurity = WIFI_AUTH_WPA2_PSK;
wifi_scan_method_t s_scanMethod = WIFI_FAST_SCAN;
wifi_sort_method_t s_sortMethod = WIFI_CONNECT_AP_BY_SIGNAL;

esp_event_handler_instance_t s_wifiEvInst = nullptr;
esp_event_handler_instance_t s_ipEvInst = nullptr;

// skan
bool s_scanAsync = false;
uint32_t s_scanStarted = 0;
uint32_t s_scanTimeout = 60000;
uint16_t s_scanCount = 0;
uint32_t s_scanActiveMinTime = 100;
wifi_ap_record_t* s_scanResult = nullptr;

// callbacki uzytkownika (WiFi.onEvent) — przezywaja WIFI_OFF jak w Arduino
struct UserCb {
  wifi_event_id_t id;
  WiFiEventCb cb;
  WiFiEventFuncCb fcb;
  WiFiEventSysCb scb;
  arduino_event_id_t event;
};
constexpr int kMaxCbs = 8;
UserCb s_cbs[kMaxCbs] = {};
wifi_event_id_t s_cbNextId = 1;

struct LockGuard {
  LockGuard() { if (s_lock) xSemaphoreTakeRecursive(s_lock, portMAX_DELAY); }
  ~LockGuard() { if (s_lock) xSemaphoreGiveRecursive(s_lock); }
};

EventBits_t getBits() { return s_bits ? xEventGroupGetBits(s_bits) : 0; }
void setBits(EventBits_t b) { if (s_bits) xEventGroupSetBits(s_bits, b); }
void clearBits(EventBits_t b) { if (s_bits) xEventGroupClearBits(s_bits, b); }
EventBits_t waitBits(EventBits_t b, uint32_t timeoutMs) {
  if (!s_bits) return 0;
  return xEventGroupWaitBits(s_bits, b, pdFALSE, pdTRUE, pdMS_TO_TICKS(timeoutMs)) & b;
}

bool staStarted() { return (getBits() & BIT_STA_STARTED) != 0; }
bool staConnected() { return (getBits() & BIT_STA_CONNECTED) != 0; }

void postEvent(const arduino_event_t& ev) {
  if (!s_evQueue) return;
  // Arduino: kolejka 32, wysylanie bez limitu czasu (zdarzenia nie gina).
  if (xQueueSend(s_evQueue, &ev, portMAX_DELAY) != pdTRUE) ESP_LOGE(TAG, "event queue full");
}

void scanDoneHandler();
void staEventHandler(const arduino_event_t& ev);

// Task "arduino_events": kolejnosc jak w Arduino — najpierw obsluga
// wewnetrzna (skan, status STA), potem callbacki uzytkownika.
void eventTask(void*) {
  arduino_event_t ev;
  for (;;) {
    if (xQueueReceive(s_evQueue, &ev, portMAX_DELAY) != pdTRUE) continue;
    if (ev.event_id == ARDUINO_EVENT_WIFI_SCAN_DONE) scanDoneHandler();
    if (ev.event_id >= ARDUINO_EVENT_WIFI_STA_START && ev.event_id <= ARDUINO_EVENT_WIFI_STA_LOST_IP) {
      LockGuard g;
      if (s_staEnabled) staEventHandler(ev);
    }
    UserCb local[kMaxCbs];
    xSemaphoreTake(s_cbLock, portMAX_DELAY);
    memcpy(local, s_cbs, sizeof(local));
    xSemaphoreGive(s_cbLock);
    for (int i = 0; i < kMaxCbs; i++) {
      const UserCb& c = local[i];
      if (!c.id) continue;
      if (c.event != ev.event_id && c.event != ARDUINO_EVENT_MAX) continue;
      if (c.cb) c.cb(ev.event_id);
      else if (c.fcb) c.fcb(ev.event_id, ev.event_info);
      else if (c.scb) c.scb(&ev);
    }
  }
}

bool ensureRuntime() {
  if (!s_bits) s_bits = xEventGroupCreate();
  if (!s_lock) s_lock = xSemaphoreCreateRecursiveMutex();
  if (!s_cbLock) s_cbLock = xSemaphoreCreateMutex();
  if (!s_evQueue) s_evQueue = xQueueCreate(32, sizeof(arduino_event_t));
  if (!s_bits || !s_lock || !s_cbLock || !s_evQueue) return false;
  if (!s_evTask) {
    // Jak NetworkEvents::begin(): stos 4096, prio ESP_TASKD_EVENT_PRIO-1,
    // CONFIG_ARDUINO_EVENT_RUNNING_CORE=1.
    if (xTaskCreatePinnedToCore(eventTask, "arduino_events", 4096, nullptr, ESP_TASKD_EVENT_PRIO - 1, &s_evTask, 1) != pdPASS) {
      s_evTask = nullptr;
      return false;
    }
  }
  return true;
}

// ---- handlery esp_event (task sys_evt): tylko bity + przekazanie dalej ---------------
void wifiEventCb(void*, esp_event_base_t base, int32_t id, void* data) {
  if (base != WIFI_EVENT) return;
  arduino_event_t ev;
  memset(&ev, 0, sizeof(ev));
  ev.event_id = ARDUINO_EVENT_MAX;
  switch (id) {
    case WIFI_EVENT_SCAN_DONE:
      ev.event_id = ARDUINO_EVENT_WIFI_SCAN_DONE;
      if (data) memcpy(&ev.event_info.wifi_scan_done, data, sizeof(wifi_event_sta_scan_done_t));
      break;
    case WIFI_EVENT_STA_START:
      if (!s_staEnabled) return;
      setBits(BIT_STA_STARTED);
      ev.event_id = ARDUINO_EVENT_WIFI_STA_START;
      break;
    case WIFI_EVENT_STA_STOP:
      if (!s_staEnabled) return;
      clearBits(BIT_STA_STARTED | BIT_STA_CONNECTED | BIT_STA_HAS_IP | BIT_STA_HAS_STATIC_IP);
      ev.event_id = ARDUINO_EVENT_WIFI_STA_STOP;
      break;
    case WIFI_EVENT_STA_AUTHMODE_CHANGE:
      if (!s_staEnabled) return;
      ev.event_id = ARDUINO_EVENT_WIFI_STA_AUTHMODE_CHANGE;
      if (data) memcpy(&ev.event_info.wifi_sta_authmode_change, data, sizeof(wifi_event_sta_authmode_change_t));
      break;
    case WIFI_EVENT_STA_CONNECTED:
      if (!s_staEnabled) return;
      ev.event_id = ARDUINO_EVENT_WIFI_STA_CONNECTED;
      if (data) memcpy(&ev.event_info.wifi_sta_connected, data, sizeof(wifi_event_sta_connected_t));
      setBits(BIT_STA_CONNECTED);
      break;
    case WIFI_EVENT_STA_DISCONNECTED:
      if (!s_staEnabled) return;
      ev.event_id = ARDUINO_EVENT_WIFI_STA_DISCONNECTED;
      if (data) memcpy(&ev.event_info.wifi_sta_disconnected, data, sizeof(wifi_event_sta_disconnected_t));
      clearBits(BIT_STA_CONNECTED | BIT_STA_HAS_IP);
      break;
    default:
      return;
  }
  postEvent(ev);
}

void ipEventCb(void*, esp_event_base_t base, int32_t id, void* data) {
  if (base != IP_EVENT || !s_staEnabled) return;
  arduino_event_t ev;
  memset(&ev, 0, sizeof(ev));
  if (id == IP_EVENT_STA_GOT_IP) {
    const ip_event_got_ip_t* e = (const ip_event_got_ip_t*)data;
    if (e && e->esp_netif != s_staNetif) return;
    setBits(BIT_STA_HAS_IP);
    ev.event_id = ARDUINO_EVENT_WIFI_STA_GOT_IP;
    if (e) memcpy(&ev.event_info.got_ip, e, sizeof(*e));
  } else if (id == IP_EVENT_STA_LOST_IP) {
    const ip_event_got_ip_t* e = (const ip_event_got_ip_t*)data;
    if (e && e->esp_netif != s_staNetif) return;
    clearBits(BIT_STA_HAS_IP);
    ev.event_id = ARDUINO_EVENT_WIFI_STA_LOST_IP;
    if (e) memcpy(&ev.event_info.lost_ip, e, sizeof(*e));
  } else {
    return;
  }
  postEvent(ev);
}

// ---- STA: konfiguracja IP (NetworkInterface::config z zerami = DHCP) -----------------
bool staConfigDynamic() {
  if (!s_staNetif) return false;
  esp_err_t err = esp_netif_dhcpc_stop(s_staNetif);
  if (err != ESP_OK && err != ESP_ERR_ESP_NETIF_DHCP_ALREADY_STOPPED) {
    ESP_LOGE(TAG, "DHCP could not be stopped: 0x%x", err);
    return false;
  }
  clearBits(BIT_STA_HAS_IP | BIT_STA_HAS_STATIC_IP);
  esp_netif_ip_info_t info;
  memset(&info, 0, sizeof(info));
  err = esp_netif_set_ip_info(s_staNetif, &info);
  if (err != ESP_OK) {
    ESP_LOGE(TAG, "IP could not be configured: 0x%x", err);
    return false;
  }
  esp_netif_dns_info_t d;
  memset(&d, 0, sizeof(d));
  d.ip.type = ESP_IPADDR_TYPE_V4;
  // Jak Arduino: wynik ignorowany (IDF odrzuca adres 0 — serwery DNS zostaja).
  esp_netif_set_dns_info(s_staNetif, ESP_NETIF_DNS_MAIN, &d);
  esp_netif_set_dns_info(s_staNetif, ESP_NETIF_DNS_BACKUP, &d);
  esp_netif_set_dns_info(s_staNetif, ESP_NETIF_DNS_FALLBACK, &d);
  err = esp_netif_dhcpc_start(s_staNetif);
  if (err != ESP_OK && err != ESP_ERR_ESP_NETIF_DHCP_ALREADY_STARTED) {
    ESP_LOGW(TAG, "DHCP could not be started: 0x%x", err);
    return false;
  }
  return true;
}

// STAClass::connect() — ponowne polaczenie z konfiguracja w driverze.
bool staConnect() {
  LockGuard g;
  if (!s_staEnabled) {
    ESP_LOGE(TAG, "STA not started");
    return false;
  }
  if (staConnected()) return true;
  wifi_config_t cur;
  if (esp_wifi_get_config(WIFI_IF_STA, &cur) != ESP_OK || esp_wifi_set_config(WIFI_IF_STA, &cur) != ESP_OK) {
    ESP_LOGE(TAG, "STA config failed");
    return false;
  }
  if ((getBits() & BIT_STA_HAS_STATIC_IP) == 0 && !staConfigDynamic()) return false;
  esp_err_t err = esp_wifi_connect();
  if (err) {
    ESP_LOGE(TAG, "STA connect failed: 0x%x", err);
    return false;
  }
  return true;
}

// STAClass::disconnect(eraseap, timeout)
bool staDisconnect(bool eraseap, unsigned long timeout) {
  {
    LockGuard g;
    esp_err_t err = esp_wifi_disconnect();
    if (err != ESP_OK) {
      ESP_LOGE(TAG, "STA disconnect failed: 0x%x", err);
      return false;
    }
  }
  if (timeout) {
    const uint32_t start = millis();
    while (staConnected() && (millis() - start) < timeout) delay(5);
    if (staConnected()) return false;
  }
  if (eraseap) {
    LockGuard g;
    if (!staStarted()) {
      ESP_LOGE(TAG, "STA not started");
      return false;
    }
    wifi_config_t conf;
    memset(&conf, 0, sizeof(conf));
    esp_err_t err = esp_wifi_set_config(WIFI_IF_STA, &conf);
    if (err != ESP_OK) {
      ESP_LOGE(TAG, "STA clear config failed: 0x%x", err);
      return false;
    }
  }
  return true;
}

bool isReconnectableReason(uint8_t reason) {
  switch (reason) {
    case WIFI_REASON_UNSPECIFIED:
    case WIFI_REASON_AUTH_EXPIRE:
    case WIFI_REASON_4WAY_HANDSHAKE_TIMEOUT:
    case WIFI_REASON_GROUP_KEY_UPDATE_TIMEOUT:
    case WIFI_REASON_802_1X_AUTH_FAILED:
    case WIFI_REASON_HANDSHAKE_TIMEOUT:
    case WIFI_REASON_AUTH_LEAVE:
    case WIFI_REASON_DISASSOC_DUE_TO_INACTIVITY:
    case WIFI_REASON_ASSOC_TOOMANY:
    case WIFI_REASON_CLASS2_FRAME_FROM_NONAUTH_STA:
    case WIFI_REASON_CLASS3_FRAME_FROM_NONASSOC_STA:
    case WIFI_REASON_ASSOC_NOT_AUTHED:
    case WIFI_REASON_MIC_FAILURE:
    case WIFI_REASON_IE_IN_4WAY_DIFFERS:
    case WIFI_REASON_INVALID_PMKID:
    case WIFI_REASON_BEACON_TIMEOUT:
    case WIFI_REASON_NO_AP_FOUND:
    case WIFI_REASON_ASSOC_FAIL:
    case WIFI_REASON_CONNECTION_FAIL:
    case WIFI_REASON_AP_TSF_RESET:
    case WIFI_REASON_ROAMING:
      return true;
    default:
      return false;
  }
}

// _onStaArduinoEvent() — przejscia statusu i auto-reconnect (task zdarzen).
void staEventHandler(const arduino_event_t& ev) {
  switch (ev.event_id) {
    case ARDUINO_EVENT_WIFI_STA_START:
      s_status = WL_DISCONNECTED;
      if (esp_wifi_set_ps(s_sleep) != ESP_OK) ESP_LOGE(TAG, "esp_wifi_set_ps failed");
      break;
    case ARDUINO_EVENT_WIFI_STA_STOP:
      s_status = WL_STOPPED;
      break;
    case ARDUINO_EVENT_WIFI_STA_CONNECTED:
      s_status = WL_IDLE_STATUS;
      break;
    case ARDUINO_EVENT_WIFI_STA_DISCONNECTED: {
      uint8_t reason = (uint8_t)ev.event_info.wifi_sta_disconnected.reason;
      if (!reason) reason = WIFI_REASON_UNSPECIFIED;
      ESP_LOGD(TAG, "Reason: %u", reason);   // Arduino: log_w (niewidoczne przy CORE_DEBUG_LEVEL=1)
      // TODO(hw): IDF 5.5 moze zglosic tez 210-212 (NO_AP_FOUND_W_COMPATIBLE_SECURITY /
      // _IN_AUTHMODE_THRESHOLD / _IN_RSSI_THRESHOLD) — wtedy WL_DISCONNECTED, nie
      // NO_SSID_AVAIL (jak w Arduino). Sprawdzic na hotspocie z wylaczonym AP.
      if (reason == WIFI_REASON_NO_AP_FOUND) {
        s_status = WL_NO_SSID_AVAIL;
      } else if (reason == WIFI_REASON_AUTH_FAIL && !s_firstConnect) {
        s_status = WL_CONNECT_FAILED;
      } else if (reason == WIFI_REASON_BEACON_TIMEOUT || reason == WIFI_REASON_HANDSHAKE_TIMEOUT) {
        s_status = WL_CONNECTION_LOST;
      } else if (reason == WIFI_REASON_AUTH_EXPIRE) {
        // bez zmiany statusu (jak Arduino)
      } else {
        s_status = WL_DISCONNECTED;
      }
      bool doReconnect = false;
      if (reason == WIFI_REASON_ASSOC_LEAVE) {
        // dobrowolne rozlaczenie — bez reconnectu
      } else if (s_firstConnect) {
        s_firstConnect = false;   // pierwsza porazka od startu: zawsze jedna powtorka
        doReconnect = true;
      } else if (s_autoReconnect && isReconnectableReason(reason)) {
        doReconnect = true;
      } else if (reason == WIFI_REASON_ASSOC_FAIL) {
        s_status = WL_CONNECT_FAILED;
      }
      if (doReconnect) {
        staDisconnect(false, 0);
        staConnect();
      }
      break;
    }
    case ARDUINO_EVENT_WIFI_STA_GOT_IP:
      s_status = WL_CONNECTED;
      break;
    case ARDUINO_EVENT_WIFI_STA_LOST_IP:
      s_status = WL_IDLE_STATUS;
      break;
    default:
      break;
  }
}

// ---- init / deinit drivera (wifiLowLevelInit / wifiLowLevelDeinit) ------------------
bool lowLevelInit(bool persistent) {
  if (s_lowLevelInit) return true;
  if (!ensureRuntime()) {
    ESP_LOGE(TAG, "runtime init failed");
    return false;
  }
  wifi_init_config_t cfg = WIFI_INIT_CONFIG_DEFAULT();
  // Arduino (useStaticBuffers()==false): bufory dynamiczne.
  cfg.static_tx_buf_num = 0;
  cfg.dynamic_tx_buf_num = 32;
  cfg.tx_buf_type = 1;
  cfg.cache_tx_buf_num = 4;
  cfg.static_rx_buf_num = 4;
  cfg.dynamic_rx_buf_num = 32;
  esp_err_t err = esp_wifi_init(&cfg);
  if (err) {
    ESP_LOGE(TAG, "esp_wifi_init 0x%x: %s", err, esp_err_to_name(err));
    return false;
  }
  if (!persistent && esp_wifi_set_storage(WIFI_STORAGE_RAM) != ESP_OK) {
    esp_wifi_deinit();
    return false;
  }
  if (esp_event_handler_instance_register(WIFI_EVENT, ESP_EVENT_ANY_ID, &wifiEventCb, nullptr, &s_wifiEvInst) != ESP_OK ||
      esp_event_handler_instance_register(IP_EVENT, ESP_EVENT_ANY_ID, &ipEventCb, nullptr, &s_ipEvInst) != ESP_OK) {
    ESP_LOGE(TAG, "event handler register failed");
  }
  if (!s_staNetif) s_staNetif = esp_netif_create_default_wifi_sta();
  s_lowLevelInit = true;
  arduino_event_t ev;
  memset(&ev, 0, sizeof(ev));
  ev.event_id = ARDUINO_EVENT_WIFI_READY;
  postEvent(ev);
  return true;
}

bool lowLevelDeinit() {
  if (!s_lowLevelInit) return true;
  if (s_wifiEvInst) { esp_event_handler_instance_unregister(WIFI_EVENT, ESP_EVENT_ANY_ID, s_wifiEvInst); s_wifiEvInst = nullptr; }
  if (s_ipEvInst) { esp_event_handler_instance_unregister(IP_EVENT, ESP_EVENT_ANY_ID, s_ipEvInst); s_ipEvInst = nullptr; }
  if (s_staNetif) {
    esp_netif_destroy_default_wifi(s_staNetif);
    s_staNetif = nullptr;
  }
  s_lowLevelInit = !(esp_wifi_deinit() == ESP_OK);
  if (!s_lowLevelInit) {
    arduino_event_t ev;
    memset(&ev, 0, sizeof(ev));
    ev.event_id = ARDUINO_EVENT_WIFI_OFF;
    postEvent(ev);
  }
  return !s_lowLevelInit;
}

bool wifiStart() {
  if (s_wifiStarted) return true;
  s_wifiStarted = true;
  esp_err_t err = esp_wifi_start();
  if (err != ESP_OK) {
    s_wifiStarted = false;
    ESP_LOGE(TAG, "esp_wifi_start 0x%x: %s", err, esp_err_to_name(err));
  }
  return s_wifiStarted;
}

bool wifiStop() {
  if (!s_wifiStarted) return true;
  s_wifiStarted = false;
  esp_err_t err = esp_wifi_stop();
  if (err) {
    ESP_LOGE(TAG, "Could not stop WiFi 0x%x", err);
    s_wifiStarted = true;
    return false;
  }
  return lowLevelDeinit();
}

const char* defaultHostname() {
  if (s_hostname[0] == 0) {
    uint8_t mac[6];
    esp_base_mac_addr_get(mac);
    snprintf(s_hostname, sizeof(s_hostname), "%s%02X%02X%02X", CONFIG_IDF_TARGET "-", mac[3], mac[4], mac[5]);
  }
  return s_hostname;
}

// ---- skan -----------------------------------------------------------------------------
void scanDoneHandler() {
  if (!(getBits() & BIT_SCANNING)) return;   // skan uruchomiony przez kogos innego
  esp_wifi_scan_get_ap_num(&s_scanCount);
  if (s_scanResult) {
    free(s_scanResult);
    s_scanResult = nullptr;
  }
  if (s_scanCount) {
    s_scanResult = (wifi_ap_record_t*)calloc(s_scanCount, sizeof(wifi_ap_record_t));
    if (!s_scanResult) {
      s_scanCount = 0;
    } else if (esp_wifi_scan_get_ap_records(&s_scanCount, s_scanResult) != ESP_OK) {
      free(s_scanResult);
      s_scanResult = nullptr;
      s_scanCount = 0;
    }
  }
  setBits(BIT_SCAN_DONE);
  clearBits(BIT_SCANNING);
}

wifi_ap_record_t* scanInfo(int i) {
  if (!s_scanResult || (size_t)i >= s_scanCount) return nullptr;
  return s_scanResult + i;
}

}  // namespace

// ====================================================================================
// WiFiGeneric
// ====================================================================================
bool WiFiClass::mode(wifi_mode_t m) {
  if (!ensureRuntime()) return false;
  LockGuard g;
  wifi_mode_t cm = getMode();
  if (cm == m) return true;
  if (m & WIFI_MODE_AP) {
    ESP_LOGE(TAG, "tryb AP nieobslugiwany");
    return false;
  }
  if (!cm && m) {
    if (!lowLevelInit(s_persistent)) return false;
  }
  if ((m & WIFI_MODE_STA) && !(cm & WIFI_MODE_STA)) {
    s_staEnabled = true;   // STA.onEnable()
  }
  if (cm && !m) {
    // Wylaczenie: esp_wifi_stop + deinit, potem STA.onDisable().
    if (!wifiStop()) return false;
    s_staEnabled = false;
    // Arduino: STA_STOP przetworzone przez task zdarzen (prio 19) zanim
    // wolajacy wroci -> WL_STOPPED. Tu deterministycznie.
    // TODO(hw): potwierdzic w logu, ze po WIFI_OFF status()==WL_STOPPED (254)
    // i ze ponowne mode(WIFI_STA) + setTxPower() dziala (pelny deinit/init).
    clearBits(BIT_STA_STARTED | BIT_STA_CONNECTED | BIT_STA_HAS_IP | BIT_STA_HAS_STATIC_IP);
    s_status = WL_STOPPED;
    return true;
  }
  esp_err_t err;
  if ((m & WIFI_MODE_STA) && !(cm & WIFI_MODE_STA)) {
    err = esp_netif_set_hostname(s_staNetif, getHostname());
    if (err) {
      ESP_LOGE(TAG, "Could not set hostname 0x%x", err);
      return false;
    }
  }
  err = esp_wifi_set_mode(m);
  if (err) {
    ESP_LOGE(TAG, "Could not set mode 0x%x", err);
    return false;
  }
  return wifiStart();
}

wifi_mode_t WiFiClass::getMode() {
  if (!s_lowLevelInit || !s_wifiStarted) return WIFI_MODE_NULL;
  wifi_mode_t m;
  if (esp_wifi_get_mode(&m) != ESP_OK) return WIFI_MODE_NULL;
  return m;
}

bool WiFiClass::enableSTA(bool enable) {
  wifi_mode_t cur = getMode();
  bool isEnabled = (cur & WIFI_MODE_STA) != 0;
  if (isEnabled != enable) {
    if (enable) return mode((wifi_mode_t)(cur | WIFI_MODE_STA));
    return mode((wifi_mode_t)(cur & ~WIFI_MODE_STA));
  }
  return true;
}

void WiFiClass::persistent(bool persistent) { s_persistent = persistent; }

bool WiFiClass::setSleep(bool enabled) { return setSleep(enabled ? WIFI_PS_MIN_MODEM : WIFI_PS_NONE); }

bool WiFiClass::setSleep(wifi_ps_type_t sleepType) {
  if (sleepType > WIFI_PS_MAX_MODEM) return false;
  if (!staStarted()) {
    s_sleep = sleepType;   // zastosowane przy STA_START
    return true;
  }
  esp_err_t err = esp_wifi_set_ps(sleepType);
  if (err != ESP_OK) {
    ESP_LOGE(TAG, "esp_wifi_set_ps failed 0x%x", err);
    return false;
  }
  s_sleep = sleepType;
  return true;
}

wifi_ps_type_t WiFiClass::getSleep() { return s_sleep; }

bool WiFiClass::setTxPower(wifi_power_t power) {
  if (!staStarted()) {
    // Arduino: log_w "Neither AP or STA has been started" + false (STA_START
    // jeszcze nie przyszedl — wifiStaOnLimited() ponawia).
    ESP_LOGD(TAG, "setTxPower: STA not started");
    return false;
  }
  esp_err_t err = esp_wifi_set_max_tx_power((int8_t)power);
  if (err != ESP_OK) ESP_LOGE(TAG, "Failed to set TX Power 0x%x", err);
  return err == ESP_OK;
}

wifi_power_t WiFiClass::getTxPower() {
  if (!staStarted()) return WIFI_POWER_19_5dBm;
  int8_t p;
  if (esp_wifi_get_max_tx_power(&p) != ESP_OK) return WIFI_POWER_19_5dBm;
  return (wifi_power_t)p;
}

int32_t WiFiClass::channel() {
  uint8_t primary = 0;
  wifi_second_chan_t second = WIFI_SECOND_CHAN_NONE;
  if (!s_lowLevelInit) return primary;
  esp_wifi_get_channel(&primary, &second);
  return primary;
}

const char* WiFiClass::getHostname() { return defaultHostname(); }

bool WiFiClass::setHostname(const char* hostname) {
  if (hostname) snprintf(s_hostname, sizeof(s_hostname), "%s", hostname);
  return true;
}

// NetworkManager::hostByName (gałąź IPv4). Roznica: Arduino 4.0 przy bledzie
// zwraca kod EAI (!= 0, czyli "true" w if-ie) — firmware (wifi_persist.h:
// if (WiFi.hostByName(...))) zaklada 1/0 jak w Arduino 2.x, wiec tu 1/0.
int WiFiClass::hostByName(const char* host, IPAddress& result) {
  static bool hadIp = false;
  result = (uint32_t)0;
  if (!host) return 0;
  if (result.fromString(host)) return 1;

  // Zmiana stanu "mam IP" -> czysc cache DNS lwIP (jak Arduino).
  const bool hasIpNow = (getBits() & (BIT_STA_HAS_IP | BIT_STA_HAS_STATIC_IP)) != 0;
  if (hasIpNow != hadIp) {
    hadIp = hasIpNow;
    esp_netif_tcpip_exec([](void*) -> esp_err_t { dns_clear_cache(); return ESP_OK; }, nullptr);
  }

  struct addrinfo hints;
  memset(&hints, 0, sizeof(hints));
  hints.ai_socktype = SOCK_STREAM;
  hints.ai_family = AF_UNSPEC;
  struct addrinfo* res = nullptr;
  int err = lwip_getaddrinfo(host, "0", &hints, &res);
  if (err == 0 && res) {
    if (res->ai_family == AF_INET) {
      const struct sockaddr_in* a = (const struct sockaddr_in*)res->ai_addr;
      result = (uint32_t)a->sin_addr.s_addr;
    }
    lwip_freeaddrinfo(res);
    return result != IPAddress() ? 1 : 0;
  }
  if (res) lwip_freeaddrinfo(res);
  ESP_LOGE(TAG, "DNS Failed for '%s' with error '%d'", host, err);
  return 0;
}

wifi_event_id_t WiFiClass::onEvent(WiFiEventCb cb, arduino_event_id_t event) {
  if (!cb || !ensureRuntime()) return 0;
  xSemaphoreTake(s_cbLock, portMAX_DELAY);
  wifi_event_id_t id = 0;
  for (int i = 0; i < kMaxCbs; i++) {
    if (!s_cbs[i].id) {
      s_cbs[i] = UserCb{s_cbNextId++, cb, nullptr, nullptr, event};
      id = s_cbs[i].id;
      break;
    }
  }
  xSemaphoreGive(s_cbLock);
  return id;
}

wifi_event_id_t WiFiClass::onEvent(WiFiEventFuncCb cb, arduino_event_id_t event) {
  if (!cb || !ensureRuntime()) return 0;
  xSemaphoreTake(s_cbLock, portMAX_DELAY);
  wifi_event_id_t id = 0;
  for (int i = 0; i < kMaxCbs; i++) {
    if (!s_cbs[i].id) {
      s_cbs[i] = UserCb{s_cbNextId++, nullptr, cb, nullptr, event};
      id = s_cbs[i].id;
      break;
    }
  }
  xSemaphoreGive(s_cbLock);
  return id;
}

wifi_event_id_t WiFiClass::onEvent(WiFiEventSysCb cb, arduino_event_id_t event) {
  if (!cb || !ensureRuntime()) return 0;
  xSemaphoreTake(s_cbLock, portMAX_DELAY);
  wifi_event_id_t id = 0;
  for (int i = 0; i < kMaxCbs; i++) {
    if (!s_cbs[i].id) {
      s_cbs[i] = UserCb{s_cbNextId++, nullptr, nullptr, cb, event};
      id = s_cbs[i].id;
      break;
    }
  }
  xSemaphoreGive(s_cbLock);
  return id;
}

void WiFiClass::removeEvent(wifi_event_id_t id) {
  if (!id || !s_cbLock) return;
  xSemaphoreTake(s_cbLock, portMAX_DELAY);
  for (int i = 0; i < kMaxCbs; i++) {
    if (s_cbs[i].id == id) s_cbs[i] = UserCb{};
  }
  xSemaphoreGive(s_cbLock);
}

esp_netif_t* WiFiClass::staNetif() { return s_staNetif; }

// ====================================================================================
// STA
// ====================================================================================
static size_t wifiStrncpy(char* dst, const char* src, size_t dstLen) {
  if (!dst || !src || !dstLen) return 0;
  size_t n = strlen(src);
  if (n >= dstLen) n = dstLen;
  else n += 1;
  memcpy(dst, src, n);
  return n;
}

// STA.begin(): enableSTA + czekanie na STA_START (max 1 s).
static bool staBegin() {
  if (!WiFi.enableSTA(true)) {
    ESP_LOGE(TAG, "STA enable failed");
    return false;
  }
  if (!waitBits(BIT_STA_STARTED, 1000)) {
    ESP_LOGE(TAG, "Failed to start STA");
    return false;
  }
  return true;
}

wl_status_t WiFiClass::begin(const char* ssid, const char* passphrase, int32_t ch, const uint8_t* bssid, bool tryConnect) {
  if (!staBegin()) return WL_CONNECT_FAILED;
  // STAClass::connect(ssid, ...)
  if (!s_staEnabled) return WL_CONNECT_FAILED;
  if (staConnected()) {
    if (!staDisconnect(true, 1000)) return WL_CONNECT_FAILED;
  }
  if (!ssid || *ssid == 0 || strlen(ssid) > 32) {
    ESP_LOGE(TAG, "SSID too long or missing");
    return WL_CONNECT_FAILED;
  }
  if (passphrase && strlen(passphrase) > 64) {
    ESP_LOGE(TAG, "passphrase too long");
    return WL_CONNECT_FAILED;
  }
  LockGuard g;
  wifi_config_t conf;
  memset(&conf, 0, sizeof(conf));
  conf.sta.channel = (uint8_t)ch;
  conf.sta.scan_method = s_scanMethod;
  conf.sta.sort_method = s_sortMethod;
  conf.sta.threshold.rssi = -127;
  if (ssid[0] != 0) {
    wifiStrncpy((char*)conf.sta.ssid, ssid, 32);
    if (passphrase && passphrase[0] != 0) {
      conf.sta.threshold.authmode = s_minSecurity;
      wifiStrncpy((char*)conf.sta.password, passphrase, 64);
    }
    if (bssid) {
      conf.sta.bssid_set = 1;
      memcpy(conf.sta.bssid, bssid, 6);
    }
  }
  esp_err_t err = esp_wifi_set_config(WIFI_IF_STA, &conf);
  if (err != ESP_OK) {
    ESP_LOGE(TAG, "STA set config failed 0x%x", err);
    return WL_CONNECT_FAILED;
  }
  if ((getBits() & BIT_STA_HAS_STATIC_IP) == 0 && !staConfigDynamic()) return WL_CONNECT_FAILED;
  if (tryConnect) {
    err = esp_wifi_connect();
    if (err) {
      ESP_LOGE(TAG, "STA connect failed 0x%x", err);
      return WL_CONNECT_FAILED;
    }
  }
  return s_status;
}

wl_status_t WiFiClass::begin() {
  if (!staBegin()) return WL_CONNECT_FAILED;
  if (!staConnect()) return WL_CONNECT_FAILED;
  return s_status;
}

bool WiFiClass::disconnect(bool wifioff, bool eraseap, unsigned long timeoutLength) {
  if (!staDisconnect(eraseap, timeoutLength)) return false;
  if (wifioff) {
    if (!enableSTA(false)) {
      ESP_LOGE(TAG, "STA disable failed");
      return false;
    }
  }
  return true;
}

bool WiFiClass::reconnect() {
  LockGuard g;
  if (staConnected()) {
    if (esp_wifi_disconnect() != ESP_OK) return false;
  }
  return esp_wifi_connect() == ESP_OK;
}

bool WiFiClass::eraseAP() {
  if (!staStarted()) return false;
  return esp_wifi_restore() == ESP_OK;
}

bool WiFiClass::isConnected() { return s_status == WL_CONNECTED; }

wl_status_t WiFiClass::status() { return s_status; }

uint8_t WiFiClass::waitForConnectResult(unsigned long timeoutLength) {
  if ((getMode() & WIFI_MODE_STA) == 0) return WL_DISCONNECTED;
  const uint32_t start = millis();
  while ((!s_status || s_status >= WL_DISCONNECTED) && (millis() - start) < timeoutLength) delay(100);
  return s_status;
}

bool WiFiClass::setAutoReconnect(bool autoReconnect) {
  s_autoReconnect = autoReconnect;
  return true;
}

bool WiFiClass::getAutoReconnect() { return s_autoReconnect; }
void WiFiClass::setMinSecurity(wifi_auth_mode_t minSecurity) { s_minSecurity = minSecurity; }
void WiFiClass::setScanMethod(wifi_scan_method_t scanMethod) { s_scanMethod = scanMethod; }
void WiFiClass::setSortMethod(wifi_sort_method_t sortMethod) { s_sortMethod = sortMethod; }

// WiFiSTAClass::config -> STA.begin() + NetworkInterface::config.
// UWAGA (komentarz w wifi_persist.h): restartuje DHCP — nie wolac "tylko po DNS".
bool WiFiClass::config(IPAddress local_ip, IPAddress gateway, IPAddress subnet, IPAddress dns1, IPAddress dns2) {
  if (!staBegin()) return false;
  LockGuard g;
  if (!s_staNetif) return false;
  if ((uint32_t)local_ip == 0) return staConfigDynamic();
  esp_err_t err = esp_netif_dhcpc_stop(s_staNetif);
  if (err != ESP_OK && err != ESP_ERR_ESP_NETIF_DHCP_ALREADY_STOPPED) return false;
  clearBits(BIT_STA_HAS_IP | BIT_STA_HAS_STATIC_IP);
  esp_netif_ip_info_t info;
  info.ip.addr = (uint32_t)local_ip;
  info.gw.addr = (uint32_t)gateway;
  info.netmask.addr = (uint32_t)subnet;
  if (esp_netif_set_ip_info(s_staNetif, &info) != ESP_OK) return false;
  esp_netif_dns_info_t d;
  memset(&d, 0, sizeof(d));
  d.ip.type = ESP_IPADDR_TYPE_V4;
  d.ip.u_addr.ip4.addr = (uint32_t)dns1;
  esp_netif_set_dns_info(s_staNetif, ESP_NETIF_DNS_MAIN, &d);
  d.ip.u_addr.ip4.addr = (uint32_t)dns2;
  esp_netif_set_dns_info(s_staNetif, ESP_NETIF_DNS_BACKUP, &d);
  setBits(BIT_STA_HAS_STATIC_IP);
  return true;
}

bool WiFiClass::setDNS(IPAddress dns1, IPAddress dns2) {
  if (!staStarted() || !s_staNetif) return false;
  esp_netif_dns_info_t d;
  memset(&d, 0, sizeof(d));
  d.ip.type = ESP_IPADDR_TYPE_V4;
  d.ip.u_addr.ip4.addr = (uint32_t)dns1;
  if (esp_netif_set_dns_info(s_staNetif, ESP_NETIF_DNS_MAIN, &d) != ESP_OK) return false;
  if ((uint32_t)dns2 != 0) {
    d.ip.u_addr.ip4.addr = (uint32_t)dns2;
    if (esp_netif_set_dns_info(s_staNetif, ESP_NETIF_DNS_BACKUP, &d) != ESP_OK) return false;
  }
  return true;
}

IPAddress WiFiClass::localIP() {
  if (!s_staNetif) return IPAddress();
  esp_netif_ip_info_t ip;
  if (esp_netif_get_ip_info(s_staNetif, &ip)) return IPAddress();
  return IPAddress(ip.ip.addr);
}

IPAddress WiFiClass::subnetMask() {
  if (!s_staNetif) return IPAddress();
  esp_netif_ip_info_t ip;
  if (esp_netif_get_ip_info(s_staNetif, &ip)) return IPAddress();
  return IPAddress(ip.netmask.addr);
}

IPAddress WiFiClass::gatewayIP() {
  if (!s_staNetif) return IPAddress();
  esp_netif_ip_info_t ip;
  if (esp_netif_get_ip_info(s_staNetif, &ip)) return IPAddress();
  return IPAddress(ip.gw.addr);
}

IPAddress WiFiClass::dnsIP(uint8_t dns_no) {
  if (!s_staNetif || dns_no >= ESP_NETIF_DNS_MAX) return IPAddress();
  esp_netif_dns_info_t d;
  if (esp_netif_get_dns_info(s_staNetif, (esp_netif_dns_type_t)dns_no, &d) != ESP_OK) return IPAddress();
  if (d.ip.type != ESP_IPADDR_TYPE_V4) return IPAddress();
  return IPAddress(d.ip.u_addr.ip4.addr);
}

uint8_t* WiFiClass::macAddress(uint8_t* mac) {
  if (!mac) return mac;
  if (s_staNetif && esp_netif_get_mac(s_staNetif, mac) == ESP_OK) return mac;
  esp_read_mac(mac, ESP_MAC_WIFI_STA);
  return mac;
}

String WiFiClass::macAddress() {
  uint8_t m[6];
  macAddress(m);
  char buf[18];
  snprintf(buf, sizeof(buf), "%02X:%02X:%02X:%02X:%02X:%02X", m[0], m[1], m[2], m[3], m[4], m[5]);
  return String(buf);
}

String WiFiClass::SSID() const {
  if (!staStarted()) return String();
  wifi_config_t conf;
  if (esp_wifi_get_config(WIFI_IF_STA, &conf) == ESP_OK) {
    char s[33];
    memcpy(s, conf.sta.ssid, 32);
    s[32] = 0;   // 32-znakowe SSID bez terminatora (Arduino czytal dalej)
    return String(s);
  }
  return String();
}

String WiFiClass::psk() const {
  if (!staStarted()) return String();
  wifi_config_t conf;
  if (esp_wifi_get_config(WIFI_IF_STA, &conf) != ESP_OK) return String();
  char s[65];
  memcpy(s, conf.sta.password, 64);
  s[64] = 0;
  return String(s);
}

uint8_t* WiFiClass::BSSID(uint8_t* buff) {
  static uint8_t bssid[6];
  wifi_ap_record_t info;
  if (!staStarted()) return nullptr;
  esp_err_t err = esp_wifi_sta_get_ap_info(&info);
  if (buff) {
    if (err) memset(buff, 0, 6);
    else memcpy(buff, info.bssid, 6);
    return buff;
  }
  if (!err) {
    memcpy(bssid, info.bssid, 6);
    return bssid;
  }
  return nullptr;
}

String WiFiClass::BSSIDstr() {
  uint8_t* b = BSSID();
  if (!b) return String();
  char mac[18];
  snprintf(mac, sizeof(mac), "%02X:%02X:%02X:%02X:%02X:%02X", b[0], b[1], b[2], b[3], b[4], b[5]);
  return String(mac);
}

int8_t WiFiClass::RSSI() {
  if (!staStarted()) return 0;
  wifi_ap_record_t info;
  if (!esp_wifi_sta_get_ap_info(&info)) return info.rssi;
  return 0;
}

// ====================================================================================
// Skan
// ====================================================================================
int16_t WiFiClass::scanNetworks(bool async, bool show_hidden, bool passive, uint32_t max_ms_per_chan, uint8_t ch,
                                const char* ssid, const uint8_t* bssid) {
  if (!ensureRuntime()) return WIFI_SCAN_FAILED;
  if (getBits() & BIT_SCANNING) return WIFI_SCAN_RUNNING;
  s_scanAsync = async;
  enableSTA(true);
  scanDelete();
  wifi_scan_config_t config;
  memset(&config, 0, sizeof(config));
  config.ssid = (uint8_t*)ssid;
  config.bssid = (uint8_t*)bssid;
  config.channel = ch;
  config.show_hidden = show_hidden;
  if (passive) {
    config.scan_type = WIFI_SCAN_TYPE_PASSIVE;
    config.scan_time.passive = max_ms_per_chan;
  } else {
    config.scan_type = WIFI_SCAN_TYPE_ACTIVE;
    config.scan_time.active.min = s_scanActiveMinTime;
    config.scan_time.active.max = max_ms_per_chan;
  }
  if (esp_wifi_scan_start(&config, false) == ESP_OK) {
    s_scanStarted = millis();
    clearBits(BIT_SCAN_DONE);
    setBits(BIT_SCANNING);
    if (s_scanAsync) return WIFI_SCAN_RUNNING;
    if (waitBits(BIT_SCAN_DONE, s_scanTimeout)) return (int16_t)s_scanCount;
  }
  return WIFI_SCAN_FAILED;
}

int16_t WiFiClass::scanComplete() {
  if (getBits() & BIT_SCAN_DONE) return (int16_t)s_scanCount;
  if (getBits() & BIT_SCANNING) {
    if ((millis() - s_scanStarted) > s_scanTimeout) {
      clearBits(BIT_SCANNING);
      return WIFI_SCAN_FAILED;
    }
    return WIFI_SCAN_RUNNING;
  }
  return WIFI_SCAN_FAILED;
}

void WiFiClass::scanDelete() {
  clearBits(BIT_SCAN_DONE | BIT_SCANNING);
  if (s_scanResult) {
    free(s_scanResult);
    s_scanResult = nullptr;
  }
  s_scanCount = 0;
}

void WiFiClass::setScanTimeout(uint32_t ms) { s_scanTimeout = ms; }
void WiFiClass::setScanActiveMinTime(uint32_t ms) { s_scanActiveMinTime = ms; }

bool WiFiClass::getNetworkInfo(uint8_t i, String& ssid, uint8_t& encType, int32_t& rssi, uint8_t*& bssid, int32_t& ch) {
  wifi_ap_record_t* it = scanInfo(i);
  if (!it) return false;
  ssid = (const char*)it->ssid;
  encType = it->authmode;
  rssi = it->rssi;
  bssid = it->bssid;
  ch = it->primary;
  return true;
}

String WiFiClass::SSID(uint8_t i) {
  wifi_ap_record_t* it = scanInfo(i);
  if (!it) return String();
  return String((const char*)it->ssid);   // rekord ma ssid[33] z terminatorem
}

wifi_auth_mode_t WiFiClass::encryptionType(uint8_t i) {
  wifi_ap_record_t* it = scanInfo(i);
  return it ? it->authmode : WIFI_AUTH_OPEN;
}

int32_t WiFiClass::RSSI(uint8_t i) {
  wifi_ap_record_t* it = scanInfo(i);
  return it ? it->rssi : 0;
}

uint8_t* WiFiClass::BSSID(uint8_t i, uint8_t* buff) {
  wifi_ap_record_t* it = scanInfo(i);
  if (buff) {
    if (!it) memset(buff, 0, 6);
    else memcpy(buff, it->bssid, 6);
    return buff;
  }
  return it ? it->bssid : nullptr;
}

String WiFiClass::BSSIDstr(uint8_t i) {
  wifi_ap_record_t* it = scanInfo(i);
  if (!it) return String();
  char mac[18];
  snprintf(mac, sizeof(mac), "%02X:%02X:%02X:%02X:%02X:%02X", it->bssid[0], it->bssid[1], it->bssid[2], it->bssid[3],
           it->bssid[4], it->bssid[5]);
  return String(mac);
}

int32_t WiFiClass::channel(uint8_t i) {
  wifi_ap_record_t* it = scanInfo(i);
  return it ? it->primary : 0;
}
