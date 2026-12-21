#pragma once
// =====================================================================
//  camera.h — OV2640 / OV5640 (AF) driver dla KalkMate PCB v4 (ESP32-S3)
//
//  Oba sensory na tym samym 24-pin FFC i tych samych pinach. esp_camera
//  sam rozpoznaje sensor (OV2640 SCCB 0x30, OV5640 0x3C). Ustawienie
//  "Model kamery" (Auto/OV2640/OV5640) wybiera parametry: rozdzielczosc
//  JPEG i autofocus OV5640 (firmware AF z ov5640_af_fw.h, wymaga AFVDD
//  2.8 V na pinie 23 FFC — PCB v6).
//
//  Mapowanie pinow z OV2640 24-pin FFC (Sensor 2640):
//
//   FFC pin  | OV2640    | ESP32-S3 GPIO
//   ---------+-----------+----------------
//   3        | SIO_D     | GPIO40 (I2C SDA)
//   5        | SIO_C     | GPIO39 (I2C SCL)
//   6        | RESET     | MCP23017 GPA5
//   7        | VSYNC     | GPIO5
//   8        | PWDN      | MCP23017 GPA6
//   9        | HREF      | GPIO6
//   12       | Y9 (D7)   | GPIO16
//   13       | XCLK      | GPIO7
//   14       | Y8 (D6)   | GPIO17
//   16       | Y7 (D5)   | GPIO8
//   17       | PCLK      | GPIO10
//   18       | Y6 (D4)   | GPIO9
//   19       | Y2 (D0)   | GPIO14
//   20       | Y5 (D3)   | GPIO12
//   21       | Y3 (D1)   | GPIO13
//   22       | Y4 (D2)   | GPIO21
//
//  PWDN i RESET sa za ekspanderem MCP — sterujemy je przez input.h gdy
//  inputBegin() juz zainicjalizowalo MCP. Zatem camBegin() MUSI byc po
//  inputBegin().
// =====================================================================

#include <Arduino.h>
#include <esp_camera.h>
#include "cam_quality.h"       // ocena tresci zdjecia (pasy, czarne, ...)
#include <img_converters.h>   // fmt2jpg — tryb awaryjny 3 (JPEG kodowany na ESP32-S3)
#include <driver/ledc.h>
#include <driver/gpio.h>
#include "input.h"   // _inMcp (MCP23017) dla PWDN/RESET
#include "event_log.h"   // logEvent* — bufor zdarzen wysylany do serwera
#include <Wire.h>
#include <Preferences.h>
#include "ov5640_af_fw.h"

// kalkSettings jest zdefiniowany dopiero w settings_screen.h, ktory jest
// includowany PO camera.h — analogicznie do otaGetLanguage()/_accGetUnlockCode().
extern uint8_t camGetWbMode();      // 0=Auto,1=Sloneczny,2=Pochmurno,3=Biuro,4=Dom
extern int8_t  camGetBrightness();  // -2..2
extern uint8_t camGetModelPref();   // CAM_MODEL_* (ustawienie "Model kamery")

#define CAM_MODEL_AUTO    0
#define CAM_MODEL_OV2640  1
#define CAM_MODEL_OV5640  2

// PCB v4 (ESP32-S3) — wg schematu
#define CAM_PIN_VSYNC      5
#define CAM_PIN_HREF       6
#define CAM_PIN_PCLK      10
#define CAM_PIN_XCLK       7
#define CAM_PIN_D0        14   // Y2 - LSB
#define CAM_PIN_D1        13   // Y3
#define CAM_PIN_D2        21   // Y4
#define CAM_PIN_D3        12   // Y5
#define CAM_PIN_D4         9   // Y6
#define CAM_PIN_D5         8   // Y7
#define CAM_PIN_D6        17   // Y8
#define CAM_PIN_D7        16   // Y9 - MSB
#define CAM_PIN_SIOD      40   // SDA
#define CAM_PIN_SIOC      39   // SCL

// PWDN i RESET — przez ekspander MCP23017 (wg schematu PCB v4)
#define CAM_MCP_PWDN       6    // MCP GPA6 (pin 8 FFC)
#define CAM_MCP_RESET      5    // MCP GPA5 (pin 6 FFC)

static bool _camReady = false;
static uint8_t _camDetected = CAM_MODEL_AUTO;   // ostatnio wykryty sensor (AUTO = jeszcze nie)
static bool _camAfReady = false;                // firmware AF OV5640 wgrany po init
static esp_err_t _camLastInitErr = ESP_OK;      // blad ostatniego nieudanego esp_camera_init (camSelfTest)

// Sensor wykryty przy ostatnim esp_camera_init() (CAM_MODEL_AUTO = kamera
// jeszcze nie byla wlaczona od startu).
inline uint8_t camDetectedModel() { return _camDetected; }

inline const char* camModelName(uint8_t m) {
    return m == CAM_MODEL_OV5640 ? "OV5640" : m == CAM_MODEL_OV2640 ? "OV2640" : "Auto";
}

// Model, wg ktorego dobieramy parametry: wymuszony w ustawieniach albo
// wykryty. Auto przed pierwszym wykryciem -> OV2640 (UXGA dziala na obu).
static uint8_t _camModel() {
    uint8_t p = camGetModelPref();
    if (p == CAM_MODEL_OV2640 || p == CAM_MODEL_OV5640) return p;
    return _camDetected != CAM_MODEL_AUTO ? _camDetected : CAM_MODEL_OV2640;
}

// Po esp_camera_init(): zapamietaj, jaki sensor faktycznie odpowiedzial.
static void _camNoteDetected() {
    sensor_t* s = esp_camera_sensor_get();
    if (!s) return;
    uint8_t m = s->id.PID == OV5640_PID ? CAM_MODEL_OV5640
              : s->id.PID == OV2640_PID ? CAM_MODEL_OV2640 : CAM_MODEL_AUTO;
    if (m != _camDetected) logEventf("CAM", "sensor PID 0x%x", s->id.PID);
    _camDetected = m;
    uint8_t p = camGetModelPref();
    if (p != CAM_MODEL_AUTO && m != CAM_MODEL_AUTO && p != m)
        Serial.printf("[CAM] UWAGA: wymuszony %s, wykryty %s\n", camModelName(p), camModelName(m));
}

// --- Autofocus OV5640 -------------------------------------------------
// Rejestry komend firmware AF (OV5640 AF application note).
#define _CAM_AF_MAIN       0x3022
#define _CAM_AF_ACK        0x3023
#define _CAM_AF_FW_STATUS  0x3029
#define _CAM_AF_SINGLE     0x03
#define _CAM_AF_CONTINUOUS 0x04
#define _CAM_AF_RELEASE    0x08
#define _CAM_AF_ST_FOCUSED 0x10
#define _CAM_AF_ST_IDLE    0x70

static bool _camReg(sensor_t* s, int reg, uint8_t v) { return s->set_reg(s, reg, 0xff, v) >= 0; }

// Wgraj firmware AF. Rejestry 0x8000.. maja autoinkrementacje, wiec piszemy
// paczkami przez Wire (bufor 128 B = 2 B adresu + 126 B danych) — ~0.1 s
// zamiast ~2 s bajt po bajcie przez s->set_reg (4077 transakcji).
static bool _camAfLoad(sensor_t* s) {
    _camAfReady = false;
    if (!_camReg(s, 0x3000, 0x20)) return false;   // reset MCU AF
    const size_t CHUNK = 126;
    for (size_t off = 0; off < sizeof(_ov5640AfFw); off += CHUNK) {
        size_t n = sizeof(_ov5640AfFw) - off;
        if (n > CHUNK) n = CHUNK;
        uint16_t addr = 0x8000 + off;
        Wire.beginTransmission(s->slv_addr);
        Wire.write((uint8_t)(addr >> 8));
        Wire.write((uint8_t)addr);
        Wire.write(_ov5640AfFw + off, n);
        if (Wire.endTransmission() != 0) return false;
    }
    for (int r = 0x3022; r <= 0x3028; r++) _camReg(s, r, 0x00);   // komenda/ACK/parametry
    _camReg(s, _CAM_AF_FW_STATUS, 0x7f);
    _camReg(s, 0x3000, 0x00);                       // start MCU AF
    unsigned long t0 = millis();
    while (millis() - t0 < 1000) {
        if (s->get_reg(s, _CAM_AF_FW_STATUS, 0xff) == _CAM_AF_ST_IDLE) {
            _camAfReady = true;
            return true;
        }
        delay(5);
    }
    return false;
}

// Wyslij komende do firmware AF i czekaj na potwierdzenie (ACK -> 0).
static bool _camAfCmd(sensor_t* s, uint8_t cmd, uint32_t timeoutMs) {
    if (!_camReg(s, _CAM_AF_ACK, 0x01) || !_camReg(s, _CAM_AF_MAIN, cmd)) return false;
    unsigned long t0 = millis();
    while (millis() - t0 < timeoutMs) {
        if (s->get_reg(s, _CAM_AF_ACK, 0xff) == 0) return true;
        delay(5);
    }
    return false;
}

// Po init: dla OV5640 wgraj firmware AF i (podglad) wlacz ciagly AF.
static void _camAfSetup(bool continuous) {
    _camAfReady = false;
    if (_camModel() != CAM_MODEL_OV5640) return;
    sensor_t* s = esp_camera_sensor_get();
    if (!s) return;
    unsigned long t0 = millis();
    if (!_camAfLoad(s)) {
        Serial.println("[CAM] AF firmware load FAILED");
        logEventf("CAM", "AF fw load failed");
        return;
    }
    // Ciagly AF bez czekania na ACK — firmware przyjmuje komendy co klatke,
    // a czekanie (do 1 s) tylko opoznialo start podgladu.
    if (continuous && !(_camReg(s, _CAM_AF_ACK, 0x01) && _camReg(s, _CAM_AF_MAIN, _CAM_AF_CONTINUOUS)))
        Serial.println("[CAM] AF continuous FAILED");
    Serial.printf("[CAM] AF ready (%lu ms)\n", millis() - t0);
}

// Pojedyncze ustawienie ostrosci przed zdjeciem. true = ostro.
// Przy SINGLE firmware zeruje ACK dopiero PO calym przeszukaniu zakresu
// soczewki (kroki co klatke, slychac tykanie VCM). W QXGA przy ~4 kl/s nie
// konczylo sie nawet w 5 s — stad podwojony PLL w camBegin() (~9 kl/s).
static bool _camAfFocusOnce() {
    sensor_t* s = esp_camera_sensor_get();
    if (!_camAfReady || !s) return false;
    unsigned long t0 = millis();
    bool acked = _camAfCmd(s, _CAM_AF_RELEASE, 500) && _camAfCmd(s, _CAM_AF_SINGLE, 5000);
    int st = s->get_reg(s, _CAM_AF_FW_STATUS, 0xff);
    bool ok = acked && st == _CAM_AF_ST_FOCUSED;
    Serial.printf("[CAM] AF %s (%lu ms, status 0x%02x)\n",
                  ok ? "focused" : acked ? "NOT FOCUSED" : "TIMEOUT", millis() - t0, st);
    if (!ok) logEventf("CAM", "AF %s %lums st=0x%02x", acked ? "nofocus" : "timeout", millis() - t0, st);
    return ok;
}

// --- Przeniesienie ostrosci z podgladu do zdjecia (fw 2.2.3) -----------
// Podglad (grayscale QQVGA) ma ciagly AF i soczewka jest juz ustawiona, ale
// przejscie na JPEG to pelny esp_camera_init() z resetem sensora — pozycja
// soczewki i firmware AF przepadaja, a pojedynczy AF w QXGA (~9 kl/s)
// przeszukiwal caly zakres od nowa: 2-5 s stojacego ekranu przy kazdym
// zdjeciu. Teraz przed camEnd() podgladu odczytujemy pozycje VCM (prad
// cewki, 10 bitow: 0x3603[5:0] = bity 9..4, 0x3602[7:4] = bity 3..0), a po
// starcie trybu JPEG i wgraniu firmware AF (stan bezczynny — firmware nie
// rusza soczewki) wpisujemy ja z powrotem i pomijamy przeszukiwanie.
// Pozycja 0 (soczewka w spoczynku / nieudany odczyt) = zwykly AF jak dotad.
// KALK_CAM_FOCUS_HANDOFF=0 w build_flags wylacza.
#ifndef KALK_CAM_FOCUS_HANDOFF
#define KALK_CAM_FOCUS_HANDOFF 1
#endif
static uint8_t camJpegMode();              // nizej: tryby awaryjne zdjecia
static int16_t _camFocusPos = -1;          // pozycja VCM z podgladu (-1 = brak)
static int16_t _camFocusKeep = -1;         // kopia na powtorke w trybie awaryjnym (camJpegModeFallback)
static bool    _camFocusHandoffUsed = false;   // zdjecie dostalo pozycje z podgladu

inline void camSaveFocus() {
    _camFocusPos = _camFocusKeep = -1;
#if KALK_CAM_FOCUS_HANDOFF
    if (!_camReady || !_camAfReady) return;
    sensor_t* s = esp_camera_sensor_get();
    if (!s || s->id.PID != OV5640_PID) return;
    // Tryby surowe (3+) sa za wolne na pelny AF przy zdjeciu (krok co klatke,
    // zawsze timeout 5 s) — tam poczekaj na ostrosc jeszcze w podgladzie.
    const bool slowMode = camJpegMode() >= 3;
    if (slowMode) {
        const unsigned long tf = millis();
        while (millis() - tf < 2500 && s->get_reg(s, _CAM_AF_FW_STATUS, 0xff) != _CAM_AF_ST_FOCUSED) delay(20);
    }
    const int hi = s->get_reg(s, 0x3603, 0xff);
    const int lo = s->get_reg(s, 0x3602, 0xff);
    if (hi < 0 || lo < 0) return;
    const int pos = ((hi & 0x3f) << 4) | ((lo >> 4) & 0x0f);
    // fw 2.2.14: tylko gdy ciagly AF podgladu zglasza "ostro" (0x3029 = 0x10).
    // Test 2026-12-14: OK po ~1.3 s podgladu — AF jeszcze szukal, przeniesiona
    // pozycja byla na bliska odleglosc, a kadr daleko -> cale zdjecie nieostre.
    // W trakcie szukania zdjecie robi pelny AF (wolniej, ale ostro).
    const int st = s->get_reg(s, _CAM_AF_FW_STATUS, 0xff);
    const bool focused = st == _CAM_AF_ST_FOCUSED;
    Serial.printf("[CAM] ostrosc z podgladu: VCM=%d (0x3603=0x%02x 0x3602=0x%02x) AF=0x%02x%s\n",
                  pos, hi, lo, st, focused ? "" : " — jeszcze szuka, zdjecie z pelnym AF");
    if (pos > 0 && (focused || slowMode)) _camFocusPos = (int16_t)pos;
    if (pos > 0) _camFocusKeep = (int16_t)pos;   // awaryjnie lepsza pozycja przyblizona niz zadna
#endif
}

static bool _camApplyFocusHandoff(sensor_t* s) {
    _camFocusHandoffUsed = false;
#if KALK_CAM_FOCUS_HANDOFF
    if (_camFocusPos <= 0 || !_camAfReady || !s) return false;
    const int pos = _camFocusPos;
    _camFocusPos = -1;   // jednorazowo — kolejne zdjecie bierze swiezy odczyt z podgladu
    const int hi = s->get_reg(s, 0x3603, 0xff);
    const int lo = s->get_reg(s, 0x3602, 0xff);
    if (hi < 0 || lo < 0) return false;
    const bool ok = _camReg(s, 0x3603, (uint8_t)((hi & 0xc0) | ((pos >> 4) & 0x3f))) &&
                    _camReg(s, 0x3602, (uint8_t)((lo & 0x0f) | ((pos & 0x0f) << 4)));
    const int rhi = s->get_reg(s, 0x3603, 0xff), rlo = s->get_reg(s, 0x3602, 0xff);
    const int back = ((rhi & 0x3f) << 4) | ((rlo >> 4) & 0x0f);
    Serial.printf("[CAM] ostrosc przeniesiona: VCM=%d (odczyt %d)\n", pos, back);
    if (!ok || back != pos) {
        logEventf("CAM", "focus handoff fail %d->%d", pos, back);
        return false;
    }
    _camFocusHandoffUsed = true;
    return true;
#else
    (void)s;
    return false;
#endif
}

// --- Przeniesienie balansu bieli z podgladu do zdjecia (fw 2.2.5) -------
// Po resecie sensora (przejscie podglad -> JPEG) automatyczny balans bieli
// startuje od zera i w ~3 klatkach do zdjecia nie zdazy sie ustawic —
// zdjecia wychodzily pomaranczowe pod ciepla lampa. Przed camEnd() podgladu
// odczytujemy biezace wzmocnienia R/G/B, a w trybie JPEG ustawiamy je recznie
// (0x3406 bit0 = 1) na czas tego jednego zdjecia (kolejny init i tak wraca
// do automatu).
// OV5640: biezace wzmocnienia AWB (12 bit) w 0x519F..0x51A4 (R, G, B; starszy
// bajt [3:0], mlodszy), reczne w 0x3400..0x3405. 0x400 = 1.0x. Odczyt
// z obu miejsc — bierzemy pierwszy wiarygodny (nie same 0x400 = AWB nic nie
// policzyl, np. gdy podglad w odcieniach szarosci go nie uruchamia).
// Tylko przy ustawieniu "Balans bieli: Auto". KALK_CAM_AWB_HANDOFF=0 wylacza.
#ifndef KALK_CAM_AWB_HANDOFF
#define KALK_CAM_AWB_HANDOFF 1
#endif
static uint16_t _camAwb[3] = {0, 0, 0};   // R, G, B z podgladu (0 = brak)
static uint16_t _camAwbKeep[3] = {0, 0, 0};

static bool _camReadGain3(sensor_t* s, int base, uint16_t out[3]) {
    for (int i = 0; i < 3; i++) {
        const int hi = s->get_reg(s, base + i * 2, 0xff);
        const int lo = s->get_reg(s, base + i * 2 + 1, 0xff);
        if (hi < 0 || lo < 0) return false;
        out[i] = (uint16_t)(((hi & 0x0f) << 8) | lo);
    }
    return true;
}

static bool _camGainsPlausible(const uint16_t g[3]) {
    bool allUnity = true;
    for (int i = 0; i < 3; i++) {
        if (g[i] < 0x100 || g[i] > 0xC00) return false;   // 0.25x .. 3x
        if (g[i] != 0x400) allUnity = false;
    }
    return !allUnity;
}

// --- Przeniesienie ekspozycji z podgladu do zdjecia (fw 2.2.11) ---------
// Po resecie sensora automat ekspozycji (AEC/AGC) startuje od zera — dlatego
// przed zdjeciem bylo 3 klatki rozgrzewki (~1.3 s w QXGA). Teraz zapamietujemy
// ekspozycje i wzmocnienie z podgladu i wpisujemy je recznie w trybie JPEG
// (0x3503 = 0x03: reczne AEC i AGC na czas tego jednego zdjecia).
// Ekspozycja w rejestrach jest w LINIACH obrazu, a podglad i zdjecie maja
// inny zegar i dlugosc linii — przeliczamy przez czas (jak sterownik OV5640
// w Linuksie, ov5640_set_mode_exposure_calc):
//   linie_zdj = linie_podgl * (binning ? 2 : 1) * sysclk_zdj / sysclk_podgl
//               * HTS_podgl / HTS_zdj
// Ten sam CZAS naswietlania = brak dodatkowego rozmazania i pasow od
// migotania swiatla (AEC podgladu dobral go pod 50 Hz). Gdy linii za duzo na
// klatke zdjecia (VTS), skracamy czas i podnosimy wzmocnienie.
// KALK_CAM_AEC_HANDOFF=0 wylacza; KALK_CAM_AEC_WARMUP = klatki po wpisaniu
// (rejestry ekspozycji dzialaja od nastepnej klatki).
#ifndef KALK_CAM_AEC_HANDOFF
#define KALK_CAM_AEC_HANDOFF 1
#endif
#ifndef KALK_CAM_AEC_WARMUP
#define KALK_CAM_AEC_WARMUP 2
#endif
// fw 2.2.12: mnoznik za binning podgladu. Linux (ov5640.c) mnozy x2, ale
// w esp32-camera (QQVGA) dawalo to 2x za dlugi czas -> przepalone zdjecia
// (test 2026-12-11: podglad 885 linii ~91 ms, zdjecie wychodzilo ~180 ms
// obciete do klatki + wieksze wzmocnienie). 1 = ten sam czas co podglad.
#ifndef KALK_CAM_AEC_BIN_FACTOR
#define KALK_CAM_AEC_BIN_FACTOR 1
#endif
// Najdluzszy czas naswietlania zdjecia (ms). Dluzszy czas z podgladu (ciemno)
// zamieniamy na wzmocnienie — wiecej szumu, ale mniej rozmazania od ruchu
// reki; AI lepiej czyta zaszumiony tekst niz rozmazany. Wzmocnienie najwyzej
// KALK_CAM_MAX_GAIN16 (16 = 1x); gdy nie wystarcza, czas zostaje dluzszy.
// fw 2.2.13: 30 ms (bylo 50) — test 2026-12-11 w ciemnym pokoju: przy 50 ms
// z reki nadal podwojne krawedzie liter (podglad caly czas na maksimum
// ~91 ms). Przy 30 ms wzmocnienie ~5x, wciaz ponizej sufitu 10x.
#ifndef KALK_CAM_MAX_EXPOSURE_MS
#define KALK_CAM_MAX_EXPOSURE_MS 30
#endif
// fw 2.2.14: 6x (bylo 10x) — przy ~10x pionowe paski szumu kolumnowego
// (test 2026-12-14). Ponad to czas naswietlania sie wydluza.
#ifndef KALK_CAM_MAX_GAIN16
#define KALK_CAM_MAX_GAIN16 96     // 6x
#endif
#define _CAM_XCLK_HZ 10000000.0   // = config.xclk_freq_hz
struct _CamAecState {
    bool     valid;
    uint32_t lines;     // ekspozycja w liniach (bez 4 bitow ulamka)
    uint16_t gain16;    // wzmocnienie * 16
    uint32_t hts;
    double   sysclk;    // wzgledny zegar (XCLK sie skraca)
    bool     binning;
};
static _CamAecState _camAec = {false, 0, 0, 0, 0, false};
static _CamAecState _camAecKeep = {false, 0, 0, 0, 0, false};
static bool _camAecHandoffUsed = false;

static int _camR(sensor_t* s, int reg) { return s->get_reg(s, reg, 0xff); }

// Zegar systemowy sensora wzgledem XCLK (ov5640_get_sysclk z Linuksa).
static double _camSysclkRel(sensor_t* s) {
    const int r3034 = _camR(s, 0x3034), r3035 = _camR(s, 0x3035), r3036 = _camR(s, 0x3036),
              r3037 = _camR(s, 0x3037), r3108 = _camR(s, 0x3108);
    if (r3034 < 0 || r3035 < 0 || r3036 < 0 || r3037 < 0 || r3108 < 0) return 0;
    int bitDiv2x = 1;
    const int b = r3034 & 0x0f;
    if (b == 8 || b == 10) bitDiv2x = b / 2;
    int sysdiv = (r3035 >> 4) & 0x0f;
    if (sysdiv == 0) sysdiv = 16;
    const int mult = r3036;
    int prediv = r3037 & 0x0f;
    if (prediv == 0) prediv = 1;
    const int pllRdiv = ((r3037 >> 4) & 0x01) + 1;
    static const int sclkRdivMap[4] = {1, 2, 4, 8};
    const int sclkRdiv = sclkRdivMap[r3108 & 0x03];
    return (double)mult / prediv / sysdiv / pllRdiv * 2.0 / bitDiv2x / sclkRdiv;
}

inline void camSaveAec() {
    _camAec.valid = _camAecKeep.valid = false;
#if KALK_CAM_AEC_HANDOFF
    if (!_camReady) return;
    sensor_t* s = esp_camera_sensor_get();
    if (!s || s->id.PID != OV5640_PID) return;
    const int e0 = _camR(s, 0x3500), e1 = _camR(s, 0x3501), e2 = _camR(s, 0x3502);
    const int g0 = _camR(s, 0x350A), g1 = _camR(s, 0x350B);
    const int h0 = _camR(s, 0x380C), h1 = _camR(s, 0x380D);
    const int bin = _camR(s, 0x3821);
    if (e0 < 0 || e1 < 0 || e2 < 0 || g0 < 0 || g1 < 0 || h0 < 0 || h1 < 0 || bin < 0) return;
    _camAec.lines   = ((((uint32_t)e0 & 0x0f) << 16) | ((uint32_t)e1 << 8) | (uint32_t)e2) >> 4;
    _camAec.gain16  = (uint16_t)(((g0 & 0x03) << 8) | g1);
    _camAec.hts     = ((uint32_t)h0 << 8) | (uint32_t)h1;
    _camAec.sysclk  = _camSysclkRel(s);
    _camAec.binning = (bin & 0x01) != 0;
    Serial.printf("[CAM] AEC podglad: linie=%lu gain16=%u HTS=%lu sysclk=%.3f bin=%d\n",
                  (unsigned long)_camAec.lines, _camAec.gain16, (unsigned long)_camAec.hts,
                  _camAec.sysclk, (int)_camAec.binning);
    _camAec.valid = _camAec.lines > 0 && _camAec.gain16 >= 16 && _camAec.hts > 0 && _camAec.sysclk > 0;
    _camAecKeep = _camAec;
#endif
}

static void _camApplyAecHandoff(sensor_t* s) {
    _camAecHandoffUsed = false;
#if KALK_CAM_AEC_HANDOFF
    if (!s || !_camAec.valid) return;
    _camAec.valid = false;   // jednorazowo
    const int h0 = _camR(s, 0x380C), h1 = _camR(s, 0x380D), v0 = _camR(s, 0x380E), v1 = _camR(s, 0x380F);
    const double capSys = _camSysclkRel(s);
    if (h0 < 0 || h1 < 0 || v0 < 0 || v1 < 0 || capSys <= 0) return;
    const uint32_t capHts = ((uint32_t)h0 << 8) | (uint32_t)h1;
    const uint32_t capVts = ((uint32_t)v0 << 8) | (uint32_t)v1;
    if (!capHts || capVts < 16) return;
    double lines = (double)_camAec.lines * (_camAec.binning ? (double)KALK_CAM_AEC_BIN_FACTOR : 1.0)
                 * capSys / _camAec.sysclk * (double)_camAec.hts / (double)capHts;
    double gain = _camAec.gain16;
    // Czas linii zdjecia w ms (sysclk wzgledny * XCLK = zegar pikseli sensora).
    const double lineMs = (double)capHts / (capSys * _CAM_XCLK_HZ) * 1000.0;
    const double prevMs = lines * lineMs;
    // Limit czasu (rozmazanie od reki) — reszta na wzmocnienie, do sufitu.
    double maxLines = (double)(capVts - 4);
    const double limLines = (double)KALK_CAM_MAX_EXPOSURE_MS / lineMs;
    if (limLines < maxLines) maxLines = limLines;
    if (lines > maxLines) {
        double g = gain * lines / maxLines;
        if (g > KALK_CAM_MAX_GAIN16) {   // za ciemno na limit czasu — wydluz czas
            g = gain > KALK_CAM_MAX_GAIN16 ? gain : KALK_CAM_MAX_GAIN16;
            double need = lines * gain / g;
            const double frameLines = (double)(capVts - 4);
            maxLines = need < frameLines ? need : frameLines;
            g = gain * lines / maxLines;
        }
        gain = g;
        lines = maxLines;
    }
    if (lines < 1) lines = 1;
    if (gain > 0x3FF) gain = 0x3FF;
    const uint32_t L = (uint32_t)(lines + 0.5);
    const uint16_t G = (uint16_t)(gain + 0.5);
    // Rozsadnosc: zly odczyt rejestrow nie moze dac zdjecia calego czarnego/bialego.
    const double ratio = lines / (double)_camAec.lines;
    if (ratio > 64.0 || ratio < 1.0 / 64.0) {
        Serial.printf("[CAM] AEC: przeliczenie poza zakresem (x%.2f) — automat\n", ratio);
        logEventf("CAM", "AEC handoff ratio %.2f", ratio);
        return;
    }
    const uint32_t v = L << 4;
    const bool ok = _camReg(s, 0x3503, 0x03) &&                       // reczne AEC + AGC
                    _camReg(s, 0x3500, (uint8_t)((v >> 16) & 0x0f)) &&
                    _camReg(s, 0x3501, (uint8_t)((v >> 8) & 0xff)) &&
                    _camReg(s, 0x3502, (uint8_t)(v & 0xf0)) &&
                    _camReg(s, 0x350A, (uint8_t)((G >> 8) & 0x03)) &&
                    _camReg(s, 0x350B, (uint8_t)(G & 0xff));
    Serial.printf("[CAM] AEC z podgladu: %.0f ms -> %.0f ms, linie=%lu gain16=%u (HTS=%lu VTS=%lu sysclk=%.3f) %s\n",
                  prevMs, L * lineMs, (unsigned long)L, G, (unsigned long)capHts, (unsigned long)capVts, capSys,
                  ok ? "OK" : "BLAD");
    if (!ok) {
        _camReg(s, 0x3503, 0x00);   // z powrotem automat
        logEventf("CAM", "AEC handoff fail");
        return;
    }
    _camAecHandoffUsed = true;
#else
    (void)s;
#endif
}

inline void camSaveAwb() {
    _camAwb[0] = _camAwb[1] = _camAwb[2] = 0;
    _camAwbKeep[0] = _camAwbKeep[1] = _camAwbKeep[2] = 0;
#if KALK_CAM_AWB_HANDOFF
    if (!_camReady || camGetWbMode() != 0) return;
    sensor_t* s = esp_camera_sensor_get();
    if (!s || s->id.PID != OV5640_PID) return;
    uint16_t cur[3] = {0, 0, 0}, man[3] = {0, 0, 0};
    const bool okCur = _camReadGain3(s, 0x519F, cur);
    const bool okMan = _camReadGain3(s, 0x3400, man);
    Serial.printf("[CAM] AWB podglad: 0x519F R=%03x G=%03x B=%03x | 0x3400 R=%03x G=%03x B=%03x\n",
                  cur[0], cur[1], cur[2], man[0], man[1], man[2]);
    const uint16_t* g = (okCur && _camGainsPlausible(cur)) ? cur
                      : (okMan && _camGainsPlausible(man)) ? man : nullptr;
    if (g) for (int i = 0; i < 3; i++) _camAwb[i] = _camAwbKeep[i] = g[i];
#endif
}

static void _camApplyAwbHandoff(sensor_t* s) {
#if KALK_CAM_AWB_HANDOFF
    if (!s || !_camAwb[0]) return;
    uint16_t g[3] = {_camAwb[0], _camAwb[1], _camAwb[2]};
    _camAwb[0] = _camAwb[1] = _camAwb[2] = 0;   // jednorazowo
    bool ok = true;
    for (int i = 0; i < 3; i++) {
        ok &= _camReg(s, 0x3400 + i * 2, (uint8_t)((g[i] >> 8) & 0x0f));
        ok &= _camReg(s, 0x3401 + i * 2, (uint8_t)(g[i] & 0xff));
    }
    const int mode = s->get_reg(s, 0x3406, 0xff);
    ok &= mode >= 0 && _camReg(s, 0x3406, (uint8_t)(mode | 0x01));   // AWB reczny
    Serial.printf("[CAM] AWB z podgladu: R=%03x G=%03x B=%03x %s\n", g[0], g[1], g[2], ok ? "OK" : "BLAD");
    if (!ok) {
        _camReg(s, 0x3406, 0x00);   // z powrotem automat
        logEventf("CAM", "AWB handoff fail");
    }
#else
    (void)s;
#endif
}

// --- Tryb awaryjny zdjecia JPEG (fw 2.3.6) ----------------------------
// Niektore moduly OV5640 w trybie JPEG QXGA z podwojonym PLL nie oddaja zadnej
// klatki (podglad dziala): sterownik odrzuca uszkodzone klatki (brak SOI/EOI,
// przepelnienie bufora), a kazde esp_camera_fb_get() czeka 4 s — "Blad
// zdjecia" po ~24 s. Teraz pierwsza pusta klatka przerywa od razu, a zdjecie
// jest powtarzane w bezpieczniejszym trybie:
//   0 = QXGA + podwojony PLL (szybko, domyslnie),
//   1 = QXGA, PLL sterownika (2x wolniejszy sygnal na tasmie),
//   2 = UXGA (2 MP), PLL sterownika, jakosc 12,
//   3 = (fw 2.3.8) UXGA w KOLORZE jako surowy YUV422 (2 B/px, ~3.8 MB w PSRAM),
//       JPEG kodowany programowo na ESP32-S3 — dla modulow, ktorych sprzetowy
//       JPEG w ogole nie dziala (log 2026-12-19: tryby 0-2 bez klatek, a
//       podglad — surowy obraz — dziala; ok. 3 na kilkanascie kamer),
//   4 = to samo w odcieniach szarosci (1 B/px) — gdy kolor 2 MP nie przejdzie,
//   5 = (fw 2.4.0) XGA 1024x768 w szarosci: ten sam odczyt matrycy (binning)
//       i zegar co podglad — skoro podglad dziala, to i to powinno.
// fw 2.4.0: tryby 3-5 maja wlasny zegar (_camRawPll). Sterownik dla surowego
// obrazu > HVGA ustawia PLL pod XCLK 20 MHz; przy naszych 10 MHz matryca szla
// na 5 MHz (podglad: 20): w trybie 3 linia 3200 B nie miescila sie w czasie
// linii (brak klatek), w trybie 4 klatka trwala ~1.1 s i u klienta (90DA725129F8,
// 2026-12-21, podglad dobry) wychodzily same pionowe pasy.
// Dzialajacy tryb zapisywany w NVS ("kalkmate"/"camJpegMode") — nastepne
// zdjecia od razu w nim, bez straconych sekund. Razem z wersja firmware
// ("camJpegFw"): po aktualizacji probujemy znowu od trybu 0, zeby urzadzenie
// nie zostalo na zawsze w gorszym trybie.
#define CAM_JPEG_MODE_MAX 5
#define CAM_GRAY_JPEG_QUALITY 85   // fmt2jpg: 0-100, wiecej = lepiej
static int8_t _camJpegMode = -1;     // -1 = jeszcze nie wczytany
static bool   _camNoFrame = false;   // ostatnia rozgrzewka/seria: brak klatek
// Ocena tresci ostatniego zdjecia (cam_quality.h). valid = policzona.
static CamQResult _camQ;
static bool       _camQValid = false;
static uint8_t    _camQRgb[3] = {0, 0, 0};
static uint8_t    _camAfState = 0;   // ostatni pojedynczy AF: 0 = nie bylo, 1 = ostro, 2 = nie zlapal

// --- Wersja testowa (env esp32s3-camtest, -DKALK_CAM_TEST_MODES) --------
// Wymusza tryby zdjecia, zeby sprawdzic tryby awaryjne na sprawnej kamerze.
// Kolejne zdjecia ida po kolei wg _camTestSeq; 0x2N = tryb N z zegarem w
// wariancie B (_camRawClk).
// Nic nie zapisuje w NVS i nie przechodzi samo do innego trybu.
#ifdef KALK_CAM_TEST_MODES
static constexpr bool _camTestBuild = true;
static const uint8_t _camTestSeq[] = {3, 4, 5, 0x23, 0x24, 0x25, 0};
#define CAM_TEST_STEPS ((int)sizeof(_camTestSeq))
static uint8_t _camTestStep = 0;
static uint8_t _camTestForced = _camTestSeq[0];
static uint8_t camTestVariant() { return (_camTestForced & 0x20) ? 1 : 0; }
inline void camTestNext() {
    _camTestStep = (uint8_t)((_camTestStep + 1) % CAM_TEST_STEPS);
    _camTestForced = _camTestSeq[_camTestStep];
}
static uint8_t camJpegMode() { return _camTestForced & 0x0f; }
static bool camJpegModeFallback() { return false; }
#else
static constexpr bool _camTestBuild = false;
static uint8_t camTestVariant() { return 0; }

static uint8_t camJpegMode() {
    if (_camJpegMode < 0) {
        Preferences p;
        _camJpegMode = 0;
        if (p.begin("kalkmate", true)) {
            const uint8_t m = p.getUChar("camJpegMode", 0);
            char fw[16] = "";
            if (m && p.isKey("camJpegFw")) p.getString("camJpegFw", fw, sizeof(fw));
            _camJpegMode = (m > CAM_JPEG_MODE_MAX || strcmp(fw, FW_VERSION) != 0) ? 0 : m;
            p.end();
        }
    }
    return (uint8_t)_camJpegMode;
}

// Przejdz do bezpieczniejszego trybu (zapis w NVS). false = juz najbezpieczniejszy.
static bool camJpegModeFallback() {
    const uint8_t m = camJpegMode();
    if (m >= CAM_JPEG_MODE_MAX) return false;
    _camJpegMode = (int8_t)(m + 1);
    Preferences p;
    if (p.begin("kalkmate", false)) {
        p.putUChar("camJpegMode", (uint8_t)_camJpegMode);
        p.putString("camJpegFw", FW_VERSION);
        p.end();
    }
    // Ostrosc/balans/ekspozycja z podgladu sa jednorazowe i zuzyla je nieudana
    // proba — ten sam kadr, wiec przywroc je na powtorke.
    if (_camFocusKeep > 0) _camFocusPos = _camFocusKeep;
    _camAec = _camAecKeep;
    for (int i = 0; i < 3; i++) _camAwb[i] = _camAwbKeep[i];
    Serial.printf("[CAM] brak klatek JPEG w trybie %u -> tryb %d\n", (unsigned)m, (int)_camJpegMode);
    logEventf("CAM", "jpeg no frames mode %u -> %d", (unsigned)m, (int)_camJpegMode);
    return true;
}
#endif   // KALK_CAM_TEST_MODES

inline bool camLastNoFrame() { return _camNoFrame; }

// Wlacza zasilanie kamery i wybudza ja:
//   PWDN = LOW (kamera ON), RESET pulse, czekamy 20ms
static void _camPowerOn() {
    if (!_inMcpReady) return;
    _inMcp.pinMode(CAM_MCP_PWDN, OUTPUT);
    _inMcp.pinMode(CAM_MCP_RESET, OUTPUT);
    // PWDN: HIGH = power down, LOW = active
    _inMcp.digitalWrite(CAM_MCP_PWDN, LOW);
    delay(10);
    // RESET pulse: aktywny LOW
    _inMcp.digitalWrite(CAM_MCP_RESET, LOW);
    delay(5);
    _inMcp.digitalWrite(CAM_MCP_RESET, HIGH);
    delay(20);  // czas na stabilizacje po reset
}

// Wylacza kamere (oszczednosc 50mA):
static void _camPowerOff() {
    if (!_inMcpReady) return;
    _inMcp.digitalWrite(CAM_MCP_PWDN, HIGH);  // power down
}

// Wspolne pola configu (piny, SCCB, XCLK, lokalizacja bufora) — identyczne dla
// trybu JPEG (camBegin) i podgladu grayscale (camBeginPreview). pixel_format,
// frame_size, jpeg_quality, fb_count i grab_mode ustawia wolajacy.
static void _camFillCommonConfig(camera_config_t& config) {
    config.ledc_channel = LEDC_CHANNEL_0;
    config.ledc_timer   = LEDC_TIMER_0;
    config.pin_d0       = CAM_PIN_D0;
    config.pin_d1       = CAM_PIN_D1;
    config.pin_d2       = CAM_PIN_D2;
    config.pin_d3       = CAM_PIN_D3;
    config.pin_d4       = CAM_PIN_D4;
    config.pin_d5       = CAM_PIN_D5;
    config.pin_d6       = CAM_PIN_D6;
    config.pin_d7       = CAM_PIN_D7;
    config.pin_xclk     = CAM_PIN_XCLK;
    config.pin_pclk     = CAM_PIN_PCLK;
    config.pin_vsync    = CAM_PIN_VSYNC;
    config.pin_href     = CAM_PIN_HREF;
    // I2C kamery WSPOLDZIELONY z MCP23017 (oba na GPIO40+GPIO39).
    // pin_sccb_sda=-1 + sccb_i2c_port=0 mowi driver'owi: "nie inicjalizuj
    // swojego I2C, uzyj istniejacego Wire (I2C_NUM_0)". Bez tego kamera
    // przejmuje peripheral i Wire.requestFrom() na MCP23017 zwraca
    // Error 263 (ESP_FAIL) -> klawiatura przestaje dzialac.
    config.pin_sccb_sda  = -1;
    config.pin_sccb_scl  = -1;
    config.sccb_i2c_port = 0;     // I2C_NUM_0 = Arduino Wire
    config.pin_pwdn      = -1;    // przez MCP, nie GPIO
    config.pin_reset     = -1;    // przez MCP, nie GPIO
    // 10 MHz - stabilniej z WiFi (vs 20MHz). OV5640 przy 20 MHz na taśmie
    // (fw 2.1.2) dawal wyrazne pionowe paski — szybkosc odzyskujemy PLL-em
    // w sensorze (camBegin), a zegar na FFC zostaje 10 MHz.
    config.xclk_freq_hz  = 10000000;
    config.fb_location   = CAMERA_FB_IN_PSRAM; // PSRAM (8MB) dla buforow
}

// Zegar sensora OV5640 dla surowego obrazu (tryby 3-5), XCLK 10 MHz.
// SYSCLK 20 MHz = DOKLADNIE zegar podgladu (mnoznik 20, sys_div 1, pre_div 1),
// zmieniony tylko PCLK i dlugosc linii (HTS). Linia matrycy = HTS / SYSCLK musi
// pomiescic wszystkie bajty linii / PCLK (kolor 2 B/px, szary 1 B/px).
// UWAGA na sys_div > 1: set_pll zapisuje sys_div PRZED mnoznikiem. Startujemy
// z PLL sterownika 10/2, wiec sys_div 5-10 zwalnial matryce na chwile do
// 0.5-1 MHz, dalsze zapisy I2C przepadaly i kamera nie dawala zadnej klatki
// (test 2026-12-21, 90DA725129E8). Stary zegar sterownika (5 MHz) dawal na tej
// samej sprawnej kamerze pionowe pasy — jak u klienta (90DA725129F8).
struct _CamRawClk { uint8_t mult, pclkDiv; uint16_t hts; };   // hts 0 = ze sterownika
static const _CamRawClk _camRawClk[2][3] = {
    // A: PCLK 10 MHz           tryb 3 (3200 B)  tryb 4 (1600 B)  tryb 5 (1024 B)
    { {20, 4, 7000}, {20, 4, 3800}, {20, 4, 0} },
    // B (tylko wersja testowa): 3 = SYSCLK 12, PCLK 12, HTS < 4096; 4-5 = PCLK 13.3
    { {12, 2, 3800}, {20, 3, 0},    {20, 3, 0} },
};
static void _camRawPll(sensor_t* s, uint8_t mode, uint8_t variant = 0) {
    if (!s || !s->set_pll || mode < 3 || mode > 5) return;
    const _CamRawClk& c = _camRawClk[variant ? 1 : 0][mode - 3];
    // (bypass, mnoznik, sys_div, root_2x, pre_div, pclk_root, pclk_manual, pclk_div)
    s->set_pll(s, 0, c.mult, 1, 0, 1, 1, 1, c.pclkDiv);
    if (c.hts) {
        s->set_reg(s, 0x380C, 0xff, c.hts >> 8);
        s->set_reg(s, 0x380D, 0xff, c.hts & 0xff);
    }
    Serial.printf("[CAM] zegar tryb %u%c: PLL %02x %02x %02x %02x PCLK/%d HTS=%d\n", (unsigned)mode, variant ? 'B' : 'A',
                  s->get_reg(s, 0x3034, 0xff), s->get_reg(s, 0x3035, 0xff), s->get_reg(s, 0x3036, 0xff),
                  s->get_reg(s, 0x3037, 0xff), s->get_reg(s, 0x3824, 0xff),
                  (s->get_reg(s, 0x380C, 0xff) << 8) | s->get_reg(s, 0x380D, 0xff));
}

// Wspolne ustawienia sensora (AEC/AGC/AWB + orientacja 180°). Wywolac po
// esp_camera_init(). Te same wartosci dla podgladu i finalnego zdjecia, zeby
// ekspozycja i orientacja kadru sie zgadzaly.
static void _camApplyCommonSensor() {
    sensor_t* s = esp_camera_sensor_get();
    if (!s) return;
    const bool ov5640 = s->id.PID == OV5640_PID;
    s->set_brightness(s,    camGetBrightness());  // -2..2, korekta z ustawien
    s->set_contrast(s,      0);   // -2..2
    s->set_saturation(s,    0);   // -2..2
    s->set_special_effect(s, 0);  // 0=none, 1=negative, 2=grayscale...
    s->set_whitebal(s,      1);   // AWB on - elimnuje zielony tint
    s->set_awb_gain(s,      1);
    s->set_wb_mode(s,       camGetWbMode());  // 0=auto, wg ustawien
    s->set_exposure_ctrl(s, 1);   // AEC on - auto-ekspozycja
    s->set_ae_level(s,      0);   // -2..2
    s->set_gain_ctrl(s,     1);   // AGC on - auto-wzmocnienie
    s->set_agc_gain(s,      0);
    if (ov5640) {
        // Sterownik OV5640 interpretuje te wywolania inaczej niz OV2640:
        //  - set_gainceiling wpisuje surowa wartosc do 0x3A18/19 (gain = x/16),
        //    wiec "2" dawalo sufit ~0.1x = brak wzmocnienia -> ciemne zdjecia.
        //    0x40 = 4x (8x dawalo widoczny szum kolumn — pionowe paski).
        //  - set_aec2 to tryb nocny (0x3A00 bit2): obniza klatki/s, a AF robi
        //    krok co klatke — wylaczony.
        //  - set_aec_value to reczny czas naswietlania — przy AEC zbedny.
        s->set_aec2(s, 0);
        s->set_gainceiling(s, (gainceiling_t)0x40);
        // Pomiar ekspozycji wazony srodkiem (siatka 4x4, wagi 0x5688..0x568F,
        // po 4 bity na strefe): kartka z zadaniem w srodku kadru, wokol ciemne
        // biurko. Przy sredniej z calego kadru kartka byla przepalona na biel,
        // a AF (kontrastowy) nie mial na czym ostrzyc z bliska.
        static const uint8_t aecWeights[8] = {0x11, 0x11, 0x81, 0x18, 0x81, 0x18, 0x11, 0x11};
        for (int i = 0; i < 8; i++) s->set_reg(s, 0x5688 + i, 0xff, aecWeights[i]);
    } else {
        s->set_aec2(s,      1);   // AEC algorithm v2 (lepszy)
        s->set_aec_value(s, 300); // 0..1200, "target brightness"
        s->set_gainceiling(s, (gainceiling_t)2);  // GAINCEILING_8X
    }
    s->set_bpc(s,           1);   // black pixel correction
    s->set_wpc(s,           1);   // white pixel correction
    s->set_raw_gma(s,       1);   // gamma correction
    s->set_lenc(s,          1);   // lens correction (winietowanie)
    // UWAGA: poprzednio ustawione hmirror=1+vflip=1 (obrot 180°) zakladalo
    // sensor zamontowany do gory nogami — to zalozenie bylo bledne (podglad
    // i zdjecie wychodzily obrocone o 180° w zla strone). Natywna orientacja
    // sensora jest juz poprawna, bez korekty.
    // OV5640 (PCB v6) natywnie daje obraz odbity w pionie (do gory nogami
    // i lustrzanie) — wystarczy samo vflip; hmirror=1 dawal lustro lewo-prawo.
    s->set_hmirror(s,       0);
    s->set_vflip(s,         ov5640 ? 1 : 0);
    s->set_dcw(s,           1);   // downsize crop window
    s->set_colorbar(s,      0);   // 1 = test pattern (tylko debug)
}

// Inicjalizacja kamery. Zwraca true gdy OK. Wywolac PO inputBegin().
inline bool camBegin() {
    if (_camReady) return true;

    if (!_inMcpReady) {
        Serial.println("[CAM] MCP not ready - call inputBegin() first");
        return false;
    }

    _camPowerOn();

    camera_config_t config;
    _camFillCommonConfig(config);
    const bool rawMode = camJpegMode() >= 3;   // surowy obraz + JPEG programowo
    config.pixel_format = camJpegMode() >= 4 ? PIXFORMAT_GRAYSCALE
                        : camJpegMode() == 3 ? PIXFORMAT_YUV422 : PIXFORMAT_JPEG;
    const bool ov5640 = _camModel() == CAM_MODEL_OV5640;
    if (ov5640) {
        // QXGA 2048x1536 (3MP) z 5MP OV5640 — wiecej detalu niz UXGA, a JPEG
        // (~300-500KB) miesci sie w buforze kamery (w*h/5 = 629KB), kolejce
        // offline (SPIFFS) i limicie serwera (6MB). Jakosc 12 zamiast 10, zeby
        // gesta kartka nie przepelnila bufora. Tryb awaryjny 2: UXGA.
        config.frame_size   = camJpegMode() >= 5 ? FRAMESIZE_XGA                      // tryb 5: jak podglad (binning)
                            : camJpegMode() >= 2 ? FRAMESIZE_UXGA : FRAMESIZE_QXGA;   // tryby 3-4: UXGA surowy
        config.jpeg_quality = 12;
    } else {
        // UXGA 1600x1200 - max rozdzielczosc OV2640 (2MP). Dla matury wazne
        // zeby drobny druk i ulamki byly czytelne dla AI. JPEG ~150-250KB w PSRAM.
        // (Driver przycina frame_size do max sensora, wiec zle wymuszony model
        // nie psuje inicjalizacji.)
        config.frame_size   = FRAMESIZE_UXGA;
        config.jpeg_quality = 10;              // 0-63, mniej = lepiej (10 = wysoka jakosc)
    }
    // fb_count=1 + GRAB_WHEN_EMPTY => brak background task ssacy CPU.
    // Wczesniej (fb_count=2 + GRAB_LATEST) klatki ciagle laczyly sie w tle
    // przez co OLED i debounce klawiszy lagowaly i ekran zamarzal.
    config.fb_count     = 1;
    config.grab_mode    = CAMERA_GRAB_WHEN_EMPTY;

    unsigned long t0 = millis();
    esp_err_t err = esp_camera_init(&config);
    if (err != ESP_OK) {
        _camLastInitErr = err;
        Serial.printf("[CAM] esp_camera_init failed: 0x%x\n", err);
        logEventf("CAM", "init UXGA failed 0x%x", err);
        _camPowerOff();
        return false;
    }

    // === Konfiguracja sensora ===
    // Domyslnie po esp_camera_init AEC/AGC/AWB sa wylaczone, stad jedna klatka
    // byla totalnie przepalona, druga prawie czarna. Wlaczamy automatyke +
    // standardowe parametry ktore daja dobra ekspozycje dla rozne oswietlenia.
    _camApplyCommonSensor();
    _camNoteDetected();
    if (_camDetected == CAM_MODEL_OV5640) {
        // PLL drivera dla JPEG zaklada XCLK 20 MHz (pre_div 2). Przy 10 MHz
        // sensor chodzil o polowe wolniej (QXGA ~4 kl/s), a AF robi krok co
        // klatke — ostrzenie >5 s. pre_div 1 daje te same zegary wewnatrz
        // sensora co 20 MHz (~9 kl/s), bez szybszego sygnalu na tasmie.
        // Tryb awaryjny >= 1: zostaje PLL sterownika (wolniejszy, ale pewniejszy).
        sensor_t* s = esp_camera_sensor_get();
        if (s && camJpegMode() == 0) s->set_pll(s, 0, 200, 4, 0, 1, 2, 1, 4);
        if (rawMode) _camRawPll(s, camJpegMode(), camTestVariant());
    }
    _camAfSetup(false);   // OV5640: firmware AF; ostrzenie w camWarmup()
    _camApplyFocusHandoff(esp_camera_sensor_get());   // ostrosc z podgladu (jesli byla)
    _camApplyAwbHandoff(esp_camera_sensor_get());     // balans bieli z podgladu (jesli byl)
    _camApplyAecHandoff(esp_camera_sensor_get());     // ekspozycja z podgladu (jesli byla)

    _camReady = true;
    Serial.printf("[CAM] OK %s/%s %s (AEC/AGC/AWB enabled, tryb %u, %lu ms)\n",
                  camJpegMode() >= 4 ? "GRAY" : rawMode ? "YUV" : "JPEG",
                  (ov5640 && camJpegMode() < 2) ? "QXGA" : (ov5640 && camJpegMode() >= 5) ? "XGA" : "UXGA", camModelName(_camDetected),
                  (unsigned)camJpegMode(), millis() - t0);
    return true;
}

// Inicjalizacja kamery w trybie PODGLADU: grayscale QQVGA (160x120), 1 B/px,
// bezposredni dostep do pikseli dla live viewfinder na OLED. Te same piny i
// sensor co camBegin() — zmienia sie tylko format/rozdzielczosc.
// Po podgladzie wywolaj camEnd() PRZED camBegin() (JPEG), bo camBegin ma
// early-return gdy _camReady=true.
inline bool camBeginPreview() {
    if (_camReady) return true;

    if (!_inMcpReady) {
        Serial.println("[CAM] MCP not ready - call inputBegin() first");
        return false;
    }

    _camPowerOn();

    camera_config_t config;
    _camFillCommonConfig(config);
    config.pixel_format = PIXFORMAT_GRAYSCALE;  // 1 bajt/piksel — bezposredni dostep
    config.frame_size   = FRAMESIZE_QQVGA;      // 160x120 = 19200 B w PSRAM
    config.jpeg_quality = 12;                   // ignorowane przy GRAYSCALE, ale pole musi byc ustawione
    config.fb_count     = 1;
    config.grab_mode    = CAMERA_GRAB_WHEN_EMPTY;

    esp_err_t err = esp_camera_init(&config);
    if (err != ESP_OK) {
        _camLastInitErr = err;
        Serial.printf("[CAM] preview init failed: 0x%x\n", err);
        _camPowerOff();
        return false;
    }

    _camApplyCommonSensor();
    _camNoteDetected();
    _camAfSetup(true);    // OV5640: ciagly AF — ostry podglad przy kadrowaniu

    _camReady = true;
    Serial.printf("[CAM] OK GRAYSCALE/QQVGA (preview) %s\n", camModelName(_camDetected));
    return true;
}

// Zwolnij kamere (deinit + power off).
inline void camEnd() {
    if (!_camReady) return;
    esp_camera_deinit();
    _camPowerOff();
    // Diagnoza 2026-10-18 (tcpdump na VPS, takze na fw 1.9.7): po uzyciu kamery
    // radio WiFi gubi pakiety w obie strony az do restartu. Harmoniczne XCLK
    // trafiaja w pasmo 2.4 GHz (np. 246 x 10 MHz = 2460 MHz = kanal 10).
    // Na S3 XCLK daje peryferium LCD_CAM (nie LEDC — stare ledc_timer_pause/
    // rst tylko sypaly bledami "LEDC is not initialized"), wiec odpinamy piny
    // kamery (wejscia bez podciagania) — esp_camera_init() i tak ustawi je od nowa.
    const int camPins[] = { CAM_PIN_XCLK, CAM_PIN_PCLK, CAM_PIN_VSYNC, CAM_PIN_HREF,
                            CAM_PIN_D0, CAM_PIN_D1, CAM_PIN_D2, CAM_PIN_D3,
                            CAM_PIN_D4, CAM_PIN_D5, CAM_PIN_D6, CAM_PIN_D7 };
    for (int pin : camPins) {
        gpio_reset_pin((gpio_num_t)pin);
        gpio_set_direction((gpio_num_t)pin, GPIO_MODE_INPUT);
        gpio_set_pull_mode((gpio_num_t)pin, GPIO_FLOATING);
    }
    _camReady = false;
    _camAfReady = false;   // reset sensora przy nastepnym init kasuje firmware AF
    Serial.println("[CAM] deinit");
}

// Warm-up — wyrzuc N klatek. AEC/AGC potrzebuje ~3-5 klatek zeby zbiec
// na docelowa ekspozycje, inaczej pierwsze zdjecie jest przepalone lub czarne.
// 5 klatek przy 15fps UXGA = ~333ms.
// OV5640: po ekspozycji ustaw ostrosc (pojedynczy AF) i wyrzuc jeszcze jedna
// klatke — mogla sie naswietlac, gdy soczewka jeszcze jechala.
// (fw 2.1.2: ostrzenie w VGA i powrot do QXGA dawalo nieostre zdjecia —
// AF musi pracowac w tej samej rozdzielczosci co zdjecie.)
static void _camDiscard(int frames) {
    for (int i = 0; i < frames; i++) {
        camera_fb_t* fb = esp_camera_fb_get();
        if (fb) esp_camera_fb_return(fb);
    }
}

// fw 2.2.3: AF (pojedynczy) startuje od razu i biegnie ROWNOLEGLE z odrzucaniem
// klatek na ekspozycje — wczesniej najpierw N klatek, potem dopiero RELEASE
// (czekanie na ACK) i SINGLE. Po swiezym wgraniu firmware AF jest bezczynny,
// RELEASE zbedne. Gdy ostrosc przyszla z podgladu (_camApplyFocusHandoff) —
// bez przeszukiwania, tylko klatki na ekspozycje.
// progress (opcjonalny): wolany po kazdej klatce z czasem od startu; zwraca
// false = przerwij (np. panic) -> camWarmup zwraca false.
typedef bool (*CamProgressFn)(uint32_t elapsedMs);

inline bool camWarmup(int frames = 5, CamProgressFn progress = nullptr) {
    if (!_camReady) return false;
    const unsigned long t0 = millis();
    sensor_t* s = esp_camera_sensor_get();
    // Ekspozycja z podgladu wpisana recznie — nie trzeba czekac na automat.
    if (_camAecHandoffUsed && frames > KALK_CAM_AEC_WARMUP) frames = KALK_CAM_AEC_WARMUP;
    const bool af = _camAfReady && s && !_camFocusHandoffUsed;
    bool afPending = false;
    if (af) {
        afPending = _camReg(s, _CAM_AF_ACK, 0x01) && _camReg(s, _CAM_AF_MAIN, _CAM_AF_SINGLE);
        if (!afPending) Serial.println("[CAM] AF single: komenda nieudana");
    }
    int got = 0;
    bool aborted = false;
    _camNoFrame = false;
    _camAfState = 0;
    while (true) {
        camera_fb_t* fb = esp_camera_fb_get();
        if (!fb) {
            // 4 s bez poprawnej klatki — dalsze czekanie nic nie da (fw 2.3.6).
            _camNoFrame = true;
            Serial.printf("[CAM] brak klatki w rozgrzewce (%lu ms)\n", millis() - t0);
            break;
        }
        esp_camera_fb_return(fb);
        got++;
        if (progress && !progress(millis() - t0)) { aborted = true; break; }
        if (afPending) {
            if (s->get_reg(s, _CAM_AF_ACK, 0xff) == 0) afPending = false;
            else if (millis() - t0 > 5000) {
                afPending = false;
                Serial.println("[CAM] AF TIMEOUT (5 s)");
                logEventf("CAM", "AF timeout 5000ms");
            }
        }
        if (got >= frames && !afPending) break;
        if (got > 200) break;   // bezpiecznik (brak klatek / zawieszony sensor)
    }
    if (af && !aborted && !_camNoFrame) {
        const int st = s->get_reg(s, _CAM_AF_FW_STATUS, 0xff);
        const int vh = s->get_reg(s, 0x3603, 0xff), vl = s->get_reg(s, 0x3602, 0xff);
        Serial.printf("[CAM] AF %s (status 0x%02x, VCM=%d)\n", st == _CAM_AF_ST_FOCUSED ? "focused" : "NOT FOCUSED", st,
                      ((vh & 0x3f) << 4) | ((vl >> 4) & 0x0f));
        _camAfState = st == _CAM_AF_ST_FOCUSED ? 1 : 2;
        if (st != _CAM_AF_ST_FOCUSED) logEventf("CAM", "AF nofocus %lums st=0x%02x", millis() - t0, st);
        _camDiscard(1);   // ta klatka mogla sie naswietlac, gdy soczewka jeszcze jechala
    }
    Serial.printf("[CAM] warmup%s%s %lu ms (%d klatek)\n",
                  _camFocusHandoffUsed ? " (ostrosc z podgladu)" : af ? "+AF" : "",
                  _camAecHandoffUsed ? " (ekspozycja z podgladu)" : "", millis() - t0, got);
    _camFocusHandoffUsed = false;
    _camAecHandoffUsed = false;
    return !aborted && !_camNoFrame;
}

// Zrob zdjecie. Zwraca pointer do JPEG buffer (lub nullptr przy bledzie).
// WAZNE: po uzyciu wywolaj esp_camera_fb_return(fb).
inline camera_fb_t* camCapture() {
    if (!_camReady) return nullptr;
    return esp_camera_fb_get();
}

// fw 2.2.15: seria N zdjec, wybierane NAJOSTRZEJSZE — miara: rozmiar JPEG
// (ostrzejszy obraz = wiecej szczegolow = wiekszy plik; szum przy tym samym
// wzmocnieniu jest taki sam w kazdej klatce serii). Drzenie reki zdarza sie
// zrywami, wiec ktoras z klatek prawie zawsze jest ostra. Test 2026-12-14
// w ciemnym pokoju (46-61 ms naswietlania z reki): raz ostro, raz podwojne
// litery. Koszt: (N-1) klatek QXGA, ~0.4 s kazda.
// Zwraca bufor JPEG w PSRAM (zwolnic free()) albo nullptr. progress jak
// w camWarmup (false = przerwij; wtedy *aborted = true).
#ifndef KALK_CAM_BURST
#define KALK_CAM_BURST 3
#endif
// --- Ocena tresci zdjecia (cam_quality.h, fw 2.4.0) ---------------------
// Surowa klatka (szarosc albo YUYV) -> jasnosc pomniejszona 4x -> ocena.
static bool _camQFromRaw(const camera_fb_t* fb) {
    _camQValid = false;
    const int bpp = fb->format == PIXFORMAT_YUV422 ? 2 : 1;   // YUYV: Y w parzystych bajtach
    const int w = fb->width / 4, h = fb->height / 4;
    if (w < 16 || h < 16 || fb->len < (size_t)fb->width * fb->height * bpp) return false;
    uint8_t* y = (uint8_t*)ps_malloc((size_t)w * h);
    if (!y) return false;
    const size_t stride = (size_t)fb->width * bpp;
    for (int j = 0; j < h; j++)
        for (int i = 0; i < w; i++) {
            uint32_t sum = 0;
            for (int b = 0; b < 4; b++) {
                const uint8_t* p = fb->buf + (size_t)(j * 4 + b) * stride + (size_t)i * 4 * bpp;
                sum += p[0] + p[bpp] + p[2 * bpp] + p[3 * bpp];
            }
            y[(size_t)j * w + i] = (uint8_t)(sum >> 4);
        }
    camQualityAnalyze(y, w, h, &_camQ);
    free(y);
    _camQRgb[0] = _camQRgb[1] = _camQRgb[2] = _camQ.mean;     // bez oceny koloru
    _camQValid = true;
    return true;
}

// Dekoder JPEG z ROM (esp_jpg_decode) z pomniejszeniem 4x -> jasnosc.
struct _CamQJpg { const uint8_t* src; size_t len; uint8_t* out; int w, h; uint64_t rgb[3]; };
static size_t _camQRead(void* arg, size_t index, uint8_t* buf, size_t len) {
    _CamQJpg* j = (_CamQJpg*)arg;
    if (index >= j->len) return 0;
    if (len > j->len - index) len = j->len - index;
    if (buf) memcpy(buf, j->src + index, len);
    return len;
}
static bool _camQWrite(void* arg, uint16_t x, uint16_t y, uint16_t w, uint16_t h, uint8_t* data) {
    _CamQJpg* j = (_CamQJpg*)arg;
    if (!data) return true;                    // poczatek / koniec obrazu
    for (int yy = 0; yy < h; yy++)
        for (int xx = 0; xx < w; xx++, data += 3) {
            if (x + xx >= j->w || y + yy >= j->h) continue;
            j->out[(size_t)(y + yy) * j->w + x + xx] = (uint8_t)((data[0] * 77 + data[1] * 150 + data[2] * 29) >> 8);
            for (int q = 0; q < 3; q++) j->rgb[q] += data[q];
        }
    return true;
}
static bool _camQDecode(const uint8_t* jpg, size_t len, uint8_t* out, int w, int h, uint64_t rgb[3]) {
    _CamQJpg j = { jpg, len, out, w, h, {0, 0, 0} };
    if (esp_jpg_decode(len, JPG_SCALE_4X, _camQRead, _camQWrite, &j) != ESP_OK) return false;
    for (int q = 0; q < 3; q++) rgb[q] = j.rgb[q];
    return true;
}

// JPEG z sensora -> ocena. false = nie daje sie rozkodowac / brak pamieci.
static bool _camQFromJpeg(const uint8_t* jpg, size_t len, int fullW, int fullH) {
    _camQValid = false;
    const int w = fullW / 4, h = fullH / 4;
    if (w < 16 || h < 16) return false;
    uint8_t* y = (uint8_t*)ps_malloc((size_t)w * h);
    if (!y) return false;
    memset(y, 0, (size_t)w * h);
    uint64_t rgb[3] = {0, 0, 0};
    const bool ok = _camQDecode(jpg, len, y, w, h, rgb);
    if (ok) {
        camQualityAnalyze(y, w, h, &_camQ);
        for (int q = 0; q < 3; q++) _camQRgb[q] = (uint8_t)(rgb[q] / ((uint32_t)w * h));
        _camQValid = true;
    }
    free(y);
    return ok;
}

// Wyjscie programowego kodera JPEG (tryb awaryjny 3) do bufora w PSRAM.
struct _CamJpgOut { uint8_t* buf; size_t len, cap; bool ovf; };
static size_t _camJpgWrite(void* arg, size_t index, const void* data, size_t len) {
    _CamJpgOut* o = (_CamJpgOut*)arg;
    if (!data) return 0;                       // koniec obrazu
    if (index + len > o->cap) { o->ovf = true; return 0; }
    memcpy(o->buf + index, data, len);
    if (index + len > o->len) o->len = index + len;
    return len;
}

inline uint8_t* camCaptureBest(size_t* outLen, CamProgressFn progress = nullptr, bool* aborted = nullptr) {
    *outLen = 0;
    if (aborted) *aborted = false;
    if (!_camReady) return nullptr;
    uint8_t* best = nullptr;
    size_t bestLen = 0, bestCap = 0;
    int bestIdx = -1;
    char sizes[64] = "";
    size_t sp = 0;
    const unsigned long t0 = millis();
    _camNoFrame = false;
    if (camJpegMode() >= 3) {
        // Tryby awaryjne 3-5: surowa klatka (kolor YUV422 / szarosc) -> JPEG na ESP32-S3.
        // Jedna klatka (kodowanie ~1-2 s; seria trwalaby za dlugo).
        camera_fb_t* fb = esp_camera_fb_get();
        if (!fb) { _camNoFrame = true; return nullptr; }
        // Same pionowe pasy = matryca w tym trybie nie oddaje obrazu. Traktuj jak
        // brak klatki (nastepny tryb), zamiast wysylac smieci i zuzywac tokeny.
        if (_camQFromRaw(fb) && _camQ.verdict == CQ_STRIPES && !_camTestBuild) {   // test: pokaz pasy
            Serial.printf("[CAM] tryb %u: pionowe pasy (%u%%, sila %.1f) — odrzucam\n",
                          (unsigned)camJpegMode(), _camQ.colPct, (double)_camQ.colAmp);
            logEventf("CAM", "stripes %u%% mode %u", _camQ.colPct, (unsigned)camJpegMode());
            esp_camera_fb_return(fb);
            _camNoFrame = true;
            return nullptr;
        }
        // fmt2jpg ma staly bufor 128 KB i po cichu UCINA wiekszy wynik (uszkodzony
        // JPEG) — wlasny bufor w PSRAM przez fmt2jpg_cb, przepelnienie = blad.
        _CamJpgOut o;
        o.cap = 1536 * 1024;   // kolor 2 MP przy q85 z szumem bywa > 1 MB
        o.len = 0;
        o.ovf = false;
        o.buf = (uint8_t*)ps_malloc(o.cap);
        if (!o.buf) { esp_camera_fb_return(fb); return nullptr; }
        const unsigned long tj = millis();
        const bool ok = fmt2jpg_cb(fb->buf, fb->len, fb->width, fb->height, fb->format,
                                   CAM_GRAY_JPEG_QUALITY, _camJpgWrite, &o) && !o.ovf;
        uint8_t* jpg = o.buf;
        size_t jlen = o.len;
        Serial.printf("[CAM] %s %ux%u -> JPEG %u KB w %lu ms (%s)\n",
                      fb->format == PIXFORMAT_GRAYSCALE ? "gray" : "kolor", (unsigned)fb->width,
                      (unsigned)fb->height, (unsigned)(jlen / 1024), millis() - tj, ok ? "OK" : "BLAD");
        esp_camera_fb_return(fb);
        if (!ok || !jpg || !jlen) { free(jpg); return nullptr; }
        // fmt2jpg alokuje w PSRAM (_malloc w to_jpg.cpp) — zwalniane free() jak zwykle.
        *outLen = jlen;
        return jpg;
    }
    for (int i = 0; i < KALK_CAM_BURST; i++) {
        camera_fb_t* fb = esp_camera_fb_get();
        if (!fb) {   // pusta klatka (4 s) — nie czekaj na kolejne
            if (!bestLen) _camNoFrame = true;
            break;
        }
        if (fb) {
            if (sp < sizeof(sizes) - 8) sp += snprintf(sizes + sp, sizeof(sizes) - sp, "%s%u", i ? "/" : "", (unsigned)(fb->len / 1024));
            if (fb->len > bestLen) {
                if (fb->len > bestCap) {
                    uint8_t* nb = (uint8_t*)ps_malloc(fb->len);
                    if (nb) { free(best); best = nb; bestCap = fb->len; }
                }
                if (best && fb->len <= bestCap) {
                    memcpy(best, fb->buf, fb->len);
                    bestLen = fb->len;
                    bestIdx = i;
                }
            }
            esp_camera_fb_return(fb);
        }
        if (progress && i + 1 < KALK_CAM_BURST && !progress(millis() - t0)) {
            if (aborted) *aborted = true;
            break;
        }
    }
    Serial.printf("[CAM] seria %d zdjec: %s KB -> wybrane #%d (%lu ms)\n",
                  KALK_CAM_BURST, sizes, bestIdx + 1, millis() - t0);
    if (!bestLen) { free(best); return nullptr; }
    *outLen = bestLen;
    return best;
}

// --- Test kamery na linii produkcyjnej (fw 2.3.9, KALKPROV:CAMTEST) -----
// Wolany z okna prowizjonowania w setup() (main.cpp). Robi JEDNO zdjecie ta
// sama sciezka co rozwiazywanie zadania — petla trybow awaryjnych jest KOPIA
// petli z solve_screen.h (Faza 2, "fw 2.3.6"): camBegin -> camWarmup(3) ->
// camCaptureBest -> przy braku klatek camJpegModeFallback() i od nowa. Przy
// zmianie tamtej petli zmien tez te. Dzialajacy tryb zostaje w NVS (jak po
// zwyklym zdjeciu), wiec u klienta pierwsze zdjecie od razu w dobrym trybie.
// Przed petla — jak w produkcji — podglad (camBeginPreview + camEnd): to on
// wykrywa sensor (_camDetected), od ktorego zalezy rozdzielczosc/PLL/AF.
// Na koniec kamera wylaczona (camEnd -> PWDN HIGH). Do `reply` wpisuje
// odpowiedz bez prefiksu "KALKPROV:CAM:":
//   OK:<w>x<h>:<bajty>:<tryb>:<model>:Q1:M<jasnosc>:C<kontrast>[:W=NOFOCUS,COLOR,DARK]
//      (Q1 = tresc zdjecia oceniona, cam_quality.h; W = ostrzezenia)
//   ERR:NOMCP | ERR:NOSENSOR | ERR:INIT:0x<hex> | ERR:NOFRAME:<tryb>
//   ERR:BADJPEG:<bajty> | ERR:SMALL:<bajty> | ERR:NOMEM | ERR:DECODE
//   ERR:STRIPES:<%>:<tryb> | ERR:ROWS:<%>:<tryb> (pasy) | ERR:BLACK:<jasnosc>
//   ERR:WHITE:<jasnosc> | ERR:FLAT:<kontrast>
//   ERR:DATALINE:D<n> | ERR:DATASHORT:D<a>-D<b> (linie danych, z podgladu)
// Zwraca true = zdjecie OK.
#define CAM_SELFTEST_MIN_JPEG 2048

// Wymiary z markera SOF0/1/2 (FFC0/FFC1/FFC2). false = brak SOF / ucięty plik.
static bool _camJpegDims(const uint8_t* b, size_t n, uint16_t* w, uint16_t* h) {
    size_t i = 2;   // za SOI
    while (i + 4 <= n) {
        if (b[i] != 0xFF) return false;
        uint8_t m = b[i + 1];
        if (m == 0xFF) { i++; continue; }                  // wypelnienie
        if (m == 0xD8 || m == 0x01 || (m >= 0xD0 && m <= 0xD7)) { i += 2; continue; }   // bez dlugosci
        if (m == 0xD9 || m == 0xDA) return false;          // EOI / SOS przed SOF
        const size_t len = ((size_t)b[i + 2] << 8) | b[i + 3];
        if (len < 2) return false;
        if (m == 0xC0 || m == 0xC1 || m == 0xC2) {
            if (i + 9 > n) return false;
            *h = (uint16_t)((b[i + 5] << 8) | b[i + 6]);
            *w = (uint16_t)((b[i + 7] << 8) | b[i + 8]);
            return *w > 0 && *h > 0;
        }
        i += 2 + len;
    }
    return false;
}

#ifdef KALK_CAM_TEST_MODES
// Opis wyniku jednego zdjecia testowego: l1 = tryb + werdykt, l2 = liczby.
// Wypisuje tez na Serial (log programatora) i do logu zdarzen (serwer).
inline void camTestReport(const uint8_t* jpg, size_t len, char* l1, size_t n1, char* l2, size_t n2) {
    static const char* const V[] = {"OK", "PIONOWE PASY", "POZIOME PASY", "CZARNE", "BIALE", "PUSTE"};
    static_assert(CQ_OK == 0 && CQ_STRIPES == 1 && CQ_ROWS == 2 && CQ_BLACK == 3 && CQ_WHITE == 4 && CQ_FLAT == 5, "cam_quality.h");
    const unsigned mode = camJpegMode();
    uint16_t w = 0, h = 0;
    const bool dims = jpg && _camJpegDims(jpg, len, &w, &h);
    if (dims && mode < 3) _camQFromJpeg(jpg, len, w, h);
    const char* v = !jpg ? (camLastNoFrame() ? "BRAK KLATEK" : "BLAD JPEG")
                  : !dims || !_camQValid ? "BLAD DEKODOWANIA" : V[(int)_camQ.verdict];
    snprintf(l1, n1, "Tryb %u%s: %s", mode, camTestVariant() ? "B" : "", v);
    if (jpg && _camQValid)
        snprintf(l2, n2, "%ux%u %uKB pasy %u%%/%.1f jasn %u", (unsigned)w, (unsigned)h, (unsigned)(len / 1024),
                 _camQ.colPct, (double)_camQ.colAmp, _camQ.mean);
    else snprintf(l2, n2, "-");
    const char* af = _camAfState == 1 ? "AF ok" : _camAfState == 2 ? "AF nie zlapal" : "z podgladu";
    Serial.printf("[CAM] TEST %s | %s | ostrosc: %s\n", l1, l2, af);
    logEventf("CAM", "TEST %s | %s", l1, l2);
}

// Wszystkie wymuszone tryby po kolei (bez trybu 0 — ten robi zwykly test nizej).
// Kazdy jak w produkcji: podglad -> ostrosc/balans/ekspozycja -> zdjecie.
static void _camTestAll(unsigned long budgetMs) {
    const unsigned long t0 = millis();
    for (int i = 0; i < CAM_TEST_STEPS; i++) {
        if (_camTestSeq[i] == 0) continue;
        _camTestForced = _camTestSeq[i];
        if (millis() - t0 > budgetMs) {   // programator czeka na wynik 90 s
            Serial.printf("[CAM] TEST Tryb %u%s: POMINIETY (brak czasu)\n", (unsigned)camJpegMode(), camTestVariant() ? "B" : "");
            continue;
        }
        if (camBeginPreview()) {
            _camDiscard(8);   // ekspozycja i AF podgladu
            camSaveFocus(); camSaveAwb(); camSaveAec();
            camEnd();
        }
        _camQValid = false;
        size_t len = 0;
        uint8_t* jpg = nullptr;
        if (!camBegin()) {
            Serial.printf("[CAM] TEST Tryb %u: BLAD INIT 0x%x\n", (unsigned)camJpegMode(), (unsigned)_camLastInitErr);
            continue;
        }
        if (camWarmup(3)) jpg = camCaptureBest(&len);
        camEnd();
        char a[48], b[64];
        camTestReport(jpg, len, a, sizeof(a), b, sizeof(b));
        free(jpg);
    }
}
#endif

inline bool camSelfTest(char* reply, size_t n) {
    if (!_inMcpReady) { snprintf(reply, n, "ERR:NOMCP"); return false; }
#ifdef KALK_CAM_TEST_MODES
    _camTestAll(55000);
    _camTestForced = 0;   // dalej zwykly test w trybie 0
    struct _Restore { ~_Restore() { _camTestForced = _camTestSeq[_camTestStep]; } } _restore;
#endif
    const unsigned long t0 = millis();
    _camLastInitErr = ESP_OK;
    // Wykrycie sensora jak w produkcji (podglad przed zdjeciem). Blad podgladu
    // nie przerywa — solve_screen tez wtedy probuje od razu camBegin().
    // Przy okazji surowa klatka podgladu (bez JPEG) — widac na niej przerwe
    // albo zwarcie linii danych D0-D7.
    int dl = 0, dlA = 0, dlB = 0;
    if (camBeginPreview()) {
        _camDiscard(4);   // ekspozycja
        camera_fb_t* fb = esp_camera_fb_get();
        if (fb) {
            dl = camQualityDataLines(fb->buf, fb->len, &dlA, &dlB);
            esp_camera_fb_return(fb);
        }
        camEnd();
    }
    _camQValid = false;

    size_t jpegLen = 0;
    uint8_t* jpegBuf = nullptr;
    for (int attempt = 0; attempt <= CAM_JPEG_MODE_MAX; attempt++) {
        if (!camBegin()) {
            const esp_err_t e = _camLastInitErr;
            if (e == ESP_ERR_NOT_FOUND || e == ESP_ERR_NOT_SUPPORTED) snprintf(reply, n, "ERR:NOSENSOR");
            else snprintf(reply, n, "ERR:INIT:0x%x", (unsigned)e);
            return false;
        }
        const bool warmOk = camWarmup(3);
        if (warmOk) {
            jpegBuf = camCaptureBest(&jpegLen);
            if (jpegBuf) break;
        }
        camEnd();
        if (!camLastNoFrame() || !camJpegModeFallback()) break;
    }
    camEnd();   // kamera OFF (PWDN HIGH) — no-op, gdy juz wylaczona
    const unsigned mode = camJpegMode();
    // Linie danych: sprzetowy JPEG (tryby 0-2) bez bledow = linie sa dobre.
    if (dl && (!jpegBuf || mode >= 3)) {
        free(jpegBuf);
        if (dl == 1) snprintf(reply, n, "ERR:DATALINE:D%d", dlA);
        else         snprintf(reply, n, "ERR:DATASHORT:D%d-D%d", dlA, dlB);
        Serial.printf("[CAM] test: %s (%lu ms)\n", reply, millis() - t0);
        return false;
    }
    if (!jpegBuf) {
        // Brak bufora bez "brak klatek" = blad alokacji w PSRAM / kodera.
        if (camLastNoFrame() && _camQValid && _camQ.verdict == CQ_STRIPES)
            snprintf(reply, n, "ERR:STRIPES:%u:%u", _camQ.colPct, mode);
        else if (camLastNoFrame()) snprintf(reply, n, "ERR:NOFRAME:%u", mode);
        else snprintf(reply, n, "ERR:NOMEM");
        Serial.printf("[CAM] test: %s (%lu ms)\n", reply, millis() - t0);
        return false;
    }
    uint16_t w = 0, h = 0;
    bool ok = false;
    if (jpegLen < CAM_SELFTEST_MIN_JPEG) {
        snprintf(reply, n, "ERR:SMALL:%u", (unsigned)jpegLen);
    } else {
        bool eoi = false;
        const size_t from = jpegLen > 32 ? jpegLen - 32 : 0;
        for (size_t i = from; i + 1 < jpegLen; i++)
            if (jpegBuf[i] == 0xFF && jpegBuf[i + 1] == 0xD9) { eoi = true; break; }
        if (jpegBuf[0] != 0xFF || jpegBuf[1] != 0xD8 || !eoi || !_camJpegDims(jpegBuf, jpegLen, &w, &h)) {
            snprintf(reply, n, "ERR:BADJPEG:%u", (unsigned)jpegLen);
        } else {
            // Tresc: tryby 3-5 ocenione z surowej klatki w camCaptureBest (JPEG w
            // szarosci nie rozkoduje sie w ROM), tryby 0-2 z gotowego JPEG.
            if (mode < 3) _camQFromJpeg(jpegBuf, jpegLen, w, h);
            if (_camQValid)
                Serial.printf("[CAM] obraz: jasnosc %u, kontrast %u, kolumny %u%%/%.1f, wiersze %u%%/%.1f, RGB %u/%u/%u\n",
                              _camQ.mean, _camQ.contrast, _camQ.colPct, (double)_camQ.colAmp, _camQ.rowPct,
                              (double)_camQ.rowAmp, _camQRgb[0], _camQRgb[1], _camQRgb[2]);
            if (!_camQValid)                         snprintf(reply, n, "ERR:DECODE");
            else if (_camQ.verdict == CQ_STRIPES)    snprintf(reply, n, "ERR:STRIPES:%u:%u", _camQ.colPct, mode);
            else if (_camQ.verdict == CQ_ROWS)       snprintf(reply, n, "ERR:ROWS:%u:%u", _camQ.rowPct, mode);
            else if (_camQ.verdict == CQ_BLACK)      snprintf(reply, n, "ERR:BLACK:%u", _camQ.mean);
            else if (_camQ.verdict == CQ_WHITE)      snprintf(reply, n, "ERR:WHITE:%u", _camQ.mean);
            else if (_camQ.verdict == CQ_FLAT)       snprintf(reply, n, "ERR:FLAT:%u", _camQ.contrast);
            else {
                char warn[32] = "";
                if (_camAfState == 2) strlcat(warn, ",NOFOCUS", sizeof(warn));
                if (camQualityColorCast(_camQRgb[0], _camQRgb[1], _camQRgb[2])) strlcat(warn, ",COLOR", sizeof(warn));
                if (_camQ.mean < CQ_DARK_MEAN) strlcat(warn, ",DARK", sizeof(warn));
                snprintf(reply, n, "OK:%ux%u:%u:%u:%s:Q1:M%u:C%u%s%s", (unsigned)w, (unsigned)h, (unsigned)jpegLen, mode,
                         camModelName(camDetectedModel()), _camQ.mean, _camQ.contrast, warn[0] ? ":W=" : "",
                         warn[0] ? warn + 1 : "");
                ok = true;
            }
        }
    }
    free(jpegBuf);
    Serial.printf("[CAM] test: %s (%lu ms)\n", reply, millis() - t0);
    return ok;
}
