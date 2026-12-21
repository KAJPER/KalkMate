#pragma once
// ===========================================================================
// KalkMate — OLED SSD1322 256x64 (4-wire HW SPI) na bibliotece C u8g2
// (komponent components/u8g2) + driver/spi_master.h. Zamiennik klas z
// U8g2lib.h (Arduino): U8G2 + U8G2_SSD1322_NHD_256X64_F_4W_HW_SPI, ten sam
// konstruktor i podzbior metod uzywany w ../src. Struktura u8x8_t jest ta
// sama co w Arduino (U8X8_USE_PINS), wiec hooki z ui_kit.h / main.cpp
// (podmiana byte_cb/display_cb, display_info) dzialaja bez zmian.
//
// SPI: SPI2 (FSPI — to samo co obiekt SPI w Arduino-ESP32), bez DMA, porcje
// po 64 B (jak SPI.writeBytes w Arduino), tryb SPI z display_info (0),
// zegar = u8x8->bus_clock (setBusClock(); 0 -> sck_clock_hz = 10 MHz).
// CS/DC/RES# to zwykle GPIO sterowane przez u8x8 (jak w Arduino — CS nie
// jest sprzetowym CS magistrali).
// Kolejnosc zasilania (CLAUDE.md): boost GPIO47 HIGH + ~20 ms robi
// firmware PRZED initDisplay()/begin(); SPI.begin(18, -1, 11, 15) jak w
// main.cpp (opcjonalne — begin bez SPI.begin() uzyje pinow plytki).
// ===========================================================================
#include <cstdint>

#include "u8g2.h"
#include "kalk/core.h"

// Piny OLED na PCB v4 (CLAUDE.md).
#define KALK_OLED_PIN_SCK 18
#define KALK_OLED_PIN_MOSI 11
#define KALK_OLED_PIN_CS 15
#define KALK_OLED_PIN_DC 2
#define KALK_OLED_PIN_RES 4

// Minimalny SPIClass: tylko inicjalizacja magistrali (jak SPI.begin w
// Arduino — drugie wywolanie nic nie robi). Transfery robi callback u8x8.
class SPIClass {
 public:
  // sck/mosi < 0 -> piny OLED plytki (w Arduino: domyslne piny devkitc).
  // miso i ss ignorowane (OLED tylko zapisuje; ss nie byl sprzetowym CS).
  bool begin(int8_t sck = -1, int8_t miso = -1, int8_t mosi = -1, int8_t ss = -1);
  void end();
  bool started() const { return started_; }

 private:
  bool started_ = false;
};
extern SPIClass SPI;

extern "C" {
// Callbacki u8x8 dla ESP-IDF (odpowiedniki u8x8_byte_arduino_hw_spi i
// u8x8_gpio_and_delay_arduino).
uint8_t kalk_u8x8_byte_hw_spi(u8x8_t* u8x8, uint8_t msg, uint8_t arg_int, void* arg_ptr);
uint8_t kalk_u8x8_gpio_and_delay(u8x8_t* u8x8, uint8_t msg, uint8_t arg_int, void* arg_ptr);
}

class U8G2 {
 protected:
  u8g2_t u8g2;

 public:
  U8G2() { u8x8_utf8_init(u8g2_GetU8x8(&u8g2)); }
  u8x8_t* getU8x8() { return u8g2_GetU8x8(&u8g2); }
  u8g2_t* getU8g2() { return &u8g2; }

  void setBusClock(uint32_t clock_speed) { u8g2_GetU8x8(&u8g2)->bus_clock = clock_speed; }
  uint8_t getCols() { return u8x8_GetCols(u8g2_GetU8x8(&u8g2)); }
  uint8_t getRows() { return u8x8_GetRows(u8g2_GetU8x8(&u8g2)); }

  // ---- inicjalizacja / panel ----
  void initDisplay() { u8g2_InitDisplay(&u8g2); }
  void initInterface() { u8g2_InitInterface(&u8g2); }
  void clearDisplay() { u8g2_ClearDisplay(&u8g2); }
  void setPowerSave(uint8_t is_enable) { u8g2_SetPowerSave(&u8g2, is_enable); }
  void sleepOn() { u8g2_SetPowerSave(&u8g2, 1); }
  void sleepOff() { u8g2_SetPowerSave(&u8g2, 0); }
  void setFlipMode(uint8_t mode) { u8g2_SetFlipMode(&u8g2, mode); }
  void setContrast(uint8_t value) { u8g2_SetContrast(&u8g2, value); }
  void setDisplayRotation(const u8g2_cb_t* cb) { u8g2_SetDisplayRotation(&u8g2, cb); }
  // Jak Arduino: initDisplay + clearDisplay + power on.
  bool begin() {
    initDisplay();
    clearDisplay();
    setPowerSave(0);
    return true;
  }
  void beginSimple() { initDisplay(); }

  // ---- bufor ----
  void clearBuffer() { u8g2_ClearBuffer(&u8g2); }
  void sendBuffer() { u8g2_SendBuffer(&u8g2); }
  void clear() { clearDisplay(); clearBuffer(); }
  void firstPage() { u8g2_FirstPage(&u8g2); }
  uint8_t nextPage() { return u8g2_NextPage(&u8g2); }
  uint8_t* getBufferPtr() { return u8g2_GetBufferPtr(&u8g2); }
  uint8_t getBufferTileHeight() { return u8g2_GetBufferTileHeight(&u8g2); }
  uint8_t getBufferTileWidth() { return u8g2_GetBufferTileWidth(&u8g2); }
  void updateDisplayArea(uint8_t tx, uint8_t ty, uint8_t tw, uint8_t th) { u8g2_UpdateDisplayArea(&u8g2, tx, ty, tw, th); }
  void updateDisplay() { u8g2_UpdateDisplay(&u8g2); }
  u8g2_uint_t getDisplayHeight() { return u8g2_GetDisplayHeight(&u8g2); }
  u8g2_uint_t getDisplayWidth() { return u8g2_GetDisplayWidth(&u8g2); }

  // ---- clip ----
  void setMaxClipWindow() { u8g2_SetMaxClipWindow(&u8g2); }
  void setClipWindow(u8g2_uint_t x0, u8g2_uint_t y0, u8g2_uint_t x1, u8g2_uint_t y1) { u8g2_SetClipWindow(&u8g2, x0, y0, x1, y1); }

  // ---- grafika ----
  void setDrawColor(uint8_t c) { u8g2_SetDrawColor(&u8g2, c); }
  uint8_t getDrawColor() { return u8g2_GetDrawColor(&u8g2); }
  void drawPixel(u8g2_uint_t x, u8g2_uint_t y) { u8g2_DrawPixel(&u8g2, x, y); }
  void drawHLine(u8g2_uint_t x, u8g2_uint_t y, u8g2_uint_t w) { u8g2_DrawHLine(&u8g2, x, y, w); }
  void drawVLine(u8g2_uint_t x, u8g2_uint_t y, u8g2_uint_t h) { u8g2_DrawVLine(&u8g2, x, y, h); }
  void drawFrame(u8g2_uint_t x, u8g2_uint_t y, u8g2_uint_t w, u8g2_uint_t h) { u8g2_DrawFrame(&u8g2, x, y, w, h); }
  void drawRFrame(u8g2_uint_t x, u8g2_uint_t y, u8g2_uint_t w, u8g2_uint_t h, u8g2_uint_t r) { u8g2_DrawRFrame(&u8g2, x, y, w, h, r); }
  void drawBox(u8g2_uint_t x, u8g2_uint_t y, u8g2_uint_t w, u8g2_uint_t h) { u8g2_DrawBox(&u8g2, x, y, w, h); }
  void drawRBox(u8g2_uint_t x, u8g2_uint_t y, u8g2_uint_t w, u8g2_uint_t h, u8g2_uint_t r) { u8g2_DrawRBox(&u8g2, x, y, w, h, r); }
  void drawCircle(u8g2_uint_t x0, u8g2_uint_t y0, u8g2_uint_t rad, uint8_t opt = U8G2_DRAW_ALL) { u8g2_DrawCircle(&u8g2, x0, y0, rad, opt); }
  void drawDisc(u8g2_uint_t x0, u8g2_uint_t y0, u8g2_uint_t rad, uint8_t opt = U8G2_DRAW_ALL) { u8g2_DrawDisc(&u8g2, x0, y0, rad, opt); }
  void drawEllipse(u8g2_uint_t x0, u8g2_uint_t y0, u8g2_uint_t rx, u8g2_uint_t ry, uint8_t opt = U8G2_DRAW_ALL) { u8g2_DrawEllipse(&u8g2, x0, y0, rx, ry, opt); }
  void drawFilledEllipse(u8g2_uint_t x0, u8g2_uint_t y0, u8g2_uint_t rx, u8g2_uint_t ry, uint8_t opt = U8G2_DRAW_ALL) { u8g2_DrawFilledEllipse(&u8g2, x0, y0, rx, ry, opt); }
  void drawLine(u8g2_uint_t x1, u8g2_uint_t y1, u8g2_uint_t x2, u8g2_uint_t y2) { u8g2_DrawLine(&u8g2, x1, y1, x2, y2); }
  void drawTriangle(int16_t x0, int16_t y0, int16_t x1, int16_t y1, int16_t x2, int16_t y2) { u8g2_DrawTriangle(&u8g2, x0, y0, x1, y1, x2, y2); }
  void setBitmapMode(uint8_t is_transparent) { u8g2_SetBitmapMode(&u8g2, is_transparent); }
  void drawBitmap(u8g2_uint_t x, u8g2_uint_t y, u8g2_uint_t cnt, u8g2_uint_t h, const uint8_t* bitmap) { u8g2_DrawBitmap(&u8g2, x, y, cnt, h, bitmap); }
  void drawXBM(u8g2_uint_t x, u8g2_uint_t y, u8g2_uint_t w, u8g2_uint_t h, const uint8_t* bitmap) { u8g2_DrawXBM(&u8g2, x, y, w, h, bitmap); }
  void drawXBMP(u8g2_uint_t x, u8g2_uint_t y, u8g2_uint_t w, u8g2_uint_t h, const uint8_t* bitmap) { u8g2_DrawXBMP(&u8g2, x, y, w, h, bitmap); }

  // ---- tekst ----
  void setFont(const uint8_t* font) { u8g2_SetFont(&u8g2, font); }
  void setFontMode(uint8_t is_transparent) { u8g2_SetFontMode(&u8g2, is_transparent); }
  void setFontDirection(uint8_t dir) { u8g2_SetFontDirection(&u8g2, dir); }
  void setFontPosBaseline() { u8g2_SetFontPosBaseline(&u8g2); }
  void setFontPosTop() { u8g2_SetFontPosTop(&u8g2); }
  void setFontPosBottom() { u8g2_SetFontPosBottom(&u8g2); }
  void setFontPosCenter() { u8g2_SetFontPosCenter(&u8g2); }
  int8_t getAscent() { return u8g2_GetAscent(&u8g2); }
  int8_t getDescent() { return u8g2_GetDescent(&u8g2); }
  int8_t getMaxCharHeight() { return u8g2_GetMaxCharHeight(&u8g2); }
  int8_t getMaxCharWidth() { return u8g2_GetMaxCharWidth(&u8g2); }
  u8g2_uint_t drawGlyph(u8g2_uint_t x, u8g2_uint_t y, uint16_t encoding) { return u8g2_DrawGlyph(&u8g2, x, y, encoding); }
  u8g2_uint_t drawStr(u8g2_uint_t x, u8g2_uint_t y, const char* s) { return u8g2_DrawStr(&u8g2, x, y, s); }
  u8g2_uint_t drawUTF8(u8g2_uint_t x, u8g2_uint_t y, const char* s) { return u8g2_DrawUTF8(&u8g2, x, y, s); }
  u8g2_uint_t getStrWidth(const char* s) { return u8g2_GetStrWidth(&u8g2, s); }
  u8g2_uint_t getUTF8Width(const char* s) { return u8g2_GetUTF8Width(&u8g2, s); }
};

class U8G2_SSD1322_NHD_256X64_F_4W_HW_SPI : public U8G2 {
 public:
  U8G2_SSD1322_NHD_256X64_F_4W_HW_SPI(const u8g2_cb_t* rotation, uint8_t cs, uint8_t dc,
                                      uint8_t reset = U8X8_PIN_NONE) {
    u8g2_Setup_ssd1322_nhd_256x64_f(&u8g2, rotation, kalk_u8x8_byte_hw_spi, kalk_u8x8_gpio_and_delay);
    u8x8_t* u = getU8x8();
    u8x8_SetPin(u, U8X8_PIN_CS, cs);
    u8x8_SetPin(u, U8X8_PIN_DC, dc);
    u8x8_SetPin(u, U8X8_PIN_RESET, reset);
  }
};
