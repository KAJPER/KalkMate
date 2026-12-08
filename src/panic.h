#pragma once
// =====================================================================
//  panic.h — globalny panic button (powrot do trybu kalkulatora z dowolnego ekranu)
//
//  Klawisz panic ustawiany w kalkSettings.panicKey (domyslnie KEY_MU).
//  Gdy panic naciety, ustawiamy flage `_panicRequested`. Kazdy UI screen
//  sprawdza ja w petli (panicTriggered()) i jesli true - return.
//
//  main.cpp loop() po wyjsciu z UI screen sprawdza flage i jesli
//  ustawiona, wywoluje runCalculator + panicClear().
// =====================================================================

#include <Arduino.h>
#include "input.h"
#include "settings_screen.h"
#include "seg7.h"

// Definicja w main.cpp — extern zeby wszystkie TU widzialy tę sama zmienna
extern volatile bool _panicRequested;

inline bool panicTriggered() { return _panicRequested; }
inline void panicClear()      { _panicRequested = false; }

// Wywoluj w petlach UI - sprawdza czy panic key zostal nacisniety
// (z `kalkSettings.panicKey`). Jesli tak, ustawia flage.
//
// WAZNE: NIE uzywamy inputKeyConsume() bo to konsumowaloby klawisz
// dla innych miejsc (np. KEY_ARROW = backspace w calc, KEY_4 = LEFT).
// Wlasna edge detection przez ostatni stan.
inline void panicCheck() {
    KalkKey pk = (KalkKey)kalkSettings.panicKey;
    if (pk == KEY_NONE || pk >= KEY_COUNT) return;

    static bool _panicLastDown = false;
    bool nowDown = inputKeyDown(pk);
    if (nowDown && !_panicLastDown) {
        _panicRequested = true;
    }
    _panicLastDown = nowDown;
}

// Natychmiast narysuj ekran kalkulatora ("0") — dla miejsc, ktore po panic
// musza jeszcze chwile posprzatac w tle (np. zamkniecie polaczenia TLS w
// solve_screen.h), zeby ekran nie stal na "AI rozwiazuje". runCalculator()
// i tak przerysuje wlasciwy stan zaraz potem. Wspolrzedne jak _calcDraw
// (calculator.h: _CALC_RIGHT_X=251, _CALC_BASE_Y=60). fw 2.2.0.
inline void panicShowCalculator(U8G2& d) {
    d.clearBuffer();
    seg7DrawRight(d, 251, 60, "0", SEG7_BIG);
    d.sendBuffer();
}
