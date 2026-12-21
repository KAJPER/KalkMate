#pragma once
// ===========================================================================
// KalkMate — inicjalizacja platformy (to, co rdzen Arduino robil przed
// setup() w initArduino(), plus wspolne uslugi sieci).
//
// Kolejnosc w app_main: kalkPlatformInit() jako PIERWSZE wywolanie (przed
// Preferences/SPIFFS/Wi-Fi).
//
// Podzial odpowiedzialnosci: esp_netif_init() i esp_event_loop_create_default()
// robi TA funkcja — modul sieci (Wi-Fi/HTTP) ich NIE wola ponownie (zaklada,
// ze juz sa). Obie operacje sa tu idempotentne (ponowne wywolanie kalkPlatformInit
// nie szkodzi).
// ===========================================================================

// NVS (dokladnie jak initArduino), esp_netif, domyslna petla zdarzen.
void kalkPlatformInit();
