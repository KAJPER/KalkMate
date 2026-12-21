// KalkMate — callbacki u8x8 (SPI2 + GPIO) dla SSD1322. Opis: kalk/display.h.
#include "kalk/display.h"

#include <cstring>

#include "driver/gpio.h"
#include "driver/spi_master.h"
#include "esp_rom_sys.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

SPIClass SPI;

static constexpr spi_host_device_t KALK_OLED_SPI_HOST = SPI2_HOST;  // FSPI = SPI w Arduino-ESP32
static constexpr size_t KALK_SPI_CHUNK = SOC_SPI_MAXIMUM_BUFFER_SIZE;  // 64 B FIFO, bez DMA

static spi_device_handle_t _oledDev = nullptr;
static uint32_t _oledDevHz = 0;
static uint8_t _oledDevMode = 0xFF;
static bool _oledBusAcquired = false;

bool SPIClass::begin(int8_t sck, int8_t miso, int8_t mosi, int8_t ss) {
  (void)miso;
  (void)ss;
  if (started_) return true;  // jak Arduino: magistrala juz dziala
  spi_bus_config_t bc = {};
  bc.sclk_io_num = sck < 0 ? KALK_OLED_PIN_SCK : sck;
  bc.mosi_io_num = mosi < 0 ? KALK_OLED_PIN_MOSI : mosi;
  bc.miso_io_num = -1;  // OLED nic nie odsyla
  bc.quadwp_io_num = -1;
  bc.quadhd_io_num = -1;
  bc.max_transfer_sz = KALK_SPI_CHUNK;
  bc.flags = SPICOMMON_BUSFLAG_MASTER;
  // TODO(hw): SCK=GPIO18 idzie przez GPIO matrix (IOMUX FSPI to 12) — przy 10 MHz
  // powinno byc OK; sprawdzic obraz i czas klatki ([BOOT-T]) vs wersja Arduino.
  started_ = spi_bus_initialize(KALK_OLED_SPI_HOST, &bc, SPI_DMA_DISABLED) == ESP_OK;
  return started_;
}

void SPIClass::end() {
  if (!started_) return;
  if (_oledDev) {
    if (_oledBusAcquired) spi_device_release_bus(_oledDev);
    _oledBusAcquired = false;
    spi_bus_remove_device(_oledDev);
    _oledDev = nullptr;
  }
  spi_bus_free(KALK_OLED_SPI_HOST);
  started_ = false;
}

// Urzadzenie SPI z aktualnym zegarem i trybem (odpowiednik
// SPI.beginTransaction(SPISettings(bus_clock, MSBFIRST, mode))).
static bool _oledEnsureDevice(uint32_t hz, uint8_t mode) {
  if (!SPI.started() && !SPI.begin()) return false;
  if (_oledDev && _oledDevHz == hz && _oledDevMode == mode) return true;
  if (_oledDev) {
    spi_bus_remove_device(_oledDev);
    _oledDev = nullptr;
  }
  spi_device_interface_config_t dc = {};
  dc.mode = mode;
  dc.clock_speed_hz = (int)hz;
  dc.spics_io_num = -1;  // CS steruje u8x8 przez GPIO (jak w Arduino)
  dc.queue_size = 1;
  if (spi_bus_add_device(KALK_OLED_SPI_HOST, &dc, &_oledDev) != ESP_OK) {
    _oledDev = nullptr;
    return false;
  }
  _oledDevHz = hz;
  _oledDevMode = mode;
  return true;
}

static void _oledSpiWrite(const uint8_t* data, size_t len) {
  if (!_oledDev) return;
  while (len > 0) {
    const size_t n = len > KALK_SPI_CHUNK ? KALK_SPI_CHUNK : len;
    spi_transaction_t t = {};
    t.length = n * 8;
    if (n <= sizeof(t.tx_data)) {
      t.flags = SPI_TRANS_USE_TXDATA;
      memcpy(t.tx_data, data, n);
    } else {
      t.tx_buffer = data;
    }
    spi_device_polling_transmit(_oledDev, &t);
    data += n;
    len -= n;
  }
}

extern "C" uint8_t kalk_u8x8_byte_hw_spi(u8x8_t* u8x8, uint8_t msg, uint8_t arg_int, void* arg_ptr) {
  switch (msg) {
    case U8X8_MSG_BYTE_SEND:
      _oledSpiWrite(static_cast<const uint8_t*>(arg_ptr), arg_int);
      break;
    case U8X8_MSG_BYTE_INIT:
      if (u8x8->bus_clock == 0) u8x8->bus_clock = u8x8->display_info->sck_clock_hz;  // issue 769
      u8x8_gpio_SetCS(u8x8, u8x8->display_info->chip_disable_level);
      SPI.begin();  // no-op po SPI.begin(18, -1, 11, 15) z firmware'u
      break;
    case U8X8_MSG_BYTE_SET_DC:
      u8x8_gpio_SetDC(u8x8, arg_int);
      break;
    case U8X8_MSG_BYTE_START_TRANSFER:
      if (_oledEnsureDevice(u8x8->bus_clock, u8x8->display_info->spi_mode & 0x03) && !_oledBusAcquired)
        _oledBusAcquired = spi_device_acquire_bus(_oledDev, portMAX_DELAY) == ESP_OK;
      u8x8_gpio_SetCS(u8x8, u8x8->display_info->chip_enable_level);
      u8x8->gpio_and_delay_cb(u8x8, U8X8_MSG_DELAY_NANO, u8x8->display_info->post_chip_enable_wait_ns, nullptr);
      break;
    case U8X8_MSG_BYTE_END_TRANSFER:
      u8x8->gpio_and_delay_cb(u8x8, U8X8_MSG_DELAY_NANO, u8x8->display_info->pre_chip_disable_wait_ns, nullptr);
      u8x8_gpio_SetCS(u8x8, u8x8->display_info->chip_disable_level);
      if (_oledBusAcquired) spi_device_release_bus(_oledDev);
      _oledBusAcquired = false;
      break;
    default:
      return 0;
  }
  return 1;
}

// Opoznienie w ms z GWARANTOWANYM minimum. vTaskDelay(1) przy FreeRTOS_HZ=100
// moze trwac ~0 ms (do najblizszego ticku) — a RES# LOW SSD1322 musi trwac
// >= 100 us (main.cpp skraca reset_pulse_width_ms do 1). Krotkie czekanie
// aktywnie, dluzsze: zaokraglenie w gore + 1 tick zapasu.
static void _oledDelayMs(uint32_t ms) {
  if (ms == 0) return;
  const uint32_t tickMs = portTICK_PERIOD_MS;
  if (ms < 2 * tickMs) {
    esp_rom_delay_us(ms * 1000);
    return;
  }
  vTaskDelay((ms + tickMs - 1) / tickMs + 1);
}

extern "C" uint8_t kalk_u8x8_gpio_and_delay(u8x8_t* u8x8, uint8_t msg, uint8_t arg_int, void* arg_ptr) {
  (void)arg_ptr;
  switch (msg) {
    case U8X8_MSG_GPIO_AND_DELAY_INIT:
      for (uint8_t i = 0; i < U8X8_PIN_CNT; i++) {
        if (u8x8->pins[i] == U8X8_PIN_NONE) continue;
        pinMode(u8x8->pins[i], i < U8X8_PIN_OUTPUT_CNT ? OUTPUT : INPUT_PULLUP);
      }
      break;
    case U8X8_MSG_DELAY_NANO:
      esp_rom_delay_us(arg_int == 0 ? 0 : 1);
      break;
    case U8X8_MSG_DELAY_10MICRO:
      esp_rom_delay_us(arg_int * 10u);
      break;
    case U8X8_MSG_DELAY_100NANO:
      esp_rom_delay_us(arg_int == 0 ? 0 : 1);
      break;
    case U8X8_MSG_DELAY_MILLI:
      _oledDelayMs(arg_int);
      break;
    case U8X8_MSG_DELAY_I2C:
      esp_rom_delay_us(arg_int <= 2 ? 5 : 2);
      break;
    default:
      if (msg >= U8X8_MSG_GPIO(0)) {
        const uint8_t pin = u8x8_GetPinValue(u8x8, msg);
        if (pin == U8X8_PIN_NONE) break;
        if (u8x8_GetPinIndex(u8x8, msg) < U8X8_PIN_OUTPUT_CNT) {
          gpio_set_level((gpio_num_t)pin, arg_int ? 1 : 0);
        } else {
          u8x8_SetGPIOResult(u8x8, digitalRead(pin) == 0 ? 0 : 1);
        }
      } else {
        return 0;
      }
      break;
  }
  return 1;
}
