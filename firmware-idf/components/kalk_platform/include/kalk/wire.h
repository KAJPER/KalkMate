#pragma once
// ===========================================================================
// KalkMate — Wire (I2C master) na driver/i2c_master.h, semantyka jak
// TwoWire z rdzenia Arduino-ESP32 3.x (Wire.cpp + esp32-hal-i2c-ng.c):
//  - begin(sda, scl, freq=0): freq 0 -> 100 kHz, >1 MHz -> 1 MHz; drugie
//    begin() na zainicjalizowanej magistrali = true (bez zmian),
//  - endTransmission(): 0 OK, 2 NACK adresu (probe) / ESP_FAIL,
//    5 timeout, 4 inny blad (tez NACK danych: i2c_master_transmit zwraca
//    wtedy ESP_ERR_INVALID_STATE — tak samo jak w Arduino),
//  - endTransmission(false) + requestFrom() = repeated start (write->read),
//  - requestFrom() zwraca liczbe odebranych bajtow (0 przy bledzie),
//    read() -1 gdy bufor pusty; bufor TX/RX 128 B; timeout 50 ms,
//  - pusty zapis (beginTransmission + endTransmission) = i2c_master_probe,
//  - mutex magistrali trzymany od beginTransmission do endTransmission(true)
//    / requestFrom() (jak CONFIG_DISABLE_HAL_LOCKS=0 w Arduino).
//
// KONTRAKT magistrali wspoldzielonej z kamera (OV2640/OV5640, SCCB 0x30/0x3C):
//  Wire tworzy magistrale na porcie KALK_I2C_PORT (I2C_NUM_0) przez
//  i2c_new_master_bus(). esp32-camera (sccb-ng.c, IDF >= 5.4) z
//    config.pin_sccb_sda = -1; config.pin_sccb_scl = -1;
//    config.sccb_i2c_port = KALK_I2C_PORT;
//  wola SCCB_Use_Port() -> i2c_master_get_bus_handle(port) i dokleja wlasne
//  urzadzenie do TEJ magistrali (nie tworzy drugiej, nie usuwa jej w deinit).
//  Warunek: Wire.begin() PRZED esp_camera_init() (inputBegin() robi to juz
//  dzis). Transakcje kamery i Wire serializuje mutex drivera IDF.
//  kalkI2cBus() daje uchwyt dla innych sterownikow IDF (nullptr przed begin).
// ===========================================================================
#include <cstddef>
#include <cstdint>

#include "driver/i2c_master.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"

#define KALK_I2C_PORT I2C_NUM_0
#define KALK_I2C_SDA 40
#define KALK_I2C_SCL 39

#ifndef I2C_BUFFER_LENGTH
#define I2C_BUFFER_LENGTH 128
#endif

// Uchwyt magistrali I2C (port KALK_I2C_PORT) albo nullptr, gdy Wire.begin()
// jeszcze nie bylo wolane.
i2c_master_bus_handle_t kalkI2cBus();

class TwoWire {
 public:
  // sda/scl < 0 -> piny plytki (GPIO40/GPIO39); w Arduino byly to domyslne
  // SDA/SCL wariantu devkitc — firmware zawsze podaje piny jawnie.
  bool begin(int sda = -1, int scl = -1, uint32_t frequency = 0);
  bool end();
  bool setClock(uint32_t frequency);
  uint32_t getClock() const { return freq_; }
  void setTimeOut(uint16_t timeOutMillis) { timeoutMs_ = timeOutMillis; }
  uint16_t getTimeOut() const { return timeoutMs_; }

  void beginTransmission(uint8_t address);
  void beginTransmission(int address) { beginTransmission((uint8_t)address); }
  uint8_t endTransmission(bool sendStop);
  uint8_t endTransmission() { return endTransmission(true); }

  size_t requestFrom(uint8_t address, size_t size, bool sendStop);
  size_t requestFrom(uint8_t address, size_t size) { return requestFrom(address, size, true); }

  size_t write(uint8_t data);
  size_t write(const uint8_t* data, size_t quantity);
  int available() { return (int)rxLength_ - (int)rxIndex_; }
  int read();
  int peek();
  void flush() { rxIndex_ = rxLength_ = txLength_ = 0; }

  i2c_master_bus_handle_t busHandle() const { return bus_; }

 private:
  bool lockForTask();
  void unlock();
  i2c_master_dev_handle_t device(uint8_t address);

  i2c_master_bus_handle_t bus_ = nullptr;
  i2c_master_dev_handle_t dev_[128] = {};
  SemaphoreHandle_t lock_ = nullptr;
  TaskHandle_t owner_ = nullptr;
  uint32_t freq_ = 0;
  uint16_t timeoutMs_ = 50;
  uint8_t txAddress_ = 0;
  bool nonStop_ = false;
  uint8_t txBuffer_[I2C_BUFFER_LENGTH];
  uint8_t rxBuffer_[I2C_BUFFER_LENGTH];
  size_t txLength_ = 0;
  size_t rxLength_ = 0;
  size_t rxIndex_ = 0;
};

extern TwoWire Wire;
