#pragma once
// ===========================================================================
// KalkMate — Wi-Fi (STA) na natywnym ESP-IDF z semantyka obiektu `WiFi`
// z rdzenia Arduino-ESP32 4.0 (libraries/WiFi + Network), w zakresie
// uzywanym przez firmware (../src).
//
// Odwzorowane 1:1 (to, od czego zalezy logika ekranow):
//  - przejscia WiFi.status(): STA_START -> WL_DISCONNECTED, CONNECTED ->
//    WL_IDLE_STATUS, GOT_IP -> WL_CONNECTED, LOST_IP -> WL_IDLE_STATUS,
//    DISCONNECTED -> NO_SSID_AVAIL / CONNECT_FAILED / CONNECTION_LOST /
//    DISCONNECTED (wg kodu powodu), STA_STOP / WIFI_OFF -> WL_STOPPED,
//  - auto-reconnect (pierwsza porazka od startu zawsze ponawiana, potem
//    tylko powody "przejsciowe", nie po ASSOC_LEAVE),
//  - WiFi.mode(WIFI_OFF) = esp_wifi_stop + esp_wifi_deinit (zwalnia RAM,
//    moc TX wraca do domyslnej), mode(WIFI_STA) = init + start,
//  - persistent(): domyslnie true (konfiguracja w NVS drivera), false ->
//    WIFI_STORAGE_RAM ustawiane przy init drivera (jak w Arduino),
//  - bufory Wi-Fi jak Arduino (useStaticBuffers=false): dynamiczne TX/RX,
//  - zdarzenia: bity statusu ustawiane w handlerze esp_event (sys_evt),
//    status/reconnect/callbacki onEvent w osobnym tasku "arduino_events"
//    (prio ESP_TASKD_EVENT_PRIO-1, Core 1, stos 4096) — jak NetworkEvents.
// Brak trybu AP (firmware go nie uzywa): mode() z bitem AP zwraca false.
// ===========================================================================
#include <cstdint>
#include <cstddef>

#include "kalk/core.h"
#include "esp_wifi.h"
#include "esp_netif.h"
#include "esp_event.h"
#include "esp_mac.h"

// ---- IPAddress (tylko IPv4 — firmware nie wlacza IPv6) ------------------------
class IPAddress {
 public:
  IPAddress() { addr_.dword = 0; }
  IPAddress(uint8_t a, uint8_t b, uint8_t c, uint8_t d) {
    addr_.bytes[0] = a; addr_.bytes[1] = b; addr_.bytes[2] = c; addr_.bytes[3] = d;
  }
  // Jak Arduino: uint32_t w kolejnosci sieciowej (tak jak ip4_addr_t.addr z lwIP).
  IPAddress(uint32_t address) { addr_.dword = address; }
  explicit IPAddress(const uint8_t* address) {
    for (int i = 0; i < 4; i++) addr_.bytes[i] = address ? address[i] : 0;
  }

  operator uint32_t() const { return addr_.dword; }
  bool operator==(const IPAddress& o) const { return addr_.dword == o.addr_.dword; }
  bool operator!=(const IPAddress& o) const { return addr_.dword != o.addr_.dword; }
  uint8_t operator[](int i) const { return addr_.bytes[i & 3]; }
  uint8_t& operator[](int i) { return addr_.bytes[i & 3]; }
  IPAddress& operator=(uint32_t address) { addr_.dword = address; return *this; }

  String toString() const;
  bool fromString(const char* s);
  bool fromString(const String& s) { return fromString(s.c_str()); }

 private:
  union {
    uint8_t bytes[4];
    uint32_t dword;
  } addr_;
};

// ---- typy i stale (wartosci jak WiFiType.h / WiFiGeneric.h / NetworkEvents.h) ---
#define WIFI_SCAN_RUNNING (-1)
#define WIFI_SCAN_FAILED  (-2)

#define WiFiMode_t  wifi_mode_t
#define WIFI_OFF    WIFI_MODE_NULL
#define WIFI_STA    WIFI_MODE_STA
#define WIFI_AP     WIFI_MODE_AP
#define WIFI_AP_STA WIFI_MODE_APSTA

typedef enum {
  WL_NO_SHIELD = 255,
  WL_STOPPED = 254,
  WL_IDLE_STATUS = 0,
  WL_NO_SSID_AVAIL = 1,
  WL_SCAN_COMPLETED = 2,
  WL_CONNECTED = 3,
  WL_CONNECT_FAILED = 4,
  WL_CONNECTION_LOST = 5,
  WL_DISCONNECTED = 6
} wl_status_t;

// Jednostka 0.25 dBm (jak esp_wifi_set_max_tx_power).
typedef enum {
  WIFI_POWER_21dBm = 84,
  WIFI_POWER_20_5dBm = 82,
  WIFI_POWER_20dBm = 80,
  WIFI_POWER_19_5dBm = 78,
  WIFI_POWER_19dBm = 76,
  WIFI_POWER_18_5dBm = 74,
  WIFI_POWER_17dBm = 68,
  WIFI_POWER_15dBm = 60,
  WIFI_POWER_13dBm = 52,
  WIFI_POWER_11dBm = 44,
  WIFI_POWER_8_5dBm = 34,
  WIFI_POWER_7dBm = 28,
  WIFI_POWER_5dBm = 20,
  WIFI_POWER_2dBm = 8,
  WIFI_POWER_MINUS_1dBm = -4
} wifi_power_t;

typedef enum {
  ARDUINO_EVENT_NONE = 0,
  ARDUINO_EVENT_WIFI_OFF = 100,
  ARDUINO_EVENT_WIFI_READY,
  ARDUINO_EVENT_WIFI_SCAN_DONE,
  ARDUINO_EVENT_WIFI_FTM_REPORT,
  ARDUINO_EVENT_WIFI_STA_START = 110,
  ARDUINO_EVENT_WIFI_STA_STOP,
  ARDUINO_EVENT_WIFI_STA_CONNECTED,
  ARDUINO_EVENT_WIFI_STA_DISCONNECTED,
  ARDUINO_EVENT_WIFI_STA_AUTHMODE_CHANGE,
  ARDUINO_EVENT_WIFI_STA_GOT_IP,
  ARDUINO_EVENT_WIFI_STA_GOT_IP6,
  ARDUINO_EVENT_WIFI_STA_LOST_IP,
  ARDUINO_EVENT_MAX = 200
} arduino_event_id_t;

typedef union {
  wifi_event_sta_scan_done_t wifi_scan_done;
  wifi_event_sta_authmode_change_t wifi_sta_authmode_change;
  wifi_event_sta_connected_t wifi_sta_connected;
  wifi_event_sta_disconnected_t wifi_sta_disconnected;
  ip_event_got_ip_t got_ip;
  ip_event_got_ip_t lost_ip;
} arduino_event_info_t;

typedef struct {
  arduino_event_id_t event_id;
  arduino_event_info_t event_info;
} arduino_event_t;

#define WiFiEvent_t     arduino_event_id_t
#define WiFiEventInfo_t arduino_event_info_t
typedef size_t wifi_event_id_t;
typedef void (*WiFiEventCb)(arduino_event_id_t event);
typedef void (*WiFiEventFuncCb)(arduino_event_id_t event, arduino_event_info_t info);
typedef void (*WiFiEventSysCb)(arduino_event_t* event);

// ---- obiekt WiFi -----------------------------------------------------------------
class WiFiClass {
 public:
  // --- ogolne (WiFiGeneric) ---
  bool mode(wifi_mode_t m);
  wifi_mode_t getMode();
  bool enableSTA(bool enable);
  void persistent(bool persistent);
  bool setSleep(bool enabled);
  bool setSleep(wifi_ps_type_t sleepType);
  wifi_ps_type_t getSleep();
  bool setTxPower(wifi_power_t power);
  wifi_power_t getTxPower();
  int32_t channel();
  const char* getHostname();
  bool setHostname(const char* hostname);
  // 1 = sukces, 0 = blad (jak Arduino 2.x i zgodnie z uzyciem w firmware —
  // patrz komentarz w wifi.cpp).
  int hostByName(const char* host, IPAddress& result);
  wifi_event_id_t onEvent(WiFiEventCb cb, arduino_event_id_t event = ARDUINO_EVENT_MAX);
  wifi_event_id_t onEvent(WiFiEventFuncCb cb, arduino_event_id_t event = ARDUINO_EVENT_MAX);
  wifi_event_id_t onEvent(WiFiEventSysCb cb, arduino_event_id_t event = ARDUINO_EVENT_MAX);
  void removeEvent(wifi_event_id_t id);

  // --- STA (WiFiSTA) ---
  wl_status_t begin(const char* ssid, const char* passphrase = nullptr, int32_t channel = 0,
                    const uint8_t* bssid = nullptr, bool tryConnect = true);
  wl_status_t begin(const String& ssid, const String& passphrase = String(), int32_t channel = 0,
                    const uint8_t* bssid = nullptr, bool tryConnect = true) {
    return begin(ssid.c_str(), passphrase.c_str(), channel, bssid, tryConnect);
  }
  wl_status_t begin();   // polacz z konfiguracja zapisana w driverze
  bool disconnect(bool wifioff = false, bool eraseap = false, unsigned long timeoutLength = 100);
  bool disconnectAsync(bool wifioff = false, bool eraseap = false) { return disconnect(wifioff, eraseap, 0); }
  bool reconnect();
  bool eraseAP();
  bool isConnected();
  wl_status_t status();
  uint8_t waitForConnectResult(unsigned long timeoutLength = 60000);
  bool setAutoReconnect(bool autoReconnect);
  bool getAutoReconnect();
  void setMinSecurity(wifi_auth_mode_t minSecurity);
  void setScanMethod(wifi_scan_method_t scanMethod);
  void setSortMethod(wifi_sort_method_t sortMethod);

  bool config(IPAddress local_ip, IPAddress gateway, IPAddress subnet,
              IPAddress dns1 = IPAddress(), IPAddress dns2 = IPAddress());
  bool setDNS(IPAddress dns1, IPAddress dns2 = IPAddress());

  IPAddress localIP();
  IPAddress subnetMask();
  IPAddress gatewayIP();
  IPAddress dnsIP(uint8_t dns_no = 0);
  uint8_t* macAddress(uint8_t* mac);
  String macAddress();

  String SSID() const;
  String psk() const;
  uint8_t* BSSID(uint8_t* buff = nullptr);
  String BSSIDstr();
  int8_t RSSI();

  // --- skan (WiFiScan) ---
  int16_t scanNetworks(bool async = false, bool show_hidden = false, bool passive = false,
                       uint32_t max_ms_per_chan = 300, uint8_t channel = 0,
                       const char* ssid = nullptr, const uint8_t* bssid = nullptr);
  int16_t scanComplete();
  void scanDelete();
  void setScanTimeout(uint32_t ms);
  void setScanActiveMinTime(uint32_t ms);
  bool getNetworkInfo(uint8_t i, String& ssid, uint8_t& encType, int32_t& rssi, uint8_t*& bssid, int32_t& channel);
  String SSID(uint8_t networkItem);
  wifi_auth_mode_t encryptionType(uint8_t networkItem);
  int32_t RSSI(uint8_t networkItem);
  uint8_t* BSSID(uint8_t networkItem, uint8_t* buff = nullptr);
  String BSSIDstr(uint8_t networkItem);
  int32_t channel(uint8_t networkItem);

  // Uchwyt netif STA (nullptr gdy Wi-Fi wylaczone) — dla modulow platformy.
  esp_netif_t* staNetif();
};

extern WiFiClass WiFi;
