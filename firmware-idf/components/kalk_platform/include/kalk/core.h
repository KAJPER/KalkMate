#pragma once
// ===========================================================================
// KalkMate — rdzen platformy na ESP-IDF (zamiennik tego, czego firmware
// uzywal z rdzenia Arduino). Celowo zachowuje SEMANTYKE wywolan Arduino
// (millis/delay/String/Serial/pinMode...), zeby logika ekranow i protokolow
// przeniesiona z ../src zachowywala sie identycznie — roznice zachowania to
// najczestsze zrodlo regresji przy migracji. Pod spodem: esp_timer,
// FreeRTOS, driver/gpio, esp_adc, usb_serial_jtag.
// ===========================================================================
#include <cstdint>
#include <cstddef>
#include <cstring>
#include <cstdio>
#include <cstdarg>
#include <cctype>
#include <string>
#include <type_traits>

#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "esp_random.h"

// ---- czas -------------------------------------------------------------------
uint32_t millis();
uint32_t micros();
void delay(uint32_t ms);
void delayMicroseconds(uint32_t us);
inline void yield() { taskYIELD(); }

// ---- GPIO / ADC ---------------------------------------------------------------
enum : uint8_t { INPUT = 0x01, OUTPUT = 0x03, INPUT_PULLUP = 0x05, INPUT_PULLDOWN = 0x09, OUTPUT_OPEN_DRAIN = 0x13 };
enum : uint8_t { LOW = 0, HIGH = 1 };
void pinMode(int pin, uint8_t mode);
void digitalWrite(int pin, uint8_t val);
int digitalRead(int pin);
// Odczyt napiecia (mV) z kalibracja eFuse; tylko piny ADC1 (np. GPIO3).
uint32_t analogReadMilliVolts(int pin);

// ---- pomocnicze (semantyka Arduino) --------------------------------------------
// Zwracamy WARTOSC (common_type), nie referencje — decltype(a<b?a:b) dla
// dwoch argumentow tego samego typu dawal referencje do parametru (wisząca).
template <class A, class B> constexpr std::common_type_t<A, B> min(A a, B b) { return a < b ? a : b; }
template <class A, class B> constexpr std::common_type_t<A, B> max(A a, B b) { return a > b ? a : b; }
// WCharacter.h
inline bool isDigit(int c) { return isdigit(c) != 0; }

// ---- PSRAM (esp32-hal-psram.c) -------------------------------------------------------
// heap_caps_malloc(SPIRAM | 8BIT); bez PSRAM zwraca nullptr (jak Arduino).
void* ps_malloc(size_t size);

// ---- zegar CPU (esp32-hal-cpu.c) -------------------------------------------------------
uint32_t getCpuFrequencyMhz();
// Jak Arduino na ESP32-S3: rtc_clk_cpu_freq_set_config_fast; APB = 80 MHz dla
// 80/160/240 MHz, wiec bez callbackow APB. false dla nieobslugiwanej czestotliwosci.
bool setCpuFrequencyMhz(uint32_t cpu_freq_mhz);

// ---- czas z sieci (esp32-hal-time.c) ---------------------------------------------------
// SNTP w trybie poll (serwery 0..2) + TZ z offsetow jak setTimeZone() Arduino
// (configTime(0, 0, ...) -> "UTC0DST0").
void configTime(long gmtOffset_sec, int daylightOffset_sec, const char* server1,
                const char* server2 = nullptr, const char* server3 = nullptr);

template <class T, class L, class H> constexpr T constrain(T x, L lo, H hi) { return x < lo ? lo : (x > hi ? hi : x); }

// ---- String (podzbior API Arduino na std::string) -------------------------------
class String {
 public:
  String() = default;
  String(const char* s) : s_(s ? s : "") {}
  String(const std::string& s) : s_(s) {}
  String(std::string&& s) : s_(std::move(s)) {}
  explicit String(char c) : s_(1, c) {}
  explicit String(int v);
  explicit String(unsigned v);
  explicit String(long v);
  explicit String(unsigned long v);
  explicit String(long long v);
  explicit String(unsigned long long v);
  explicit String(float v, unsigned decimals = 2);
  explicit String(double v, unsigned decimals = 2);

  const char* c_str() const { return s_.c_str(); }
  unsigned length() const { return (unsigned)s_.size(); }
  bool isEmpty() const { return s_.empty(); }
  bool reserve(unsigned n) { s_.reserve(n); return true; }
  char charAt(unsigned i) const { return i < s_.size() ? s_[i] : 0; }
  char operator[](unsigned i) const { return charAt(i); }
  char& operator[](unsigned i) { return s_[i]; }
  void setCharAt(unsigned i, char c) { if (i < s_.size()) s_[i] = c; }

  int indexOf(char c, unsigned from = 0) const;
  int indexOf(const char* s, unsigned from = 0) const;
  int indexOf(const String& s, unsigned from = 0) const { return indexOf(s.c_str(), from); }
  int lastIndexOf(char c) const;
  // Arduino: szukanie wstecz od fromIndex WLACZNIE; -1 gdy fromIndex >= length().
  int lastIndexOf(char c, unsigned fromIndex) const;
  int lastIndexOf(const char* s) const;
  int lastIndexOf(const String& s) const { return lastIndexOf(s.c_str()); }
  String substring(unsigned from) const;
  String substring(unsigned from, unsigned to) const;
  bool startsWith(const char* p) const;
  bool startsWith(const String& p) const { return startsWith(p.c_str()); }
  bool endsWith(const char* p) const;
  bool endsWith(const String& p) const { return endsWith(p.c_str()); }
  bool equals(const char* o) const { return s_ == (o ? o : ""); }
  bool equalsIgnoreCase(const String& o) const;

  void replace(char a, char b);
  void replace(const char* find, const char* repl);
  void replace(const String& find, const String& repl) { replace(find.c_str(), repl.c_str()); }
  void remove(unsigned index);
  void remove(unsigned index, unsigned count);
  void trim();
  void toLowerCase();
  void toUpperCase();
  long toInt() const;
  float toFloat() const;
  void getBytes(unsigned char* buf, unsigned len, unsigned index = 0) const;
  void toCharArray(char* buf, unsigned len, unsigned index = 0) const { getBytes((unsigned char*)buf, len, index); }

  bool concat(const char* s) { if (s) s_ += s; return true; }
  bool concat(const String& s) { s_ += s.s_; return true; }
  bool concat(char c) { s_ += c; return true; }
  String& operator+=(const String& o) { s_ += o.s_; return *this; }
  String& operator+=(const char* o) { if (o) s_ += o; return *this; }
  String& operator+=(char c) { s_ += c; return *this; }
  String& operator+=(int v) { return *this += String(v); }
  String& operator+=(unsigned v) { return *this += String(v); }
  String& operator+=(long v) { return *this += String(v); }
  String& operator+=(unsigned long v) { return *this += String(v); }

  bool operator==(const String& o) const { return s_ == o.s_; }
  bool operator==(const char* o) const { return equals(o); }
  bool operator!=(const String& o) const { return s_ != o.s_; }
  bool operator!=(const char* o) const { return !equals(o); }
  bool operator<(const String& o) const { return s_ < o.s_; }

  const std::string& str() const { return s_; }
  std::string& str() { return s_; }

 private:
  std::string s_;
};

String operator+(const String& a, const String& b);
String operator+(const String& a, const char* b);
String operator+(const char* a, const String& b);
String operator+(const String& a, char b);
String operator+(const String& a, int b);
String operator+(const String& a, unsigned b);
String operator+(const String& a, long b);
String operator+(const String& a, unsigned long b);

// ---- Serial (konsola USB-Serial-JTAG, jak ARDUINO_USB_MODE=1) --------------------
class SerialPort {
 public:
  void begin(unsigned long baud);
  int printf(const char* fmt, ...) __attribute__((format(printf, 2, 3)));
  size_t print(const char* s);
  size_t print(const String& s) { return print(s.c_str()); }
  size_t print(char c);
  size_t print(int v);
  size_t print(unsigned v);
  size_t print(long v);
  size_t print(unsigned long v);
  size_t print(double v, int digits = 2);
  size_t println();
  template <class T> size_t println(const T& v) { size_t n = print(v); return n + println(); }
  size_t println(double v, int digits) { size_t n = print(v, digits); return n + println(); }
  void flush();
  int available();
  int read();
  explicit operator bool() const { return true; }
};
extern SerialPort Serial;

// ---- ESP (informacje o ukladzie, restart) ---------------------------------------
class EspClass {
 public:
  [[noreturn]] void restart();
  uint32_t getFreeHeap();
  uint32_t getFreePsram();
  uint32_t getPsramSize();
  uint32_t getFlashChipSize();
  uint8_t getChipRevision();
  const char* getChipModel();
};
extern EspClass ESP;
