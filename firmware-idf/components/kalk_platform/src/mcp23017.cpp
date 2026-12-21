// KalkMate — MCP23017 (zamiennik Adafruit_MCP23X17). Opis: kalk/mcp23017.h.
#include "kalk/mcp23017.h"

bool Adafruit_MCP23X17::begin_I2C(uint8_t i2c_addr, TwoWire* wire) {
  wire_ = wire ? wire : &Wire;
  addr_ = i2c_addr;
  wire_->begin();  // Adafruit_I2CDevice::begin(): na gotowej magistrali nic nie zmienia
  wire_->beginTransmission(addr_);  // Adafruit_I2CDevice::detected()
  return wire_->endTransmission() == 0;
}

// BusIO write_then_read(): zapis adresu rejestru bez STOP, potem odczyt.
bool Adafruit_MCP23X17::readRegs(uint8_t r, uint8_t* buf, uint8_t len) {
  if (!wire_) return false;
  wire_->beginTransmission(addr_);
  if (wire_->write(r) != 1) return false;
  if (wire_->endTransmission(false) != 0) return false;
  if (wire_->requestFrom(addr_, (size_t)len, true) != len) return false;
  for (uint8_t i = 0; i < len; i++) buf[i] = (uint8_t)wire_->read();
  return true;
}

bool Adafruit_MCP23X17::writeRegs(uint8_t r, const uint8_t* buf, uint8_t len) {
  if (!wire_) return false;
  wire_->beginTransmission(addr_);
  if (wire_->write(r) != 1) return false;
  if (wire_->write(buf, len) != len) return false;
  return wire_->endTransmission(true) == 0;
}

// Adafruit_BusIO_RegisterBits::write(): read() (blad -> 0xFF..), zmien bit,
// zapisz — bez sprawdzania wyniku odczytu.
void Adafruit_MCP23X17::writeBit(uint8_t r, uint8_t bit, bool v) {
  uint8_t val = 0xFF;
  if (!readRegs(r, &val, 1)) val = 0xFF;
  if (v) val |= (uint8_t)(1u << bit);
  else val &= (uint8_t)~(1u << bit);
  writeRegs(r, &val, 1);
}

void Adafruit_MCP23X17::pinMode(uint8_t pin, uint8_t mode) {
  const uint8_t port = pin < 8 ? 0 : 1;
  writeBit(reg(MCP23XXX_IODIR, port), pin % 8, mode != OUTPUT);
  writeBit(reg(MCP23XXX_GPPU, port), pin % 8, mode == INPUT_PULLUP);
}

uint8_t Adafruit_MCP23X17::digitalRead(uint8_t pin) {
  uint8_t v = 0xFF;
  if (!readRegs(reg(MCP23XXX_GPIO, pin < 8 ? 0 : 1), &v, 1)) v = 0xFF;
  return ((v >> (pin % 8)) & 1) ? HIGH : LOW;
}

void Adafruit_MCP23X17::digitalWrite(uint8_t pin, uint8_t value) {
  writeBit(reg(MCP23XXX_GPIO, pin < 8 ? 0 : 1), pin % 8, value != LOW);
}

uint8_t Adafruit_MCP23X17::readGPIO(uint8_t port) {
  uint8_t v = 0xFF;
  if (!readRegs(reg(MCP23XXX_GPIO, port), &v, 1)) v = 0xFF;
  return v;
}

void Adafruit_MCP23X17::writeGPIO(uint8_t value, uint8_t port) {
  writeRegs(reg(MCP23XXX_GPIO, port), &value, 1);
}

uint16_t Adafruit_MCP23X17::readGPIOAB() {
  uint8_t b[2];
  if (!readRegs(reg(MCP23XXX_GPIO, 0), b, 2)) return 0xFFFF;
  return (uint16_t)(b[0] | (b[1] << 8));  // LSBFIRST jak w BusIO
}

void Adafruit_MCP23X17::writeGPIOAB(uint16_t value) {
  const uint8_t b[2] = {(uint8_t)(value & 0xFF), (uint8_t)(value >> 8)};
  writeRegs(reg(MCP23XXX_GPIO, 0), b, 2);
}
