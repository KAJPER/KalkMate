#pragma once
// ===========================================================================
// KalkMate — MCP23017 (I2C, BANK=0), zamiennik Adafruit_MCP23X17 (Adafruit
// MCP23017 Arduino Library 2.3 + BusIO). Zachowanie 1:1 z biblioteka:
//  - begin_I2C(): Wire.begin() (bez zmiany pinow) + sonda adresu (pusty
//    zapis); zwraca true, gdy uklad potwierdzil adres. Nie pisze rejestrow.
//  - pinMode/digitalWrite: read-modify-write rejestru jednego portu
//    (IODIR+GPPU / GPIO), odczyt = zapis adresu rejestru bez STOP + odczyt
//    (repeated start). Jak w BusIO: blad odczytu daje wartosc 0xFF i zapis
//    i tak idzie (RegisterBits::write nie sprawdza read()).
//  - digitalRead: bit z GPIO (blad odczytu -> HIGH, bo 0xFF).
//  - readGPIOAB: GPIOA | GPIOB<<8 (blad -> 0xFFFF), writeGPIOAB analogicznie.
// Wielokrotne begin_I2C() nie alokuje pamieci (w Adafruit byl wyciek).
// ===========================================================================
#include <cstdint>

#include "kalk/core.h"
#include "kalk/wire.h"

#define MCP23XXX_IODIR 0x00
#define MCP23XXX_IPOL 0x01
#define MCP23XXX_GPINTEN 0x02
#define MCP23XXX_DEFVAL 0x03
#define MCP23XXX_INTCON 0x04
#define MCP23XXX_IOCON 0x05
#define MCP23XXX_GPPU 0x06
#define MCP23XXX_INTF 0x07
#define MCP23XXX_INTCAP 0x08
#define MCP23XXX_GPIO 0x09
#define MCP23XXX_OLAT 0x0A
#define MCP23XXX_ADDR 0x20

class Adafruit_MCP23X17 {
 public:
  bool begin_I2C(uint8_t i2c_addr = MCP23XXX_ADDR, TwoWire* wire = &Wire);

  void pinMode(uint8_t pin, uint8_t mode);
  uint8_t digitalRead(uint8_t pin);
  void digitalWrite(uint8_t pin, uint8_t value);

  uint8_t readGPIO(uint8_t port);
  void writeGPIO(uint8_t value, uint8_t port);
  uint8_t readGPIOA() { return readGPIO(0); }
  void writeGPIOA(uint8_t value) { writeGPIO(value, 0); }
  uint8_t readGPIOB() { return readGPIO(1); }
  void writeGPIOB(uint8_t value) { writeGPIO(value, 1); }
  uint16_t readGPIOAB();
  void writeGPIOAB(uint16_t value);

 private:
  // Adres rejestru dla BANK=0: rejestry A/B przeplatane (A = 2*base, B = A+1).
  static uint8_t reg(uint8_t base, uint8_t port) { return (uint8_t)(base * 2 + port); }
  bool readRegs(uint8_t r, uint8_t* buf, uint8_t len);
  bool writeRegs(uint8_t r, const uint8_t* buf, uint8_t len);
  void writeBit(uint8_t r, uint8_t bit, bool v);

  TwoWire* wire_ = nullptr;
  uint8_t addr_ = MCP23XXX_ADDR;
};
