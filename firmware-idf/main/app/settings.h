#pragma once
// ========================================================================
// app/settings.h — ustawienia urzadzenia (NVS "kalkmate") — wspolne dla wszystkich modulow
// Zrodlo: src/settings_screen.h:51-195 (struct, NVS, rotacja/kontrast, gettery)  |  Grupa portu: G5
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include "kalk/core.h"
#include "kalk/display.h"

// ---------------------------------------------------------------------------
// Struktura ustawien
// ---------------------------------------------------------------------------
struct KalkMateSettings {
    uint8_t brightness;   // 0-15 (kontrast OLED)
    uint8_t language;     // 0=PL, 1=EN, 2=DE, 3=CS, 4=SK, 5=LT, 6=BE, 7=ES, 8=PT, 9=FR, 10=IT, 11=KO
    uint8_t solveMode;    // 0=Szczegolowy, 1=Tylko obliczenia, 2=Tylko wynik
    bool    autoSleep;    // auto sleep ON/OFF
    uint8_t sleepMinutes; // indeks 0-10 w tablicy czasow
    char    aiUnlockCode[12]; // sekwencja cyfr otwierajaca tryb AI (do 11 znakow)
    uint8_t panicKey;     // KalkKey ktory wraca z trybu AI do kalkulatora
    bool    rotate180;    // obrot ekranu o 180 stopni wzgledem domyslnej orientacji
    uint8_t camWbMode;    // balans bieli kamery: 0=Auto,1=Sloneczny,2=Pochmurno,3=Biuro,4=Dom
    int8_t  camBrightness; // -2..2, korekta jasnosci zdjecia/podgladu kamery
    uint8_t camModel;     // CAM_MODEL_*: 0=Auto (wykryj), 1=OV2640, 2=OV5640 (AF)
    uint8_t wifiKeep;     // WiFi w uspieniu: 0=rozlacz, 1=15 min, 2=1 godz., 3=zawsze (power.h)
    uint8_t aiEffort;     // "Myslenie AI": 0=Auto (ustawienie serwera), 1=minimalne, 2=krotkie,
                          // 3=srednie, 4=dlugie — naglowek x-ai-effort (fw 2.2.9)
    uint8_t otaBeta;      // kanal aktualizacji OTA: 0=Stabilny, 1=Beta (fw 2.4.0)
};

// Domyslne: {8, 1, 0, true, 4, "1111", KEY_MU(27), false, 0, 0, CAM_MODEL_AUTO, 1, 0, 0}
// (definicja w app/settings.cpp).

extern KalkMateSettings kalkSettings;

// Zapis/odczyt wszystkich ustawien w NVS "kalkmate" (klucze i typy 1:1 z src).

void kalkSaveSettings();

void kalkLoadSettings();

// Zastosuj biezace ustawienie obrotu ekranu (wywolac po u8g2.begin() na
// starcie, oraz przy kazdej zmianie w ustawieniach dla podgladu na zywo).
// Domyslna orientacja (rotate180=false) to ta z konstruktora u8g2 w main.cpp
// (U8G2_R2 — plytka ma OLED zamontowany "do gory nogami"); U8G2_R0 jest od
// niej odwrocone o dokladnie 180 stopni.
void kalkApplyRotation(U8G2 &d);

// Kontrast OLED dla ustawienia jasnosci 0-15. PCB v4: cap 105 (anty-brownout
// pod szczytem WiFi, boost ssie z VBAT), minimum 25 zeby ekran byl czytelny.
// Jedna funkcja dla startu i podgladu w Ustawieniach — wczesniej podglad
// pozwalal zejsc do 0, a po restarcie bylo i tak 25 (fw 2.2.0).
uint8_t kalkContrastFor(uint8_t val);

// Dawne forward-deklaracje z ota_update.h / camera.h — teraz zwykly kontrakt.

int otaGetLanguage();

uint8_t camGetWbMode();

int8_t  camGetBrightness();

uint8_t camGetModelPref();
