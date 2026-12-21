#pragma once
// ===========================================================================
// KalkMate — WiFiClient / WiFiClientSecure / HTTPClient na ESP-IDF z
// semantyka Arduino-ESP32 4.0 (NetworkClient, NetworkClientSecure +
// ssl_client.cpp, HTTPClient). Implementacja to port tamtych plikow na
// lwIP sockets + mbedTLS (bez esp_http_client), bo firmware:
//  - czyta odpowiedz niskopoziomowo przez getStreamPtr()->available() /
//    readBytes() / connected() (solve, OTA, sprawdziany),
//  - przerywa polaczenie z innego taska przez shutdown(client.fd()) (panic),
//  - rozroznia kody HTTPC_ERROR_* i tekst client.lastError() (mbedTLS).
// Zachowane: kody bledow, kolejnosc/postac naglowkow (User-Agent
// "ESP32HTTPClient", Connection, Accept-Encoding dla HTTP/1.1), keep-alive
// (setReuse), chunked w getString(), timeouty: connect (setConnectTimeout,
// domyslnie 5000 ms; to samo jest limitem SO_SNDTIMEO i zastoju zapisu TLS),
// odczyt (setTimeout, domyslnie 5000 ms), handshake TLS 120 s.
// Wysylanie tresci POST prosto z bufora wolajacego (np. JPEG w PSRAM) —
// bez kopii: mbedtls_ssl_write kawalkami po 4096 B.
// ===========================================================================
#include <cstdint>
#include <cstddef>
#include <vector>

#include "kalk/core.h"
#include "kalk/wifi.h"

// ---- Alternatywny transport pod TLS (KalkMate, nie Arduino) ------------------------
// Tunel TCP przez telefon (BLE, docs/ble-protocol.md rozdz. 3 i 10.1): mbedTLS
// dostaje BIO na KalkTransport zamiast gniazda lwIP; reszta sciezki HTTP bez zmian.
// Transport wybiera dostawca zainstalowany przez modul BLE — tylko dla zadan,
// ktore same o to poprosily (kalkTransportActive() dla biezacego zadania).
// Wszystkie operacje NIEBLOKUJACE (jak gniazdo O_NONBLOCK): petle w ssl_client
// pollinguja z delay(2) i wlasnymi limitami czasu.
class KalkTransport {
 public:
  virtual ~KalkTransport() = default;
  // Polaczenie TCP po stronie telefonu (tun.open). Blokuje <= timeoutMs.
  virtual bool open(const char* host, uint16_t port, uint32_t timeoutMs) = 0;
  // > 0 = przyjete bajty; 0 = brak miejsca teraz; < 0 = blad (zerwane / RST).
  virtual int send(const uint8_t* buf, size_t len) = 0;
  // > 0 = bajty; 0 = brak danych teraz; -1 = koniec strumienia (FIN); -2 = blad (RST).
  virtual int recv(uint8_t* buf, size_t len) = 0;
  // Zamyka (polzamkniecie/RST) i ZWALNIA obiekt — po close() wskaznik niewazny.
  virtual void close() = 0;
  // Dodatkowe naglowki HTTP (np. "x-transport: ble\r\n"), dopisywane przez HTTPClient.
  virtual const char* extraHeaders() const { return nullptr; }
};

struct KalkTransportHooks {
  bool (*active)();                                      // czy biezace zadanie uzywa transportu
  KalkTransport* (*create)(const char* host, uint16_t port);   // nowy transport (nullptr = gniazdo)
};
// Instaluje modul BLE (raz przy starcie). nullptr = wylacz.
void kalkSetTransportHooks(const KalkTransportHooks* hooks);
// true, gdy biezace zadanie ma przypisany transport alternatywny.
bool kalkTransportActive();
// Siec gotowa dla biezacego zadania: Wi-Fi polaczone albo transport alternatywny.
bool kalkNetReady();

// ---- WiFiClient (NetworkClient) -------------------------------------------------
class WiFiClient {
 public:
  WiFiClient();
  virtual ~WiFiClient();
  WiFiClient(const WiFiClient&) = delete;
  WiFiClient& operator=(const WiFiClient&) = delete;

  virtual int connect(IPAddress ip, uint16_t port, int32_t timeout_ms);
  virtual int connect(const char* host, uint16_t port, int32_t timeout_ms);
  int connect(IPAddress ip, uint16_t port) { return connect(ip, port, _timeout); }
  int connect(const char* host, uint16_t port) { return connect(host, port, _timeout); }

  virtual size_t write(const uint8_t* buf, size_t size);
  size_t write(uint8_t b) { return write(&b, 1); }
  size_t write(const char* s) { return s ? write((const uint8_t*)s, strlen(s)) : 0; }
  virtual int available();
  virtual int read();
  virtual int read(uint8_t* buf, size_t size);
  virtual int peek();
  virtual void clear();
  virtual void stop();
  virtual uint8_t connected();
  virtual int fd() const;
  void flush() {}
  explicit operator bool() { return connected(); }

  // Jak NetworkClient::readBytes: czeka do getTimeout() na KAZDA porcje;
  // przy bledzie read() (< 0) konczy od razu (TLS: brak danych = -1).
  size_t readBytes(char* buffer, size_t length);
  size_t readBytes(uint8_t* buffer, size_t length) { return readBytes((char*)buffer, length); }
  // Stream (Arduino): timeout w ms, domyslnie 1000.
  void setTimeout(unsigned long timeoutMs) { _streamTimeout = timeoutMs; }
  unsigned long getTimeout() const { return _streamTimeout; }
  int timedRead();
  String readStringUntil(char terminator);
  String readString();

  void setConnectionTimeout(uint32_t ms) { _timeout = (int)ms; }
  int setNoDelay(bool nodelay);
  // Naglowki transportu alternatywnego (KalkTransport::extraHeaders) albo nullptr.
  virtual const char* transportHeaders() const { return nullptr; }

 protected:
  int _timeout;                      // NetworkClient::_timeout (ms): connect + SO_RCV/SNDTIMEO
  unsigned long _streamTimeout = 1000;
  bool _connected = false;
  int _lastReadTimeout = 0;
  int _lastWriteTimeout = 0;

 private:
  int _fd = -1;
  bool _readEOF = false;
  // NetworkClientRxBuffer
  uint8_t* _rxBuf = nullptr;
  size_t _rxSize = 1436;
  size_t _rxPos = 0;
  size_t _rxFill = 0;
  bool _rxFailed = false;
  size_t _rxRAvailable();
  size_t _rxFillBuffer();
  int _rxRead(uint8_t* dst, size_t len);
  void _rxReset();
};

using NetworkClient = WiFiClient;

// ---- WiFiClientSecure (NetworkClientSecure + ssl_client) ---------------------------
struct KalkSslCtx;

class WiFiClientSecure : public WiFiClient {
 public:
  WiFiClientSecure();
  ~WiFiClientSecure() override;

  using WiFiClient::connect;
  int connect(IPAddress ip, uint16_t port, int32_t timeout_ms) override;
  int connect(const char* host, uint16_t port, int32_t timeout_ms) override;
  size_t write(const uint8_t* buf, size_t size) override;
  using WiFiClient::write;
  int available() override;
  int read() override;
  int read(uint8_t* buf, size_t size) override;
  int peek() override;
  void clear() override {}   // Arduino: brak _rxBuffer dla TLS -> no-op
  void stop() override;
  uint8_t connected() override;
  int fd() const override;
  const char* transportHeaders() const override;

  // Ostatni blad mbedTLS/gniazda (kod < 0) + tekst mbedtls_strerror.
  int lastError(char* buf, const size_t size);
  void setCACert(const char* rootCA);   // PEM (moze byc kilka blokow); wskaznik musi zyc
  void setInsecure();
  void setHandshakeTimeout(unsigned long handshake_timeout_s);

 private:
  int _connectSsl(IPAddress ip, uint16_t port, const char* host, KalkTransport* tp = nullptr);
  KalkSslCtx* _ssl = nullptr;
  const char* _CA_cert = nullptr;
  bool _use_insecure = false;
};

using NetworkClientSecure = WiFiClientSecure;

// ---- HTTPClient ----------------------------------------------------------------------
#define HTTPCLIENT_DEFAULT_TCP_TIMEOUT (5000)

#define HTTPC_ERROR_CONNECTION_REFUSED  (-1)
#define HTTPC_ERROR_SEND_HEADER_FAILED  (-2)
#define HTTPC_ERROR_SEND_PAYLOAD_FAILED (-3)
#define HTTPC_ERROR_NOT_CONNECTED       (-4)
#define HTTPC_ERROR_CONNECTION_LOST     (-5)
#define HTTPC_ERROR_NO_STREAM           (-6)
#define HTTPC_ERROR_NO_HTTP_SERVER      (-7)
#define HTTPC_ERROR_TOO_LESS_RAM        (-8)
#define HTTPC_ERROR_ENCODING            (-9)
#define HTTPC_ERROR_STREAM_WRITE        (-10)
#define HTTPC_ERROR_READ_TIMEOUT        (-11)

#define HTTP_TCP_RX_BUFFER_SIZE (4096)

typedef enum {
  HTTP_CODE_OK = 200,
  HTTP_CODE_NO_CONTENT = 204,
  HTTP_CODE_MOVED_PERMANENTLY = 301,
  HTTP_CODE_FOUND = 302,
  HTTP_CODE_NOT_MODIFIED = 304,
  HTTP_CODE_BAD_REQUEST = 400,
  HTTP_CODE_UNAUTHORIZED = 401,
  HTTP_CODE_PAYMENT_REQUIRED = 402,
  HTTP_CODE_FORBIDDEN = 403,
  HTTP_CODE_NOT_FOUND = 404,
  HTTP_CODE_CONFLICT = 409,
  HTTP_CODE_GONE = 410,
  HTTP_CODE_PAYLOAD_TOO_LARGE = 413,
  HTTP_CODE_TOO_MANY_REQUESTS = 429,
  HTTP_CODE_INTERNAL_SERVER_ERROR = 500,
  HTTP_CODE_BAD_GATEWAY = 502,
  HTTP_CODE_SERVICE_UNAVAILABLE = 503,
  HTTP_CODE_GATEWAY_TIMEOUT = 504
} t_http_codes;

typedef enum { HTTPC_TE_IDENTITY, HTTPC_TE_CHUNKED } transferEncoding_t;

class HTTPClient {
 public:
  HTTPClient() = default;
  ~HTTPClient();
  HTTPClient(const HTTPClient&) = delete;
  HTTPClient& operator=(const HTTPClient&) = delete;

  // client musi zyc przez caly czas uzycia HTTPClient (jak w Arduino).
  bool begin(WiFiClient& client, String url);
  bool begin(WiFiClient& client, String host, uint16_t port, String uri = "/", bool https = false);
  void end();
  bool connected();

  void setReuse(bool reuse);
  void setUserAgent(const String& userAgent) { _userAgent = userAgent; }
  void setAcceptEncoding(const String& acceptEncoding) { _acceptEncoding = acceptEncoding; }
  void setConnectTimeout(int32_t connectTimeout) { _connectTimeout = connectTimeout; }
  void setTimeout(uint16_t timeout);   // uint16_t jak w Arduino (max 65535 ms)
  void useHTTP10(bool usehttp10 = true);

  int GET();
  int POST(uint8_t* payload, size_t size);
  int POST(const String& payload);
  int PUT(uint8_t* payload, size_t size);
  int PUT(const String& payload);
  int PATCH(uint8_t* payload, size_t size);
  int PATCH(const String& payload);
  int sendRequest(const char* type, const String& payload);
  int sendRequest(const char* type, uint8_t* payload = nullptr, size_t size = 0);

  void addHeader(const String& name, const String& value, bool first = false, bool replace = true);

  void collectHeaders(const char* headerKeys[], const size_t headerKeysCount);
  String header(const char* name);
  String header(size_t i);
  String headerName(size_t i);
  int headers();
  bool hasHeader(const char* name);

  int getSize();
  const String& getLocation() { return _location; }
  WiFiClient& getStream();
  WiFiClient* getStreamPtr();
  String getString();

  static String errorToString(int error);

 private:
  struct RequestArgument {
    String key;
    String value;
  };

  void disconnect(bool preserveClient = false);
  void clear();
  int returnError(int error);
  bool connect();
  bool sendHeader(const char* type);
  int handleHeaderResponse();
  int writeToString(String& out);
  int writeToStringDataBlock(String& out, int len);

  WiFiClient* _client = nullptr;
  String _host;
  uint16_t _port = 0;
  int32_t _connectTimeout = HTTPCLIENT_DEFAULT_TCP_TIMEOUT;
  bool _reuse = true;
  uint16_t _tcpTimeout = HTTPCLIENT_DEFAULT_TCP_TIMEOUT;
  bool _useHTTP10 = false;
  bool _secure = false;
  String _uri;
  String _protocol;
  String _headers;
  String _userAgent = "ESP32HTTPClient";
  String _acceptEncoding = "identity;q=1,chunked;q=0.1,*;q=0";

  std::vector<RequestArgument> _currentHeaders;
  int _returnCode = 0;
  int _size = -1;
  bool _canReuse = false;
  String _location;
  transferEncoding_t _transferEncoding = HTTPC_TE_IDENTITY;
};
