#pragma once
// ========================================================================
// ui/splash_screen.h — ekran powitalny (w src/ nieuzywany — zachowany 1:1)
// Zrodlo: src/splash_screen.h  |  Grupa portu: G1
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include "kalk/display.h"

// ---------------------------------------------------------------------------
// Ekran powitalny z animacja 3-fazowa
// Uklad: logo (48x56) po lewej + tekst po prawej
//
//  Ekran 256x64:
//   Logo: x=4,  y=4  (48x56)
//   Tekst x=60 (4+48+8)
//   "KalkMate"   y=24  font 10x20
//   "AI Math Solver" y=42  font 5x7
//   Pasek postepu: y=56, x=60..252
// ---------------------------------------------------------------------------
void showSplashScreen(U8G2 &display);
