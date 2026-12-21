#pragma once
// ========================================================================
// ui/panic.h — globalny klawisz panic (powrot do kalkulatora)
// Zrodlo: src/panic.h (+ definicja _panicRequested z src/main.cpp:702)  |  Grupa portu: G6
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include "kalk/display.h"

// Flaga ustawiana przez panicCheck(); definicja w ui/panic.cpp (dawniej main.cpp).

extern volatile bool _panicRequested;

bool panicTriggered();

void panicClear();

// Wywoluj w petlach UI - sprawdza czy panic key zostal nacisniety
// (z `kalkSettings.panicKey`). Jesli tak, ustawia flage.
//
// WAZNE: NIE uzywamy inputKeyConsume() bo to konsumowaloby klawisz
// dla innych miejsc (np. KEY_ARROW = backspace w calc, KEY_4 = LEFT).
// Wlasna edge detection przez ostatni stan.
void panicCheck();

// Natychmiast narysuj ekran kalkulatora ("0") — dla miejsc, ktore po panic
// musza jeszcze chwile posprzatac w tle (np. zamkniecie polaczenia TLS w
// solve_screen.h), zeby ekran nie stal na "AI rozwiazuje". runCalculator()
// i tak przerysuje wlasciwy stan zaraz potem. Wspolrzedne jak _calcDraw
// (calculator.h: _CALC_RIGHT_X=251, _CALC_BASE_Y=60). fw 2.2.0.
void panicShowCalculator(U8G2& d);
