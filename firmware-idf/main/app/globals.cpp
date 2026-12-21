// app/globals.cpp — globalny kontekst aplikacji: obiekt wyswietlacza, debounce
// menu (btnPressed) i hooki dla input/remote_session/device_account.
// Port z src/main.cpp.
#include "app/globals.h"

#include "app/settings.h"
#include "hw/input.h"

// === OLED — piny PCB v4 (ESP32-S3) ===
//   SCK=18, MOSI=11, CS=15, DC=2, RST=4
// U8G2 hardware SPI uzywa magistrali SPI2; app/app.cpp wymusza piny przez
// SPI.begin() PRZED u8g2.initDisplay()/begin().
U8G2_SSD1322_NHD_256X64_F_4W_HW_SPI u8g2(
    U8G2_R2, /*cs=*/KALK_OLED_PIN_CS, /*dc=*/KALK_OLED_PIN_DC, /*reset=*/KALK_OLED_PIN_RES
);

// Debounce nawigacji w menu (oddzielny od debounce klawiatury matrycowej).
static unsigned long lastPress = 0;
#define DEBOUNCE_MS 200

bool btnPressed(int pin) {
    if (inputBtn(pin) == LOW) {
        if (millis() - lastPress > DEBOUNCE_MS) {
            lastPress = millis();
            return true;
        }
    }
    return false;
}

// remote_session potrzebuje surowego bufora ekranu (hooki z input.h w src/).
uint8_t* remoteGetScreenBuffer() { return u8g2.getBufferPtr(); }
void     remoteSendBuffer()      { u8g2.sendBuffer(); }

// Helper dla device_account (potrzebuje pelnej def kalkSettings).
const char* _accGetUnlockCode() { return kalkSettings.aiUnlockCode; }
