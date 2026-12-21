// KalkMate — Wire (I2C master) na driver/i2c_master.h. Opis semantyki i
// kontrakt z kamera: include/kalk/wire.h.
#include "kalk/wire.h"

#include <cstring>

#include "esp_log.h"
#include "soc/soc_caps.h"

TwoWire Wire;

i2c_master_bus_handle_t kalkI2cBus() { return Wire.busHandle(); }

static uint32_t _wireClampFreq(uint32_t f) {
  if (!f) return 100000UL;
  return f > 1000000UL ? 1000000UL : f;
}

bool TwoWire::begin(int sda, int scl, uint32_t frequency) {
  if (!lock_) {
    lock_ = xSemaphoreCreateMutex();
    if (!lock_) return false;
  }
  if (!lockForTask()) return false;
  bool ok = true;
  if (!bus_) {  // juz zainicjalizowana -> true bez zmian (jak Arduino)
    i2c_master_bus_config_t cfg = {};
    cfg.i2c_port = KALK_I2C_PORT;
    cfg.sda_io_num = (gpio_num_t)(sda < 0 ? KALK_I2C_SDA : sda);
    cfg.scl_io_num = (gpio_num_t)(scl < 0 ? KALK_I2C_SCL : scl);
    cfg.clk_source = I2C_CLK_SRC_DEFAULT;
    cfg.glitch_ignore_cnt = 7;
    cfg.intr_priority = 0;
    cfg.trans_queue_depth = 0;  // tylko transakcje synchroniczne
    cfg.flags.enable_internal_pullup = 1;
#if SOC_I2C_SUPPORT_SLEEP_RETENTION
    cfg.flags.allow_pd = 1;
#endif
    // TODO(hw): sprawdzic wspoldzielenie z kamera (esp_camera_init/deinit w petli
    // podgladu) — klawiatura (MCP 0x20) i MAX17048 musza dzialac po deinit kamery.
    ok = i2c_new_master_bus(&cfg, &bus_) == ESP_OK;
    if (ok) {
      freq_ = _wireClampFreq(frequency);
      memset(dev_, 0, sizeof(dev_));
      // Jak Arduino: NACK-i przy sondowaniu nie spamuja logu.
      esp_log_level_set("i2c.master", ESP_LOG_NONE);
    } else {
      bus_ = nullptr;
    }
  }
  rxIndex_ = rxLength_ = txLength_ = 0;
  nonStop_ = false;
  unlock();
  return ok;
}

bool TwoWire::end() {
  if (!bus_ || !lockForTask()) return false;
  for (auto& d : dev_) {
    if (d) i2c_master_bus_rm_device(d);
    d = nullptr;
  }
  const bool ok = i2c_del_master_bus(bus_) == ESP_OK;
  if (ok) bus_ = nullptr;
  unlock();
  return ok;
}

bool TwoWire::setClock(uint32_t frequency) {
  if (!lock_ || !lockForTask()) return false;
  bool ok = bus_ != nullptr;
  frequency = _wireClampFreq(frequency);
  if (ok && frequency != freq_) {
    freq_ = frequency;
    // Predkosc jest atrybutem urzadzenia w nowym driverze — przeladuj
    // dodane urzadzenia (jak i2cSetClock w Arduino).
    for (uint8_t a = 0; a < 128 && ok; a++) {
      if (!dev_[a]) continue;
      ok = i2c_master_bus_rm_device(dev_[a]) == ESP_OK;
      dev_[a] = nullptr;
      if (ok) ok = device(a) != nullptr;
    }
  }
  unlock();
  return ok;
}

// Mutex "na zadanie": ten sam task moze wolac begin/endTransmission(false)/
// requestFrom bez ponownego brania (jak currentTaskHandle w Arduino).
bool TwoWire::lockForTask() {
  if (!lock_) return false;
  TaskHandle_t me = xTaskGetCurrentTaskHandle();
  if (owner_ == me) return true;
  if (xSemaphoreTake(lock_, portMAX_DELAY) != pdTRUE) return false;
  owner_ = me;
  return true;
}

void TwoWire::unlock() {
  // Oddajemy tylko wlasny mutex (FreeRTOS asertuje oddanie cudzego).
  if (lock_ && owner_ == xTaskGetCurrentTaskHandle()) {
    owner_ = nullptr;
    xSemaphoreGive(lock_);
  }
}

i2c_master_dev_handle_t TwoWire::device(uint8_t address) {
  if (address >= 128 || !bus_) return nullptr;
  if (!dev_[address]) {
    i2c_device_config_t dc = {};
    dc.dev_addr_length = I2C_ADDR_BIT_LEN_7;
    dc.device_address = address;
    dc.scl_speed_hz = freq_;
    dc.scl_wait_us = 0;
    dc.flags.disable_ack_check = 0;
    if (i2c_master_bus_add_device(bus_, &dc, &dev_[address]) != ESP_OK) dev_[address] = nullptr;
  }
  return dev_[address];
}

void TwoWire::beginTransmission(uint8_t address) {
  if (!lockForTask()) return;  // przed begin(): jak Arduino (lock == NULL)
  nonStop_ = false;
  txAddress_ = address;
  txLength_ = 0;
}

size_t TwoWire::write(uint8_t data) {
  if (!bus_ || txLength_ >= sizeof(txBuffer_)) return 0;
  txBuffer_[txLength_++] = data;
  return 1;
}

size_t TwoWire::write(const uint8_t* data, size_t quantity) {
  for (size_t i = 0; i < quantity; ++i) {
    if (!write(data[i])) return i;
  }
  return quantity;
}

uint8_t TwoWire::endTransmission(bool sendStop) {
  if (!bus_) return 4;  // brak bufora TX w Arduino przed begin()
  esp_err_t err = ESP_OK;
  if (sendStop) {
    if (txAddress_ >= 128) {
      err = ESP_ERR_INVALID_ARG;
    } else if (txLength_ == 0) {
      err = i2c_master_probe(bus_, txAddress_, timeoutMs_);  // NACK -> ESP_ERR_NOT_FOUND
    } else {
      i2c_master_dev_handle_t d = device(txAddress_);
      err = d ? i2c_master_transmit(d, txBuffer_, txLength_, timeoutMs_) : ESP_FAIL;
    }
    unlock();
  } else {
    nonStop_ = true;  // zapis pojdzie razem z odczytem w requestFrom()
  }
  switch (err) {
    case ESP_OK: return 0;
    case ESP_FAIL: return 2;
    case ESP_ERR_NOT_FOUND: return 2;
    case ESP_ERR_TIMEOUT: return 5;
    default: return 4;
  }
}

size_t TwoWire::requestFrom(uint8_t address, size_t size, bool sendStop) {
  (void)sendStop;  // jak Arduino ng: odczyt zawsze konczy STOP
  if (!lockForTask()) return 0;
  if (!bus_) {
    unlock();
    return 0;
  }
  if (size > sizeof(rxBuffer_)) size = sizeof(rxBuffer_);
  rxIndex_ = 0;
  rxLength_ = 0;
  if (nonStop_ && address != txAddress_) {  // niedokonczony repeated start
    unlock();
    return 0;
  }
  i2c_master_dev_handle_t d = device(address);
  esp_err_t err = ESP_FAIL;
  if (d && size) {
    err = nonStop_ ? i2c_master_transmit_receive(d, txBuffer_, txLength_, rxBuffer_, size, timeoutMs_)
                   : i2c_master_receive(d, rxBuffer_, size, timeoutMs_);
  }
  nonStop_ = false;
  if (err == ESP_OK) rxLength_ = size;
  unlock();
  return rxLength_;
}

int TwoWire::read() {
  if (rxIndex_ < rxLength_) return rxBuffer_[rxIndex_++];
  return -1;
}

int TwoWire::peek() {
  if (rxIndex_ < rxLength_) return rxBuffer_[rxIndex_];
  return -1;
}
