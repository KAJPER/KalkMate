#pragma once
// ========================================================================
// hw/camera.h — kamera OV2640/OV5640: init JPEG/podglad, zdjecie, AEC/AWB/AF
// Zrodlo: src/camera.h (+ src/ov5640_af_fw.h jako prywatny hw/ov5640_af_fw.h)  |  Grupa portu: G1
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include "kalk/core.h"
#include "esp_camera.h"

#define CAM_MODEL_AUTO    0
#define CAM_MODEL_OV2640  1
#define CAM_MODEL_OV5640  2

// Tryb JPEG awaryjny (0..CAM_JPEG_MODE_MAX), zapisywany w NVS "kalkmate"/"camJpegMode".
#define CAM_JPEG_MODE_MAX 4

typedef bool (*CamProgressFn)(uint32_t elapsedMs);

// Sensor wykryty przy ostatnim esp_camera_init() (CAM_MODEL_AUTO = kamera
// jeszcze nie byla wlaczona od startu).
uint8_t camDetectedModel();

const char* camModelName(uint8_t m);

void camSaveFocus();

void camSaveAec();

void camSaveAwb();

// Przejdz do bezpieczniejszego trybu (zapis w NVS). false = juz najbezpieczniejszy.
bool camJpegModeFallback();

bool camLastNoFrame();

// Inicjalizacja kamery. Zwraca true gdy OK. Wywolac PO inputBegin().
bool camBegin();

// Inicjalizacja kamery w trybie PODGLADU: grayscale QQVGA (160x120), 1 B/px,
// bezposredni dostep do pikseli dla live viewfinder na OLED. Te same piny i
// sensor co camBegin() — zmienia sie tylko format/rozdzielczosc.
// Po podgladzie wywolaj camEnd() PRZED camBegin() (JPEG), bo camBegin ma
// early-return gdy _camReady=true.
bool camBeginPreview();

// Zwolnij kamere (deinit + power off).
void camEnd();

bool camWarmup(int frames = 5, CamProgressFn progress = nullptr);

// Zrob zdjecie. Zwraca pointer do JPEG buffer (lub nullptr przy bledzie).
// WAZNE: po uzyciu wywolaj esp_camera_fb_return(fb).
camera_fb_t* camCapture();

uint8_t* camCaptureBest(size_t* outLen, CamProgressFn progress = nullptr, bool* aborted = nullptr);

// Test kamery na linii produkcyjnej (fw 2.3.9, KALKPROV:CAMTEST) — jedno zdjecie
// produkcyjna sciezka; odpowiedz bez prefiksu "KALKPROV:CAM:" w `reply`.
bool camSelfTest(char* reply, size_t n);
