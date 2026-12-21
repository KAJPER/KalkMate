#pragma once
// ========================================================================
// net/remote_session.h — zdalna pomoc: podglad ekranu + zdalne klawisze
// Zrodlo: src/remote_session.h  |  Grupa portu: G2
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include "kalk/display.h"

// Wywolywane z inputScan() (input.h) gdy remoteSessionActive()==true.
// Throttluje sie samo do _REMOTE_TICK_MS. To jest juz TYLKO watek UI:
// dorysowanie wskaznika + wyslanie na fizyczny OLED (musi zostac tutaj,
// patrz komentarz przy tasku) + skopiowanie klatki dla watku sieciowego.
// Zero blokujacego IO w tej funkcji — stad "prawdziwa" asynchronicznosc.
void remoteHeartbeatTick();

// ---------------------------------------------------------------------------
// Ekran ustawien: Ustawienia -> Zdalna pomoc.
// Jesli sesja juz aktywna -> pyta o zatrzymanie. Jesli nie -> laczy WiFi
// (ten sam wzorzec co _solProcessQueue w solve_screen.h) i startuje.
// ---------------------------------------------------------------------------
void _editRemoteHelp(U8G2 &d);
