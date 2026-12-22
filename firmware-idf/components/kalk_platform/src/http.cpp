// KalkMate — WiFiClient / WiFiClientSecure / HTTPClient (patrz kalk/http.h).
// Port NetworkClient.cpp, NetworkClientSecure.cpp, ssl_client.cpp i
// HTTPClient.cpp z Arduino-ESP32 4.0 na lwIP + mbedTLS z ESP-IDF.
// Zachowana kolejnosc operacji i kody powrotu; pominiete: przekierowania,
// cookies, Basic auth, PSK, certyfikaty klienta, ALPN (firmware ich nie uzywa).
#include "kalk/http.h"

#include <cerrno>
#include <cstring>
#include <cstdlib>
#include <cctype>
#include <new>
#include <unistd.h>
#include <fcntl.h>

#include "esp_log.h"
#include "esp_heap_caps.h"
#include "lwip/sockets.h"
#include "lwip/netdb.h"
#include "mbedtls/ssl.h"
#include "mbedtls/ctr_drbg.h"
#include "mbedtls/entropy.h"
#include "mbedtls/error.h"
#include "mbedtls/x509_crt.h"
#include "mbedtls/net_sockets.h"

static const char* TAG = "kalk_http";

#ifndef MBEDTLS_ERR_NET_CONN_RESET
#define MBEDTLS_ERR_NET_CONN_RESET -0x0050
#endif
#ifndef MBEDTLS_ERR_NET_SEND_FAILED
#define MBEDTLS_ERR_NET_SEND_FAILED -0x004E
#endif
#ifndef MBEDTLS_ERR_NET_RECV_FAILED
#define MBEDTLS_ERR_NET_RECV_FAILED -0x004C
#endif
#ifndef MBEDTLS_ERR_NET_INVALID_CONTEXT
#define MBEDTLS_ERR_NET_INVALID_CONTEXT -0x0045
#endif

#define WIFI_CLIENT_DEF_CONN_TIMEOUT_MS (3000)
#define WIFI_CLIENT_MAX_WRITE_RETRY     (10)
#define WIFI_CLIENT_SELECT_TIMEOUT_US   (1000000)

// ====================================================================================
// WiFiClient (NetworkClient + NetworkClientRxBuffer)
// ====================================================================================
WiFiClient::WiFiClient() : _timeout(WIFI_CLIENT_DEF_CONN_TIMEOUT_MS) {}

WiFiClient::~WiFiClient() {
  if (_fd >= 0) {
    ::close(_fd);
    _fd = -1;
  }
  free(_rxBuf);
}

void WiFiClient::_rxReset() {
  free(_rxBuf);
  _rxBuf = nullptr;
  _rxPos = _rxFill = 0;
  _rxFailed = false;
}

size_t WiFiClient::_rxRAvailable() {
  if (_fd < 0) return 0;
  int count = -1;
  int res = lwip_ioctl(_fd, FIONREAD, &count);
  if (res < 0 || count < 0) {
    _rxFailed = true;
    return 0;
  }
  return (size_t)count;
}

size_t WiFiClient::_rxFillBuffer() {
  if (!_rxBuf) {
    _rxBuf = (uint8_t*)malloc(_rxSize);
    if (!_rxBuf) {
      ESP_LOGE(TAG, "Not enough memory to allocate buffer");
      _rxFailed = true;
      return 0;
    }
  }
  if (_rxFill && _rxPos == _rxFill) {
    _rxFill = 0;
    _rxPos = 0;
  }
  if (_rxSize <= _rxFill || !_rxRAvailable()) return 0;
  int res = recv(_fd, _rxBuf + _rxFill, _rxSize - _rxFill, MSG_DONTWAIT);
  if (res < 0) {
    if (errno != EWOULDBLOCK) _rxFailed = true;
    return 0;
  }
  _rxFill += (size_t)res;
  return (size_t)res;
}

int WiFiClient::_rxRead(uint8_t* dst, size_t len) {
  if (!dst || !len || (_rxPos == _rxFill && !_rxFillBuffer())) return _rxFailed ? -1 : 0;
  size_t a = _rxFill - _rxPos;
  if (len <= a || ((len - a) <= (_rxSize - _rxFill) && _rxFillBuffer() >= (len - a))) {
    memcpy(dst, _rxBuf + _rxPos, len);
    _rxPos += len;
    return (int)len;
  }
  size_t left = len;
  size_t toRead = a;
  uint8_t* buf = dst;
  memcpy(buf, _rxBuf + _rxPos, toRead);
  _rxPos += toRead;
  left -= toRead;
  buf += toRead;
  while (left) {
    if (!_rxFillBuffer()) return (int)(len - left);
    a = _rxFill - _rxPos;
    toRead = (a > left) ? left : a;
    memcpy(buf, _rxBuf + _rxPos, toRead);
    _rxPos += toRead;
    left -= toRead;
    buf += toRead;
  }
  return (int)len;
}

void WiFiClient::stop() {
  if (_fd >= 0) {
    ::close(_fd);
    _fd = -1;
  }
  _rxReset();
  _connected = false;
  _readEOF = false;
  _lastReadTimeout = 0;
  _lastWriteTimeout = 0;
}

int WiFiClient::connect(IPAddress ip, uint16_t port, int32_t timeout_ms) {
  _timeout = timeout_ms;
  if (_fd >= 0) stop();   // Arduino: nowy uchwyt zastepuje stary (shared_ptr zamyka)
  struct sockaddr_in serveraddr;
  memset(&serveraddr, 0, sizeof(serveraddr));
  int sockfd = socket(AF_INET, SOCK_STREAM, 0);
  if (sockfd < 0) {
    ESP_LOGE(TAG, "socket: %d", errno);
    return 0;
  }
  serveraddr.sin_family = AF_INET;
  serveraddr.sin_addr.s_addr = (uint32_t)ip;
  serveraddr.sin_port = htons(port);
  fcntl(sockfd, F_SETFL, fcntl(sockfd, F_GETFL, 0) | O_NONBLOCK);

  fd_set fdset;
  struct timeval tv;
  FD_ZERO(&fdset);
  FD_SET(sockfd, &fdset);
  tv.tv_sec = _timeout / 1000;
  tv.tv_usec = (_timeout % 1000) * 1000;

  int res = lwip_connect(sockfd, (struct sockaddr*)&serveraddr, sizeof(serveraddr));
  if (res < 0 && errno != EINPROGRESS) {
    ESP_LOGE(TAG, "connect on fd %d, errno: %d", sockfd, errno);
    ::close(sockfd);
    return 0;
  }
  res = select(sockfd + 1, nullptr, &fdset, nullptr, _timeout < 0 ? nullptr : &tv);
  if (res <= 0) {
    if (res < 0) ESP_LOGE(TAG, "select on fd %d, errno: %d", sockfd, errno);
    else ESP_LOGI(TAG, "select returned due to timeout %d ms for fd %d", _timeout, sockfd);
    ::close(sockfd);
    return 0;
  }
  int sockerr = 0;
  socklen_t len = (socklen_t)sizeof(int);
  res = getsockopt(sockfd, SOL_SOCKET, SO_ERROR, &sockerr, &len);
  if (res < 0 || sockerr != 0) {
    ESP_LOGE(TAG, "socket error on fd %d: %d", sockfd, res < 0 ? errno : sockerr);
    ::close(sockfd);
    return 0;
  }
  if (setsockopt(sockfd, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof(tv)) < 0 ||
      setsockopt(sockfd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv)) < 0) {
    ESP_LOGE(TAG, "setsockopt timeo failed");
    ::close(sockfd);   // Arduino tu gniazdo "wyciekalo"; zamykamy
    return 0;
  }
  fcntl(sockfd, F_SETFL, fcntl(sockfd, F_GETFL, 0) & (~O_NONBLOCK));
  _fd = sockfd;
  _rxReset();
  _connected = true;
  _readEOF = false;
  return 1;
}

int WiFiClient::connect(const char* host, uint16_t port, int32_t timeout_ms) {
  IPAddress srv((uint32_t)0);
  if (WiFi.hostByName(host, srv) != 1) return 0;
  return connect(srv, port, timeout_ms);
}

int WiFiClient::setNoDelay(bool nodelay) {
  if (_fd < 0) return -1;
  int flag = nodelay;
  return setsockopt(_fd, IPPROTO_TCP, TCP_NODELAY, &flag, sizeof(int));
}

size_t WiFiClient::write(const uint8_t* buf, size_t size) {
  int retry = WIFI_CLIENT_MAX_WRITE_RETRY;
  size_t totalBytesSent = 0;
  size_t bytesRemaining = size;
  if (!_connected || _fd < 0) return 0;
  while (retry) {
    fd_set set;
    struct timeval tv;
    FD_ZERO(&set);
    FD_SET(_fd, &set);
    tv.tv_sec = 0;
    tv.tv_usec = WIFI_CLIENT_SELECT_TIMEOUT_US;
    retry--;
    if (_lastWriteTimeout != _timeout) {
      struct timeval to;
      to.tv_sec = _timeout / 1000;
      to.tv_usec = (_timeout % 1000) * 1000;
      if (setsockopt(_fd, SOL_SOCKET, SO_SNDTIMEO, &to, sizeof(to)) >= 0) _lastWriteTimeout = _timeout;
    }
    if (select(_fd + 1, nullptr, &set, nullptr, &tv) < 0) return 0;
    if (FD_ISSET(_fd, &set)) {
      int res = send(_fd, (const void*)buf, bytesRemaining, MSG_DONTWAIT);
      if (res > 0) {
        totalBytesSent += (size_t)res;
        if (totalBytesSent >= size) {
          retry = 0;
        } else {
          buf += res;
          bytesRemaining -= (size_t)res;
          retry = WIFI_CLIENT_MAX_WRITE_RETRY;
        }
      } else if (res < 0) {
        ESP_LOGE(TAG, "fail on fd %d, errno: %d", _fd, errno);
        if (errno != EAGAIN) {
          stop();
          retry = 0;
        }
      }
    }
  }
  return totalBytesSent;
}

int WiFiClient::read(uint8_t* buf, size_t size) {
  if (_lastReadTimeout != _timeout && _fd >= 0) {
    struct timeval to;
    to.tv_sec = _timeout / 1000;
    to.tv_usec = (_timeout % 1000) * 1000;
    if (setsockopt(_fd, SOL_SOCKET, SO_RCVTIMEO, &to, sizeof(to)) >= 0) _lastReadTimeout = _timeout;
  }
  int res = -1;
  if (_fd >= 0) {
    res = _rxRead(buf, size);
    if (_rxFailed) {
      ESP_LOGE(TAG, "fail on fd %d, errno: %d", _fd, errno);
      stop();
    }
  }
  return res;
}

int WiFiClient::read() {
  uint8_t data = 0;
  int res = read(&data, 1);
  if (res < 0) return res;
  if (res == 0) return -1;
  return data;
}

int WiFiClient::peek() {
  int res = -1;
  if (_fd >= 0) {
    if (_rxPos == _rxFill && !_rxFillBuffer()) {
      res = -1;
    } else {
      res = _rxBuf[_rxPos];
    }
    if (_rxFailed) stop();
  }
  return res;
}

int WiFiClient::available() {
  if (_fd < 0) return 0;
  int res = (int)(_rxFill - _rxPos + _rxRAvailable());
  if (_rxFailed) {
    ESP_LOGE(TAG, "fail on fd %d, errno: %d", _fd, errno);
    stop();
  }
  return res;
}

void WiFiClient::clear() {
  if (_fd < 0) return;
  if (_rxRAvailable()) {
    _rxPos = _rxFill;
    while (_rxFillBuffer()) _rxPos = _rxFill;
  }
  _rxPos = 0;
  _rxFill = 0;
}

uint8_t WiFiClient::connected() {
  if (_fd == -1 && _connected) stop();
  if (_connected) {
    if (_readEOF) return (_rxFill - _rxPos) ? 1 : 0;
    uint8_t dummy;
    int res = recv(_fd, &dummy, 1, MSG_DONTWAIT | MSG_PEEK);
    if (res < 0) {
      switch (errno) {
        case EWOULDBLOCK:
        case ENOENT:
          _connected = true;
          break;
        case ENOTCONN:
        case EPIPE:
        case ECONNRESET:
        case ECONNREFUSED:
        case ECONNABORTED:
          _connected = false;
          break;
        default:
          _connected = true;
          break;
      }
    } else if (res == 0) {
      _readEOF = true;
      return (_rxFill - _rxPos) ? 1 : 0;
    } else {
      _connected = true;
    }
  }
  return _connected;
}

int WiFiClient::fd() const { return _fd; }

size_t WiFiClient::readBytes(char* buffer, size_t length) {
  size_t left = length, sofar = 0;
  uint32_t last = millis();
  while (left) {
    int r = read((uint8_t*)buffer + sofar, left);
    if (r < 0) break;   // blad (TLS: rowniez "brak danych")
    if (r > 0) {
      left -= (size_t)r;
      sofar += (size_t)r;
      last = millis();
    } else {
      if (millis() - last >= getTimeout()) {
        ESP_LOGW(TAG, "Timeout waiting for data on fd %d", fd());
        break;
      }
      delay(2);
    }
  }
  return sofar;
}

// Stream::timedRead — roznica: zamiast czystego busy-loopa oddaje procesor
// (delay(1)), zeby przy dlugim tcpTimeout nie zaglodzic IDLE (task WDT).
int WiFiClient::timedRead() {
  const uint32_t start = millis();
  do {
    int c = read();
    if (c >= 0) return c;
    if (millis() - start >= _streamTimeout) break;
    delay(1);
  } while (true);
  return -1;
}

String WiFiClient::readStringUntil(char terminator) {
  String ret;
  int c = timedRead();
  while (c >= 0 && c != terminator) {
    ret += (char)c;
    c = timedRead();
  }
  return ret;
}

String WiFiClient::readString() {
  String ret;
  int c = timedRead();
  while (c >= 0) {
    ret += (char)c;
    c = timedRead();
  }
  return ret;
}

// ====================================================================================
// ssl_client (mbedTLS na gniezdzie lwIP)
// ====================================================================================
struct KalkSslCtx {
  int socket = -1;
  KalkTransport* tp = nullptr;   // transport alternatywny (tunel BLE) zamiast gniazda
  bool inited = false;
  mbedtls_ssl_context ssl_ctx;
  mbedtls_ssl_config ssl_conf;
  mbedtls_ctr_drbg_context drbg_ctx;
  mbedtls_entropy_context entropy_ctx;
  mbedtls_x509_crt ca_cert;
  unsigned long socket_timeout = 0;
  unsigned long handshake_timeout = 120000;
  int last_error = 0;
  int peek_buf = -1;
  bool verify_required = false;
};

static int sslHandleError(int err, const char* function, int line) {
  if (err == MBEDTLS_ERR_SSL_PEER_CLOSE_NOTIFY) return err;
  char buf[100];
  mbedtls_strerror(err, buf, sizeof(buf));
  ESP_LOGE(TAG, "[%s():%d]: (%d) %s", function, line, err, buf);
  return err;
}
#define SSL_HANDLE_ERROR(e) sslHandleError((e), __FUNCTION__, __LINE__)

static void sslInitContexts(KalkSslCtx* c) {
  mbedtls_ssl_init(&c->ssl_ctx);
  mbedtls_ssl_config_init(&c->ssl_conf);
  mbedtls_ctr_drbg_init(&c->drbg_ctx);
  mbedtls_entropy_init(&c->entropy_ctx);
  mbedtls_x509_crt_init(&c->ca_cert);
  c->inited = true;
}

// stop_ssl_socket: zamyka gniazdo, zwalnia mbedTLS; zostawia timeouty i last_error.
static void sslStop(KalkSslCtx* c) {
  if (c->socket >= 0) {
    lwip_close(c->socket);
    c->socket = -1;
  }
  if (c->tp) {
    c->tp->close();   // zwalnia obiekt transportu
    c->tp = nullptr;
  }
  if (c->inited) {
    mbedtls_x509_crt_free(&c->ca_cert);
    mbedtls_ssl_free(&c->ssl_ctx);
    mbedtls_ssl_config_free(&c->ssl_conf);
    mbedtls_ctr_drbg_free(&c->drbg_ctx);
    mbedtls_entropy_free(&c->entropy_ctx);
    c->inited = false;
  }
  c->peek_buf = -1;
}

// BIO jak mbedtls_net_send/recv (gniazdo nieblokujace -> WANT_READ/WRITE).
static int sslBioSend(void* ctx, const unsigned char* buf, size_t len) {
  const int fd = *(const int*)ctx;
  if (fd < 0) return MBEDTLS_ERR_NET_INVALID_CONTEXT;
  int ret = lwip_send(fd, buf, len, 0);
  if (ret < 0) {
    const int e = errno;
    if (e == EAGAIN || e == EWOULDBLOCK || e == EINTR) return MBEDTLS_ERR_SSL_WANT_WRITE;
    if (e == EPIPE || e == ECONNRESET) return MBEDTLS_ERR_NET_CONN_RESET;
    return MBEDTLS_ERR_NET_SEND_FAILED;
  }
  return ret;
}

static int sslBioRecv(void* ctx, unsigned char* buf, size_t len) {
  const int fd = *(const int*)ctx;
  if (fd < 0) return MBEDTLS_ERR_NET_INVALID_CONTEXT;
  int ret = lwip_recv(fd, buf, len, 0);
  if (ret < 0) {
    const int e = errno;
    if (e == EAGAIN || e == EWOULDBLOCK || e == EINTR) return MBEDTLS_ERR_SSL_WANT_READ;
    if (e == EPIPE || e == ECONNRESET) return MBEDTLS_ERR_NET_CONN_RESET;
    return MBEDTLS_ERR_NET_RECV_FAILED;
  }
  return ret;   // 0 = EOF -> mbedTLS: MBEDTLS_ERR_SSL_CONN_EOF
}

// BIO nad KalkTransport (tunel BLE): te same kody co gniazdo nieblokujace.
static int sslTpSend(void* ctx, const unsigned char* buf, size_t len) {
  KalkTransport* tp = static_cast<KalkSslCtx*>(ctx)->tp;
  if (!tp) return MBEDTLS_ERR_NET_INVALID_CONTEXT;
  const int r = tp->send(buf, len);
  if (r > 0) return r;
  if (r == 0) return MBEDTLS_ERR_SSL_WANT_WRITE;
  return MBEDTLS_ERR_NET_CONN_RESET;
}

static int sslTpRecv(void* ctx, unsigned char* buf, size_t len) {
  KalkTransport* tp = static_cast<KalkSslCtx*>(ctx)->tp;
  if (!tp) return MBEDTLS_ERR_NET_INVALID_CONTEXT;
  const int r = tp->recv(buf, len);
  if (r > 0) return r;
  if (r == 0) return MBEDTLS_ERR_SSL_WANT_READ;
  if (r == -1) return 0;   // FIN -> MBEDTLS_ERR_SSL_CONN_EOF
  return MBEDTLS_ERR_NET_CONN_RESET;
}

static int sslStart(KalkSslCtx* c, IPAddress ip, uint16_t port, const char* hostname, int timeout, const char* rootCA,
                    bool insecure, KalkTransport* tp) {
  static const char* pers = "esp32-tls";
  int ret;
  int enable = 1;
  if (rootCA == nullptr && !insecure) {
    if (tp) tp->close();
    return -1;
  }

  if (c->inited || c->socket >= 0 || c->tp) sslStop(c);
  sslInitContexts(c);

  if (tp) {
    // Tunel: polaczenie TCP robi telefon (tun.open), DNS tez.
    if (timeout <= 0) timeout = 30000;
    c->socket_timeout = (unsigned long)timeout;
    c->tp = tp;
    if (!tp->open(hostname, port, (uint32_t)timeout)) {
      ESP_LOGE(TAG, "transport: open %s:%u nieudany", hostname ? hostname : "?", (unsigned)port);
      return -1;   // tp zwalnia sslStop() (stop() wolajacego)
    }
  } else {

  c->socket = lwip_socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
  if (c->socket < 0) {
    ESP_LOGE(TAG, "ERROR opening socket");
    return c->socket;
  }
  fcntl(c->socket, F_SETFL, fcntl(c->socket, F_GETFL, 0) | O_NONBLOCK);
  struct sockaddr_in serv;
  memset(&serv, 0, sizeof(serv));
  serv.sin_family = AF_INET;
  serv.sin_addr.s_addr = (uint32_t)ip;
  serv.sin_port = htons(port);

  if (timeout <= 0) timeout = 30000;
  c->socket_timeout = (unsigned long)timeout;

  fd_set fdset;
  struct timeval tv;
  FD_ZERO(&fdset);
  FD_SET(c->socket, &fdset);
  tv.tv_sec = timeout / 1000;
  tv.tv_usec = (timeout % 1000) * 1000;

  int res = lwip_connect(c->socket, (struct sockaddr*)&serv, sizeof(serv));
  if (res < 0 && errno != EINPROGRESS) {
    ESP_LOGE(TAG, "connect on fd %d, errno: %d", c->socket, errno);
    lwip_close(c->socket);
    c->socket = -1;
    return -1;
  }
  res = select(c->socket + 1, nullptr, &fdset, nullptr, &tv);
  if (res < 0) {
    ESP_LOGE(TAG, "select on fd %d, errno: %d", c->socket, errno);
    lwip_close(c->socket);
    c->socket = -1;
    return -1;
  } else if (res == 0) {
    ESP_LOGI(TAG, "select returned due to timeout %d ms for fd %d", timeout, c->socket);
    lwip_close(c->socket);
    c->socket = -1;
    return -1;
  } else {
    int sockerr = 0;
    socklen_t len = (socklen_t)sizeof(int);
    res = getsockopt(c->socket, SOL_SOCKET, SO_ERROR, &sockerr, &len);
    if (res < 0 || sockerr != 0) {
      ESP_LOGE(TAG, "socket error on fd %d: %d", c->socket, res < 0 ? errno : sockerr);
      lwip_close(c->socket);
      c->socket = -1;
      return -1;
    }
  }
  // Gniazdo zostaje NIEBLOKUJACE (jak Arduino) — handshake/zapis/odczyt pollingiem.
  if (lwip_setsockopt(c->socket, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv)) < 0 ||
      lwip_setsockopt(c->socket, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof(tv)) < 0 ||
      lwip_setsockopt(c->socket, IPPROTO_TCP, TCP_NODELAY, &enable, sizeof(enable)) < 0 ||
      lwip_setsockopt(c->socket, SOL_SOCKET, SO_KEEPALIVE, &enable, sizeof(enable)) < 0) {
    ESP_LOGE(TAG, "LWIP Socket config failed");
    return -1;
  }
  }   // else (gniazdo lwIP)

  ret = mbedtls_ctr_drbg_seed(&c->drbg_ctx, mbedtls_entropy_func, &c->entropy_ctx, (const unsigned char*)pers, strlen(pers));
  if (ret < 0) return SSL_HANDLE_ERROR(ret);

  if ((ret = mbedtls_ssl_config_defaults(&c->ssl_conf, MBEDTLS_SSL_IS_CLIENT, MBEDTLS_SSL_TRANSPORT_STREAM,
                                         MBEDTLS_SSL_PRESET_DEFAULT)) != 0) {
    return SSL_HANDLE_ERROR(ret);
  }
  c->verify_required = !insecure;
  if (insecure) {
    mbedtls_ssl_conf_authmode(&c->ssl_conf, MBEDTLS_SSL_VERIFY_NONE);
    ESP_LOGW(TAG, "Skipping SSL Verification. INSECURE!");
  } else {
    mbedtls_ssl_conf_authmode(&c->ssl_conf, MBEDTLS_SSL_VERIFY_REQUIRED);
    ret = mbedtls_x509_crt_parse(&c->ca_cert, (const unsigned char*)rootCA, strlen(rootCA) + 1);
    mbedtls_ssl_conf_ca_chain(&c->ssl_conf, &c->ca_cert, nullptr);
    if (ret < 0) {
      mbedtls_x509_crt_free(&c->ca_cert);
      return SSL_HANDLE_ERROR(ret);
    }
  }
  char ipStr[16];
  if (!hostname) {
    snprintf(ipStr, sizeof(ipStr), "%s", ip.toString().c_str());
    hostname = ipStr;
  }
  if ((ret = mbedtls_ssl_set_hostname(&c->ssl_ctx, hostname)) != 0) return SSL_HANDLE_ERROR(ret);
  mbedtls_ssl_conf_rng(&c->ssl_conf, mbedtls_ctr_drbg_random, &c->drbg_ctx);
  if ((ret = mbedtls_ssl_setup(&c->ssl_ctx, &c->ssl_conf)) != 0) return SSL_HANDLE_ERROR(ret);
  if (c->tp) {
    mbedtls_ssl_set_bio(&c->ssl_ctx, c, sslTpSend, sslTpRecv, nullptr);
    return 0;
  }
  mbedtls_ssl_set_bio(&c->ssl_ctx, &c->socket, sslBioSend, sslBioRecv, nullptr);
  return c->socket;
}

// TODO(hw): zmierzyc czas handshake'u (polling co 2 ms jak Arduino) i zapas stosu
// taska solvePost (16 KB) przy pelnym handshake'u RSA/ECDHE na sprzecie; sprawdzic
// przerwanie przez shutdown(client.fd()) w trakcie handshake'u i odbioru (panic).
static int sslHandshake(KalkSslCtx* c) {
  int ret;
  const uint32_t t0 = millis();
  while ((ret = mbedtls_ssl_handshake(&c->ssl_ctx)) != 0) {
    if (ret != MBEDTLS_ERR_SSL_WANT_READ && ret != MBEDTLS_ERR_SSL_WANT_WRITE) return SSL_HANDLE_ERROR(ret);
    if ((millis() - t0) > c->handshake_timeout) return -1;
    delay(2);
  }
  // Przy VERIFY_REQUIRED zly certyfikat konczy juz handshake bledem
  // (MBEDTLS_ERR_X509_CERT_VERIFY_FAILED). Tu tylko zabezpieczenie; przy
  // setInsecure() flagi != 0 sa oczekiwane (Arduino: log i dalej).
  const uint32_t flags = mbedtls_ssl_get_verify_result(&c->ssl_ctx);
  if (flags != 0 && c->verify_required) {
    char buf[256];
    mbedtls_x509_crt_verify_info(buf, sizeof(buf), "  ! ", flags);
    ESP_LOGE(TAG, "Failed to verify peer certificate! %s", buf);
    return -1;
  }
  // CA nie jest juz potrzebne po handshake'u (jak Arduino) — zwolnij RAM.
  mbedtls_x509_crt_free(&c->ca_cert);
  return c->tp ? 0 : c->socket;
}

static int sslDataToRead(KalkSslCtx* c) {
  int ret = mbedtls_ssl_read(&c->ssl_ctx, nullptr, 0);
  int res = (int)mbedtls_ssl_get_bytes_avail(&c->ssl_ctx);
  if (ret != MBEDTLS_ERR_SSL_WANT_READ && ret != MBEDTLS_ERR_SSL_WANT_WRITE && ret < 0) return SSL_HANDLE_ERROR(ret);
  return res;
}

static int sslSend(KalkSslCtx* c, const uint8_t* data, size_t len) {
  if (len == 0) return 0;
  static constexpr size_t kMaxChunk = 4096;
  uint32_t lastProgress = millis();
  size_t sent = 0;
  while (sent < len) {
    size_t toSend = len - sent;
    if (toSend > kMaxChunk) toSend = kMaxChunk;
    int ret = mbedtls_ssl_write(&c->ssl_ctx, data + sent, toSend);
    if (ret > 0) {
      sent += (size_t)ret;
      lastProgress = millis();
      continue;
    }
    if ((millis() - lastProgress) > c->socket_timeout) return -1;
    if (ret != MBEDTLS_ERR_SSL_WANT_READ && ret != MBEDTLS_ERR_SSL_WANT_WRITE && ret < 0) return SSL_HANDLE_ERROR(ret);
    delay(2);
  }
  return (int)sent;
}

// ====================================================================================
// Transport alternatywny (hooki modulu BLE)
// ====================================================================================
static const KalkTransportHooks* s_tpHooks = nullptr;

void kalkSetTransportHooks(const KalkTransportHooks* hooks) { s_tpHooks = hooks; }

bool kalkTransportActive() { return s_tpHooks && s_tpHooks->active && s_tpHooks->active(); }

bool kalkNetReady() { return WiFi.status() == WL_CONNECTED || kalkTransportActive(); }

// ====================================================================================
// WiFiClientSecure (NetworkClientSecure)
// ====================================================================================
WiFiClientSecure::WiFiClientSecure() {
  _connected = false;
  _timeout = 30000;   // jak ssl_client
  _ssl = new (std::nothrow) KalkSslCtx();
  if (!_ssl) ESP_LOGE(TAG, "brak pamieci na kontekst TLS");
}

WiFiClientSecure::~WiFiClientSecure() {
  if (_ssl) {
    sslStop(_ssl);
    delete _ssl;
    _ssl = nullptr;
  }
}

void WiFiClientSecure::stop() {
  if (_ssl) {
    sslStop(_ssl);
    _ssl->peek_buf = -1;
  }
  _connected = false;
  _lastReadTimeout = 0;
  _lastWriteTimeout = 0;
}

int WiFiClientSecure::connect(IPAddress ip, uint16_t port, int32_t timeout_ms) {
  _timeout = timeout_ms;
  return _connectSsl(ip, port, nullptr);
}

int WiFiClientSecure::connect(const char* host, uint16_t port, int32_t timeout_ms) {
  _timeout = timeout_ms;
  if (KalkTransport* tp = (kalkTransportActive() && s_tpHooks && s_tpHooks->create) ? s_tpHooks->create(host, port) : nullptr) {
    return _connectSsl(IPAddress(), port, host, tp);   // tunel: bez DNS po stronie kalkulatora
  }
  IPAddress address;
  if (WiFi.hostByName(host, address) != 1) return 0;   // last_error bez zmian (jak Arduino)
  return _connectSsl(address, port, host);
}

int WiFiClientSecure::_connectSsl(IPAddress ip, uint16_t port, const char* host, KalkTransport* tp) {
  if (!_ssl) {
    if (tp) tp->close();
    return 0;
  }
  int ret = sslStart(_ssl, ip, port, host, _timeout, _CA_cert, _use_insecure, tp);
  if (ret >= 0) ret = sslHandshake(_ssl);
  _ssl->last_error = ret;
  if (ret < 0) {
    ESP_LOGE(TAG, "start_ssl_client: connect failed: %d", ret);
    stop();
    return 0;
  }
  _connected = true;
  return 1;
}

int WiFiClientSecure::peek() {
  if (!_ssl) return -1;
  if (_ssl->peek_buf >= 0) return _ssl->peek_buf;
  _ssl->peek_buf = timedRead();
  return _ssl->peek_buf;
}

int WiFiClientSecure::read() {
  uint8_t data = 0xFF;
  int res = read(&data, 1);
  return res < 0 ? res : data;
}

size_t WiFiClientSecure::write(const uint8_t* buf, size_t size) {
  if (!_connected || !_ssl) return 0;
  if (size == 0) return 0;
  if (_lastWriteTimeout != _timeout && _ssl->socket >= 0) {
    struct timeval tv;
    tv.tv_sec = _timeout / 1000;
    tv.tv_usec = (_timeout % 1000) * 1000;
    if (lwip_setsockopt(_ssl->socket, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof(tv)) >= 0) _lastWriteTimeout = _timeout;
  }
  int res = sslSend(_ssl, buf, size);
  if (res < 0) {
    ESP_LOGE(TAG, "Closing connection on failed write (%u B)", (unsigned)size);
    stop();
    res = 0;
  }
  return (size_t)res;
}

int WiFiClientSecure::read(uint8_t* buf, size_t size) {
  if (!_ssl) return -1;
  if (_lastReadTimeout != _timeout && _ssl->socket >= 0) {
    struct timeval tv;
    tv.tv_sec = _timeout / 1000;
    tv.tv_usec = (_timeout % 1000) * 1000;
    if (lwip_setsockopt(_ssl->socket, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv)) >= 0) _lastReadTimeout = _timeout;
  }
  int peeked = 0;
  int avail = available();
  if ((!buf && size) || avail <= 0) return -1;
  if (!size) return 0;
  if (_ssl->peek_buf >= 0) {
    buf[0] = (uint8_t)_ssl->peek_buf;
    _ssl->peek_buf = -1;
    size--;
    avail--;
    if (!size || !avail) return 1;
    buf++;
    peeked = 1;
  }
  int res = mbedtls_ssl_read(&_ssl->ssl_ctx, buf, size);
  if (res < 0) {
    ESP_LOGE(TAG, "Closing connection on failed read");
    stop();
    return peeked ? peeked : res;
  }
  return res + peeked;
}

int WiFiClientSecure::available() {
  if (!_ssl) return 0;
  int peeked = (_ssl->peek_buf >= 0);
  if (!_connected) return peeked;
  int res = sslDataToRead(_ssl);
  if (res < 0) {
    if (res != MBEDTLS_ERR_SSL_PEER_CLOSE_NOTIFY) ESP_LOGE(TAG, "Closing connection on failed available check");
    stop();
    return peeked;
  }
  return res + peeked;
}

uint8_t WiFiClientSecure::connected() {
  if (_connected) {
    uint8_t dummy = 0;
    read(&dummy, 0);
  }
  return _connected;
}

int WiFiClientSecure::fd() const { return _ssl ? _ssl->socket : -1; }

const char* WiFiClientSecure::transportHeaders() const {
  return (_ssl && _ssl->tp) ? _ssl->tp->extraHeaders() : nullptr;
}

int WiFiClientSecure::lastError(char* buf, const size_t size) {
  int err = _ssl ? _ssl->last_error : 0;
  if (buf && size) mbedtls_strerror(err, buf, size);
  return err;
}

void WiFiClientSecure::setCACert(const char* rootCA) {
  _CA_cert = rootCA;
  _use_insecure = false;
}

void WiFiClientSecure::setInsecure() {
  _CA_cert = nullptr;
  _use_insecure = true;
}

void WiFiClientSecure::setHandshakeTimeout(unsigned long handshake_timeout_s) {
  if (_ssl) _ssl->handshake_timeout = handshake_timeout_s * 1000;
}

// ====================================================================================
// HTTPClient
// ====================================================================================
HTTPClient::~HTTPClient() {
  if (_client) _client->stop();
  _currentHeaders.clear();
}

void HTTPClient::clear() {
  _returnCode = 0;
  _size = -1;
  _headers = "";
}

static bool parsePort(const String& s, uint16_t& out) {
  if (s.length() == 0) return false;
  for (unsigned i = 0; i < s.length(); i++)
    if (!isdigit((unsigned char)s[i])) return false;
  long v = s.toInt();
  if (v < 0 || v > 65535) return false;
  out = (uint16_t)v;
  return true;
}

bool HTTPClient::begin(WiFiClient& client, String url) {
  _client = &client;
  int index = url.indexOf(':');
  if (index < 0) return false;
  String protocol = url.substring(0, (unsigned)index);
  if (protocol != "http" && protocol != "https") return false;
  _port = (protocol == "https" ? 443 : 80);
  _secure = (protocol == "https");

  // beginInternal()
  _protocol = protocol;
  url.remove(0, (unsigned)(index + 3));
  index = url.indexOf('/');
  if (index == -1) {
    index = (int)url.length();
    url += '/';
  }
  String host = url.substring(0, (unsigned)index);
  url.remove(0, (unsigned)index);
  index = host.indexOf('@');
  if (index >= 0) host.remove(0, (unsigned)(index + 1));   // Basic auth nieobslugiwane (nieuzywane)
  String theHost;
  index = host.indexOf(':');
  if (index >= 0) {
    theHost = host.substring(0, (unsigned)index);
    uint16_t p = 0;
    if (!parsePort(host.substring((unsigned)index + 1), p)) return false;
    _port = p;
  } else {
    theHost = host;
  }
  if (_host != theHost && connected()) {
    _canReuse = false;
    disconnect(true);
  }
  _host = theHost;
  _uri = url;
  return true;
}

bool HTTPClient::begin(WiFiClient& client, String host, uint16_t port, String uri, bool https) {
  _client = &client;
  clear();
  _host = host;
  _port = port;
  _uri = uri;
  _protocol = (https ? "https" : "http");
  _secure = https;
  return true;
}

void HTTPClient::end() {
  disconnect(false);
  clear();
}

void HTTPClient::disconnect(bool preserveClient) {
  if (connected()) {
    if (_client->available() > 0) _client->clear();
    if (_reuse && _canReuse) {
      // polaczenie zostaje (keep-alive)
    } else {
      _client->stop();
      if (!preserveClient) _client = nullptr;
    }
  }
}

bool HTTPClient::connected() {
  if (_client) return (_client->available() > 0) || _client->connected();
  return false;
}

void HTTPClient::setReuse(bool reuse) { _reuse = reuse; }

void HTTPClient::setTimeout(uint16_t timeout) {
  _tcpTimeout = timeout;
  if (connected()) _client->setTimeout(timeout);
}

void HTTPClient::useHTTP10(bool useHTTP10) {
  _useHTTP10 = useHTTP10;
  _reuse = !useHTTP10;
}

int HTTPClient::GET() { return sendRequest("GET"); }
int HTTPClient::POST(uint8_t* payload, size_t size) { return sendRequest("POST", payload, size); }
int HTTPClient::POST(const String& payload) { return POST((uint8_t*)payload.c_str(), payload.length()); }
int HTTPClient::PUT(uint8_t* payload, size_t size) { return sendRequest("PUT", payload, size); }
int HTTPClient::PUT(const String& payload) { return PUT((uint8_t*)payload.c_str(), payload.length()); }
int HTTPClient::PATCH(uint8_t* payload, size_t size) { return sendRequest("PATCH", payload, size); }
int HTTPClient::PATCH(const String& payload) { return PATCH((uint8_t*)payload.c_str(), payload.length()); }

int HTTPClient::sendRequest(const char* type, const String& payload) {
  return sendRequest(type, (uint8_t*)payload.c_str(), payload.length());
}

int HTTPClient::sendRequest(const char* type, uint8_t* payload, size_t size) {
  for (size_t i = 0; i < _currentHeaders.size(); ++i) _currentHeaders[i].value = String();

  if (!connect()) return returnError(HTTPC_ERROR_CONNECTION_REFUSED);
  if (payload && size > 0) addHeader("Content-Length", String((unsigned)size));
  if (!sendHeader(type)) return returnError(HTTPC_ERROR_SEND_HEADER_FAILED);

  if (payload && size > 0) {
    size_t sent_bytes = 0;
    while (sent_bytes < size) {
      size_t sent = _client->write(&payload[sent_bytes], size - sent_bytes);
      if (sent == 0) {
        ESP_LOGW(TAG, "Failed to send chunk! Lets wait a bit");
        delay(100);
        sent = _client->write(&payload[sent_bytes], size - sent_bytes);
        if (sent == 0) {
          ESP_LOGE(TAG, "Failed to send chunk!");
          break;
        }
      }
      sent_bytes += sent;
    }
    if (sent_bytes != size) return returnError(HTTPC_ERROR_SEND_PAYLOAD_FAILED);
  }
  int code = handleHeaderResponse();
  return returnError(code);
}

int HTTPClient::getSize() { return _size; }

WiFiClient& HTTPClient::getStream() {
  if (connected()) return *_client;
  static WiFiClient empty;
  return empty;
}

WiFiClient* HTTPClient::getStreamPtr() {
  if (connected()) return _client;
  return nullptr;
}

String HTTPClient::getString() {
  if (_size > 0 || _size == -1) {
    String s;
    if (_size > 0) {
      // StreamString::reserve() w Arduino zwraca false przy braku pamieci;
      // std::string bez wyjatkow by abortowal — sprawdz zawczasu.
      if (heap_caps_get_largest_free_block(MALLOC_CAP_8BIT) < (size_t)_size + 1) {
        ESP_LOGD(TAG, "not enough memory to reserve a string! need: %d", _size + 1);
        return String();
      }
      s.reserve((unsigned)_size + 1);
    }
    writeToString(s);
    return s;
  }
  return String();
}

String HTTPClient::errorToString(int error) {
  switch (error) {
    case HTTPC_ERROR_CONNECTION_REFUSED: return String("connection refused");
    case HTTPC_ERROR_SEND_HEADER_FAILED: return String("send header failed");
    case HTTPC_ERROR_SEND_PAYLOAD_FAILED: return String("send payload failed");
    case HTTPC_ERROR_NOT_CONNECTED: return String("not connected");
    case HTTPC_ERROR_CONNECTION_LOST: return String("connection lost");
    case HTTPC_ERROR_NO_STREAM: return String("no stream");
    case HTTPC_ERROR_NO_HTTP_SERVER: return String("no HTTP server");
    case HTTPC_ERROR_TOO_LESS_RAM: return String("too less ram");
    case HTTPC_ERROR_ENCODING: return String("Transfer-Encoding not supported");
    case HTTPC_ERROR_STREAM_WRITE: return String("Stream write error");
    case HTTPC_ERROR_READ_TIMEOUT: return String("read Timeout");
    default: return String();
  }
}

void HTTPClient::addHeader(const String& name, const String& value, bool first, bool replace) {
  if (name.equalsIgnoreCase("Connection") || name.equalsIgnoreCase("User-Agent") ||
      name.equalsIgnoreCase("Accept-Encoding") || name.equalsIgnoreCase("Host")) {
    return;   // naglowki ustawiane przez klienta
  }
  String headerLine = name;
  headerLine += ": ";
  if (replace) {
    int start = _headers.indexOf(headerLine);
    if (start != -1 && (start == 0 || _headers[(unsigned)start - 1] == '\n')) {
      int end = _headers.indexOf('\n', (unsigned)start);
      _headers = _headers.substring(0, (unsigned)start) + _headers.substring((unsigned)end + 1);
    }
  }
  headerLine += value;
  headerLine += "\r\n";
  if (first) _headers = headerLine + _headers;
  else _headers += headerLine;
}

void HTTPClient::collectHeaders(const char* headerKeys[], const size_t headerKeysCount) {
  _currentHeaders.clear();
  _currentHeaders.resize(headerKeysCount);
  for (size_t i = 0; i < headerKeysCount; i++) _currentHeaders[i].key = headerKeys[i];
}

String HTTPClient::header(const char* name) {
  for (size_t i = 0; i < _currentHeaders.size(); ++i)
    if (_currentHeaders[i].key.equalsIgnoreCase(name)) return _currentHeaders[i].value;
  return String();
}

String HTTPClient::header(size_t i) { return i < _currentHeaders.size() ? _currentHeaders[i].value : String(); }
String HTTPClient::headerName(size_t i) { return i < _currentHeaders.size() ? _currentHeaders[i].key : String(); }
int HTTPClient::headers() { return (int)_currentHeaders.size(); }

bool HTTPClient::hasHeader(const char* name) {
  for (size_t i = 0; i < _currentHeaders.size(); ++i)
    if (_currentHeaders[i].key.equalsIgnoreCase(name) && _currentHeaders[i].value.length() > 0) return true;
  return false;
}

bool HTTPClient::connect() {
  if (connected()) {
    if (_reuse) {
      while (_client->available() > 0) _client->read();
      return true;
    }
    // HTTP/1.0 / Connection: close — nie uzywaj starego gniazda.
    _client->stop();
  }
  if (!_client) return false;
  if (!_client->connect(_host.c_str(), _port, _connectTimeout)) return false;
  _client->setTimeout(_tcpTimeout);   // Stream timeout (readStringUntil/readBytes)
  return connected();
}

bool HTTPClient::sendHeader(const char* type) {
  if (!connected()) return false;
  String header = String(type) + " " + _uri + " HTTP/1.";
  header += _useHTTP10 ? "0" : "1";
  header += "\r\nHost: ";
  header += _host;
  if (_port != 80 && _port != 443) {
    header += ':';
    header += String((unsigned)_port);
  }
  header += String("\r\nUser-Agent: ") + _userAgent + "\r\nConnection: ";
  header += _reuse ? "keep-alive" : "close";
  header += "\r\n";
  if (!_useHTTP10) header += String("Accept-Encoding: ") + _acceptEncoding + "\r\n";
  // KalkMate: naglowki transportu alternatywnego (x-transport: ble, x-relay-app).
  if (const char* th = _client->transportHeaders()) header += th;
  header += _headers + "\r\n";
  return _client->write((const uint8_t*)header.c_str(), header.length()) == header.length();
}

int HTTPClient::handleHeaderResponse() {
  if (!connected()) return HTTPC_ERROR_NOT_CONNECTED;
  _returnCode = 0;
  _size = -1;
  _canReuse = _reuse;
  String transferEncoding;
  _transferEncoding = HTTPC_TE_IDENTITY;
  uint32_t lastDataTime = millis();
  bool firstLine = true;

  while (connected()) {
    int len = _client->available();
    if (len > 0) {
      String headerLine = _client->readStringUntil('\n');
      headerLine.trim();
      lastDataTime = millis();
      if (firstLine) {
        firstLine = false;
        if (_canReuse && headerLine.startsWith("HTTP/1.")) _canReuse = (headerLine[sizeof "HTTP/1." - 1] != '0');
        int codePos = headerLine.indexOf(' ') + 1;
        _returnCode = (int)headerLine.substring((unsigned)codePos, (unsigned)headerLine.indexOf(' ', (unsigned)codePos)).toInt();
      } else if (headerLine.indexOf(':')) {   // jak Arduino: -1 tez "prawda"
        String headerName = headerLine.substring(0, (unsigned)headerLine.indexOf(':'));
        String headerValue = headerLine.substring((unsigned)headerLine.indexOf(':') + 1);
        headerValue.trim();
        if (headerName.equalsIgnoreCase("Content-Length")) _size = (int)headerValue.toInt();
        if (_canReuse && headerName.equalsIgnoreCase("Connection")) {
          if (headerValue.indexOf("close") >= 0 && headerValue.indexOf("keep-alive") < 0) _canReuse = false;
        }
        if (headerName.equalsIgnoreCase("Transfer-Encoding")) transferEncoding = headerValue;
        if (headerName.equalsIgnoreCase("Location")) _location = headerValue;
        for (size_t i = 0; i < _currentHeaders.size(); ++i) {
          if (_currentHeaders[i].key.equalsIgnoreCase(headerName)) {
            _currentHeaders[i].value = headerValue;
            break;
          }
        }
      }
      if (headerLine == "") {
        if (transferEncoding.length() > 0) {
          if (transferEncoding.equalsIgnoreCase("chunked")) _transferEncoding = HTTPC_TE_CHUNKED;
          else if (transferEncoding.equalsIgnoreCase("identity")) _transferEncoding = HTTPC_TE_IDENTITY;
          else return HTTPC_ERROR_ENCODING;
        } else {
          _transferEncoding = HTTPC_TE_IDENTITY;
        }
        if (_returnCode) return _returnCode;
        return HTTPC_ERROR_NO_HTTP_SERVER;
      }
    } else {
      if ((millis() - lastDataTime) > _tcpTimeout) return HTTPC_ERROR_READ_TIMEOUT;
      delay(10);
    }
  }
  return HTTPC_ERROR_CONNECTION_LOST;
}

// writeToStream() z celem String (getString) — te same kody bledow.
int HTTPClient::writeToString(String& out) {
  if (!connected()) return returnError(HTTPC_ERROR_NOT_CONNECTED);
  int len = _size;
  int ret = 0;
  if (_transferEncoding == HTTPC_TE_IDENTITY) {
    ret = writeToStringDataBlock(out, len);
    if (ret < 0) return returnError(ret);
  } else if (_transferEncoding == HTTPC_TE_CHUNKED) {
    int size = 0;
    while (true) {
      if (!connected()) return returnError(HTTPC_ERROR_CONNECTION_LOST);
      String chunkHeader = _client->readStringUntil('\n');
      if (chunkHeader.length() == 0) return returnError(HTTPC_ERROR_READ_TIMEOUT);
      chunkHeader.trim();
      len = (int)(uint32_t)strtol(chunkHeader.c_str(), nullptr, 16);
      size += len;
      if (len > 0) {
        int r = writeToStringDataBlock(out, len);
        if (r < 0) return returnError(r);
        ret += r;
      } else {
        if (_size <= 0) _size = size;
        if (ret != _size) return returnError(HTTPC_ERROR_STREAM_WRITE);
        break;
      }
      char buf[2];
      size_t trailing = _client->readBytes((uint8_t*)buf, 2);
      if (trailing != 2 || buf[0] != '\r' || buf[1] != '\n') return returnError(HTTPC_ERROR_READ_TIMEOUT);
      delay(0);
    }
  } else {
    return returnError(HTTPC_ERROR_ENCODING);
  }
  disconnect(true);
  return ret;
}

int HTTPClient::writeToStringDataBlock(String& out, int size) {
  int buffSize = HTTP_TCP_RX_BUFFER_SIZE;
  int len = size;
  int bytesWritten = 0;
  if (len > 0 && len < buffSize) buffSize = len;
  uint8_t* buff = (uint8_t*)malloc((size_t)buffSize);
  if (!buff) {
    ESP_LOGW(TAG, "too less ram! need %d", buffSize);
    return HTTPC_ERROR_TOO_LESS_RAM;
  }
  uint32_t lastDataTime = millis();
  while (connected() && (len > 0 || len == -1)) {
    size_t sizeAvailable = (size_t)buffSize;
    if (len < 0) {
      int a = _client->available();
      sizeAvailable = a > 0 ? (size_t)a : 0;
    }
    if (sizeAvailable) {
      int readBytes = (int)sizeAvailable;
      if (len > 0 && readBytes > len) readBytes = len;
      if (readBytes > buffSize) readBytes = buffSize;
      if (readBytes == 0) break;
      int bytesRead = (int)_client->readBytes(buff, (size_t)readBytes);
      if (bytesRead == 0) {
        if ((millis() - lastDataTime) >= _tcpTimeout) {
          ESP_LOGW(TAG, "read timeout after %d bytes", bytesWritten);
          free(buff);
          return HTTPC_ERROR_READ_TIMEOUT;
        }
        delay(1);
        continue;
      }
      lastDataTime = millis();
      out.str().append((const char*)buff, (size_t)bytesRead);
      bytesWritten += bytesRead;
      if (len > 0) len -= bytesRead;
      delay(0);
    } else {
      if ((millis() - lastDataTime) >= _tcpTimeout) {
        ESP_LOGW(TAG, "read timeout after %d bytes", bytesWritten);
        free(buff);
        return HTTPC_ERROR_READ_TIMEOUT;
      }
      delay(1);
    }
  }
  free(buff);
  if (size > 0 && size != bytesWritten) return HTTPC_ERROR_STREAM_WRITE;
  return bytesWritten;
}

int HTTPClient::returnError(int error) {
  if (error < 0) {
    ESP_LOGW(TAG, "error(%d): %s", error, errorToString(error).c_str());
    if (connected()) _client->stop();
  }
  return error;
}
