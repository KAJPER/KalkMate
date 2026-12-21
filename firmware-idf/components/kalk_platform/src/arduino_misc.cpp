// Drobne API rdzenia Arduino uzywane przez firmware (ps_malloc, zegar CPU,
// configTime, String::lastIndexOf(char, from)) — semantyka 1:1 z
// framework-arduinoespressif32 (esp32-hal-psram.c, esp32-hal-cpu.c,
// esp32-hal-time.c, WString.cpp). Patrz include/kalk/core.h.
#include "kalk/core.h"

#include <cstdlib>
#include <ctime>

#include "esp_heap_caps.h"
#include "esp_netif.h"
#include "esp_sntp.h"
#include "soc/rtc.h"

void* ps_malloc(size_t size) {
  return heap_caps_malloc(size, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
}

int String::lastIndexOf(char c, unsigned fromIndex) const {
  if (fromIndex >= length()) return -1;
  // Arduino: strrchr na buforze ucietym za fromIndex (zatrzymuje sie na '\0').
  const char* b = c_str();
  const char* hit = nullptr;
  for (unsigned i = 0; i <= fromIndex && b[i]; i++) {
    if (b[i] == c) hit = b + i;
  }
  return hit ? (int)(hit - b) : -1;
}

uint32_t getCpuFrequencyMhz() {
  rtc_cpu_freq_config_t conf;
  rtc_clk_cpu_freq_get_config(&conf);
  return conf.freq_mhz;
}

bool setCpuFrequencyMhz(uint32_t cpu_freq_mhz) {
  rtc_cpu_freq_config_t conf, cconf;
  rtc_clk_cpu_freq_get_config(&cconf);
  if (cconf.freq_mhz == cpu_freq_mhz) return true;
  if (!rtc_clk_cpu_freq_mhz_to_config(cpu_freq_mhz, &conf)) return false;
  // Arduino (cpuFreqIsUsable): ze zrodla XTAL tylko dokladne dzielniki.
  if (conf.source == SOC_CPU_CLK_SRC_XTAL && (conf.source_freq_mhz % conf.freq_mhz) != 0) return false;
  // TODO(hw): po zejsciu na 80 MHz sprawdzic USB-JTAG, I2C i Wi-Fi (modem sleep).
  rtc_clk_cpu_freq_set_config_fast(&conf);
  return true;
}

namespace {
// esp32-hal-time.c: setTimeZone(-gmtOffset, daylight)
void _setTimeZone(long offset, int daylight) {
  char cst[21] = {0};
  char cdt[21] = "DST";
  char tz[41] = {0};
  if (offset % 3600) {
    snprintf(cst, sizeof(cst), "UTC%ld:%02u:%02u", offset / 3600, (unsigned)abs((int)((offset % 3600) / 60)),
             (unsigned)abs((int)(offset % 60)));
  } else {
    snprintf(cst, sizeof(cst), "UTC%ld", offset / 3600);
  }
  if (daylight != 3600) {
    long tz_dst = offset - daylight;
    if (tz_dst % 3600) {
      snprintf(cdt, sizeof(cdt), "DST%ld:%02u:%02u", tz_dst / 3600, (unsigned)abs((int)((tz_dst % 3600) / 60)),
               (unsigned)abs((int)(tz_dst % 60)));
    } else {
      snprintf(cdt, sizeof(cdt), "DST%ld", tz_dst / 3600);
    }
  }
  snprintf(tz, sizeof(tz), "%s%s", cst, cdt);
  setenv("TZ", tz, 1);
  tzset();
}
}  // namespace

void configTime(long gmtOffset_sec, int daylightOffset_sec, const char* server1, const char* server2,
                const char* server3) {
  esp_netif_init();
  // esp_sntp_* wykonuja sie w watku tcpip (kolejka FIFO) — bez blokady rdzenia lwIP.
  if (esp_sntp_enabled()) esp_sntp_stop();
  esp_sntp_setoperatingmode(ESP_SNTP_OPMODE_POLL);
  esp_sntp_setservername(0, server1);
  esp_sntp_setservername(1, server2);
  esp_sntp_setservername(2, server3);
  esp_sntp_init();
  _setTimeZone(-gmtOffset_sec, daylightOffset_sec);
}
