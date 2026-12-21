// Rdzen platformy KalkMate na ESP-IDF — patrz include/kalk/core.h.
#include "kalk/core.h"

#include <algorithm>
#include <cctype>
#include <cstdlib>

#include "driver/gpio.h"
#include "driver/usb_serial_jtag.h"
#include "esp_adc/adc_cali.h"
#include "esp_adc/adc_cali_scheme.h"
#include "esp_adc/adc_oneshot.h"
#include "esp_chip_info.h"
#include "esp_flash.h"
#include "esp_heap_caps.h"
#include "esp_psram.h"
#include "esp_system.h"
#include "esp_timer.h"

// ---- czas ---------------------------------------------------------------------
uint32_t millis() { return (uint32_t)(esp_timer_get_time() / 1000ULL); }
uint32_t micros() { return (uint32_t)esp_timer_get_time(); }

void delay(uint32_t ms) {
  // Jak w Arduino: delay(0) oddaje procesor; krotsze niz tick — busy-wait
  // nie jest potrzebny (firmware uzywa delay(1..) w petlach UI).
  if (ms == 0) { taskYIELD(); return; }
  vTaskDelay(std::max<TickType_t>(1, pdMS_TO_TICKS(ms)));
}

void delayMicroseconds(uint32_t us) {
  const int64_t end = esp_timer_get_time() + us;
  while (esp_timer_get_time() < end) { }
}

// ---- GPIO ---------------------------------------------------------------------
void pinMode(int pin, uint8_t mode) {
  gpio_config_t c = {};
  c.pin_bit_mask = 1ULL << pin;
  c.intr_type = GPIO_INTR_DISABLE;
  switch (mode) {
    case OUTPUT: c.mode = GPIO_MODE_INPUT_OUTPUT; break;  // odczyt stanu wyjscia jak w Arduino
    case OUTPUT_OPEN_DRAIN: c.mode = GPIO_MODE_INPUT_OUTPUT_OD; break;
    default: c.mode = GPIO_MODE_INPUT; break;
  }
  c.pull_up_en = (mode == INPUT_PULLUP) ? GPIO_PULLUP_ENABLE : GPIO_PULLUP_DISABLE;
  c.pull_down_en = (mode == INPUT_PULLDOWN) ? GPIO_PULLDOWN_ENABLE : GPIO_PULLDOWN_DISABLE;
  gpio_config(&c);
}

void digitalWrite(int pin, uint8_t val) { gpio_set_level((gpio_num_t)pin, val ? 1 : 0); }
int digitalRead(int pin) { return gpio_get_level((gpio_num_t)pin); }

// ---- ADC (ADC1, tlumienie 12 dB ~ 0..3.1 V, kalibracja curve fitting) -------------
static adc_oneshot_unit_handle_t s_adc1;
static adc_cali_handle_t s_cali[10];
static bool s_cali_tried[10];

uint32_t analogReadMilliVolts(int pin) {
  adc_unit_t unit;
  adc_channel_t ch;
  if (adc_oneshot_io_to_channel(pin, &unit, &ch) != ESP_OK || unit != ADC_UNIT_1) return 0;
  if (!s_adc1) {
    adc_oneshot_unit_init_cfg_t u = {};
    u.unit_id = ADC_UNIT_1;
    if (adc_oneshot_new_unit(&u, &s_adc1) != ESP_OK) return 0;
  }
  if (!s_cali_tried[ch]) {
    s_cali_tried[ch] = true;
    adc_oneshot_chan_cfg_t cc = {};
    cc.atten = ADC_ATTEN_DB_12;
    cc.bitwidth = ADC_BITWIDTH_DEFAULT;
    adc_oneshot_config_channel(s_adc1, ch, &cc);
    adc_cali_curve_fitting_config_t cf = {};
    cf.unit_id = ADC_UNIT_1;
    cf.chan = ch;
    cf.atten = ADC_ATTEN_DB_12;
    cf.bitwidth = ADC_BITWIDTH_DEFAULT;
    if (adc_cali_create_scheme_curve_fitting(&cf, &s_cali[ch]) != ESP_OK) s_cali[ch] = nullptr;
  }
  int raw = 0;
  if (adc_oneshot_read(s_adc1, ch, &raw) != ESP_OK) return 0;
  int mv = 0;
  if (s_cali[ch] && adc_cali_raw_to_voltage(s_cali[ch], raw, &mv) == ESP_OK) return (uint32_t)mv;
  return (uint32_t)(raw * 3100 / 4095);  // bez kalibracji: przyblizenie
}

// ---- String -------------------------------------------------------------------
String::String(int v) : s_(std::to_string(v)) {}
String::String(unsigned v) : s_(std::to_string(v)) {}
String::String(long v) : s_(std::to_string(v)) {}
String::String(unsigned long v) : s_(std::to_string(v)) {}
String::String(long long v) : s_(std::to_string(v)) {}
String::String(unsigned long long v) : s_(std::to_string(v)) {}
String::String(float v, unsigned decimals) : String((double)v, decimals) {}
String::String(double v, unsigned decimals) {
  char buf[48];
  snprintf(buf, sizeof buf, "%.*f", (int)decimals, v);
  s_ = buf;
}

int String::indexOf(char c, unsigned from) const {
  if (from >= s_.size()) return -1;
  auto p = s_.find(c, from);
  return p == std::string::npos ? -1 : (int)p;
}
int String::indexOf(const char* s, unsigned from) const {
  if (!s || from > s_.size()) return -1;
  auto p = s_.find(s, from);
  return p == std::string::npos ? -1 : (int)p;
}
int String::lastIndexOf(char c) const {
  auto p = s_.rfind(c);
  return p == std::string::npos ? -1 : (int)p;
}
int String::lastIndexOf(const char* s) const {
  if (!s) return -1;
  auto p = s_.rfind(s);
  return p == std::string::npos ? -1 : (int)p;
}
String String::substring(unsigned from) const { return substring(from, (unsigned)s_.size()); }
String String::substring(unsigned from, unsigned to) const {
  // Arduino: zamienia kolejnosc, gdy from > to; przycina do dlugosci.
  if (from > to) std::swap(from, to);
  if (from >= s_.size()) return String();
  if (to > s_.size()) to = (unsigned)s_.size();
  return String(s_.substr(from, to - from));
}
bool String::startsWith(const char* p) const {
  if (!p) return false;
  size_t n = strlen(p);
  return n <= s_.size() && s_.compare(0, n, p) == 0;
}
bool String::endsWith(const char* p) const {
  if (!p) return false;
  size_t n = strlen(p);
  return n <= s_.size() && s_.compare(s_.size() - n, n, p) == 0;
}
bool String::equalsIgnoreCase(const String& o) const {
  if (s_.size() != o.s_.size()) return false;
  for (size_t i = 0; i < s_.size(); i++)
    if (tolower((unsigned char)s_[i]) != tolower((unsigned char)o.s_[i])) return false;
  return true;
}
void String::replace(char a, char b) { std::replace(s_.begin(), s_.end(), a, b); }
void String::replace(const char* find, const char* repl) {
  if (!find || !*find) return;
  const std::string f(find), r(repl ? repl : "");
  size_t pos = 0;
  while ((pos = s_.find(f, pos)) != std::string::npos) {
    s_.replace(pos, f.size(), r);
    pos += r.size();
  }
}
void String::remove(unsigned index) { if (index < s_.size()) s_.erase(index); }
void String::remove(unsigned index, unsigned count) { if (index < s_.size()) s_.erase(index, count); }
void String::trim() {
  size_t b = 0, e = s_.size();
  while (b < e && isspace((unsigned char)s_[b])) b++;
  while (e > b && isspace((unsigned char)s_[e - 1])) e--;
  s_ = s_.substr(b, e - b);
}
void String::toLowerCase() { for (auto& c : s_) c = (char)tolower((unsigned char)c); }
void String::toUpperCase() { for (auto& c : s_) c = (char)toupper((unsigned char)c); }
long String::toInt() const { return strtol(s_.c_str(), nullptr, 10); }
float String::toFloat() const { return strtof(s_.c_str(), nullptr); }
void String::getBytes(unsigned char* buf, unsigned len, unsigned index) const {
  if (!buf || !len) return;
  unsigned n = 0;
  if (index < s_.size()) {
    n = std::min<unsigned>(len - 1, (unsigned)s_.size() - index);
    memcpy(buf, s_.data() + index, n);
  }
  buf[n] = 0;
}

String operator+(const String& a, const String& b) { String r(a); r += b; return r; }
String operator+(const String& a, const char* b) { String r(a); r += b; return r; }
String operator+(const char* a, const String& b) { String r(a); r += b; return r; }
String operator+(const String& a, char b) { String r(a); r += b; return r; }
String operator+(const String& a, int b) { return a + String(b); }
String operator+(const String& a, unsigned b) { return a + String(b); }
String operator+(const String& a, long b) { return a + String(b); }
String operator+(const String& a, unsigned long b) { return a + String(b); }

// ---- Serial -------------------------------------------------------------------
SerialPort Serial;
static bool s_serial_rx;

void SerialPort::begin(unsigned long) {
  // Odczyt komend z konsoli (Serial.available/read) — sterownik USB-Serial-JTAG.
  if (!s_serial_rx) {
    usb_serial_jtag_driver_config_t cfg = USB_SERIAL_JTAG_DRIVER_CONFIG_DEFAULT();
    s_serial_rx = usb_serial_jtag_driver_install(&cfg) == ESP_OK;
  }
}
int SerialPort::printf(const char* fmt, ...) {
  va_list ap;
  va_start(ap, fmt);
  int n = vprintf(fmt, ap);
  va_end(ap);
  return n;
}
size_t SerialPort::print(const char* s) { return s ? (size_t)::printf("%s", s) : 0; }
size_t SerialPort::print(char c) { return (size_t)::printf("%c", c); }
size_t SerialPort::print(int v) { return (size_t)::printf("%d", v); }
size_t SerialPort::print(unsigned v) { return (size_t)::printf("%u", v); }
size_t SerialPort::print(long v) { return (size_t)::printf("%ld", v); }
size_t SerialPort::print(unsigned long v) { return (size_t)::printf("%lu", v); }
size_t SerialPort::print(double v, int digits) { return (size_t)::printf("%.*f", digits, v); }
size_t SerialPort::println() { return (size_t)::printf("\r\n"); }
void SerialPort::flush() { fflush(stdout); }
static int s_peek = -1;
int SerialPort::available() {
  // Brak "peek" w sterowniku — buforujemy 1 znak do nastepnego read().
  if (s_peek >= 0) return 1;
  if (!s_serial_rx) return 0;
  uint8_t c;
  if (usb_serial_jtag_read_bytes(&c, 1, 0) == 1) { s_peek = c; return 1; }
  return 0;
}
int SerialPort::read() {
  if (s_peek >= 0) { int c = s_peek; s_peek = -1; return c; }
  if (!s_serial_rx) return -1;
  uint8_t c;
  return usb_serial_jtag_read_bytes(&c, 1, 0) == 1 ? c : -1;
}

// ---- ESP ----------------------------------------------------------------------
EspClass ESP;
void EspClass::restart() { esp_restart(); }
uint32_t EspClass::getFreeHeap() { return esp_get_free_heap_size(); }
uint32_t EspClass::getFreePsram() { return (uint32_t)heap_caps_get_free_size(MALLOC_CAP_SPIRAM); }
uint32_t EspClass::getPsramSize() { return (uint32_t)esp_psram_get_size(); }
uint32_t EspClass::getFlashChipSize() {
  uint32_t sz = 0;
  esp_flash_get_size(nullptr, &sz);
  return sz;
}
uint8_t EspClass::getChipRevision() {
  esp_chip_info_t i;
  esp_chip_info(&i);
  return (uint8_t)(i.revision / 100);
}
const char* EspClass::getChipModel() { return "ESP32-S3"; }
