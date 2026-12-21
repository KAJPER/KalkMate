// app/settings.cpp — ustawienia urzadzenia (NVS "kalkmate") — wspolne dla wszystkich modulow
// Port 1:1 z src/settings_screen.h:51-195 (klucze i typy NVS bez zmian — dane klientow).
#include "app/settings.h"

#include "app/lang.h"     // _LANG_MAX
#include "hw/camera.h"    // CAM_MODEL_*
#include "kalk/prefs.h"

// Domyslne: jasnosc 8, english, szczegolowy, autoSleep ON, 4 min,
//           kod "1111", panic = KEY_MU (27), obrot ekranu OFF,
//           kamera: WB auto, jasnosc 0, model auto, WiFi w uspieniu 15 min,
//           myslenie AI auto, kanal OTA stabilny
KalkMateSettings kalkSettings = {8, 1, 0, true, 4, "1111", /*KEY_MU*/27, false, 0, 0, CAM_MODEL_AUTO, 1, 0, 0};

// Zapis/odczyt ustawien w NVS (wszystkie razem).
void kalkSaveSettings() {
    Preferences prefs;
    prefs.begin("kalkmate", false);
    prefs.putUChar("bright",    kalkSettings.brightness);
    prefs.putUChar("lang",      kalkSettings.language);
    prefs.putUChar("solveMode", kalkSettings.solveMode);
    prefs.putBool ("autoSleep", kalkSettings.autoSleep);
    prefs.putUChar("sleepMin",  kalkSettings.sleepMinutes);
    prefs.putBool ("rotate180", kalkSettings.rotate180);
    prefs.putUChar("camWb",     kalkSettings.camWbMode);
    prefs.putChar ("camBright", kalkSettings.camBrightness);
    prefs.putUChar("camModel",  kalkSettings.camModel);
    prefs.putUChar("wifiKeep",  kalkSettings.wifiKeep);
    prefs.putUChar("aiEffort",  kalkSettings.aiEffort);
    prefs.putUChar("otaBeta",   kalkSettings.otaBeta);
    prefs.end();
}

void kalkLoadSettings() {
    Preferences prefs;
    prefs.begin("kalkmate", true);
    kalkSettings.brightness   = prefs.getUChar("bright",    8);
    kalkSettings.language     = prefs.getUChar("lang",      1);
    kalkSettings.solveMode    = prefs.getUChar("solveMode", 0);
    kalkSettings.autoSleep    = prefs.getBool ("autoSleep", true);
    kalkSettings.sleepMinutes = prefs.getUChar("sleepMin",  4);
    kalkSettings.rotate180    = prefs.getBool ("rotate180", false);
    kalkSettings.camWbMode    = prefs.getUChar("camWb",     0);
    kalkSettings.camBrightness = prefs.getChar("camBright", 0);
    kalkSettings.camModel     = prefs.getUChar("camModel",  CAM_MODEL_AUTO);
    kalkSettings.wifiKeep     = prefs.getUChar("wifiKeep",  1);
    if (kalkSettings.brightness > 15)   kalkSettings.brightness = 8;
    if (kalkSettings.language > _LANG_MAX) kalkSettings.language = 1;
    if (kalkSettings.solveMode > 2)     kalkSettings.solveMode = 0;
    if (kalkSettings.sleepMinutes > 10) kalkSettings.sleepMinutes = 4;
    if (kalkSettings.camWbMode > 4)     kalkSettings.camWbMode = 0;
    if (kalkSettings.camBrightness < -2 || kalkSettings.camBrightness > 2) kalkSettings.camBrightness = 0;
    if (kalkSettings.camModel > CAM_MODEL_OV5640) kalkSettings.camModel = CAM_MODEL_AUTO;
    if (kalkSettings.wifiKeep > 3)      kalkSettings.wifiKeep = 1;
    kalkSettings.aiEffort     = prefs.getUChar("aiEffort",  0);
    if (kalkSettings.aiEffort > 4)      kalkSettings.aiEffort = 0;
    kalkSettings.otaBeta      = prefs.getUChar("otaBeta",   0);
    if (kalkSettings.otaBeta > 1)       kalkSettings.otaBeta = 0;
    prefs.end();
}

void kalkApplyRotation(U8G2 &d) {
    d.setDisplayRotation(kalkSettings.rotate180 ? U8G2_R0 : U8G2_R2);
}

uint8_t kalkContrastFor(uint8_t val) {
    uint16_t c = (uint16_t)val * 7;   // max 15*7 = 105
    if (c < 25) c = 25;
    return (uint8_t)c;
}

// Dawne forward-deklaracje z ota_update.h / camera.h.
int otaGetLanguage() { return kalkSettings.language; }

uint8_t camGetWbMode()     { return kalkSettings.camWbMode; }
int8_t  camGetBrightness() { return kalkSettings.camBrightness; }
uint8_t camGetModelPref()  { return kalkSettings.camModel; }
