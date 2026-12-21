// ui/panic.cpp — globalny panic button (powrot do trybu kalkulatora z
// dowolnego ekranu). Port 1:1 z src/panic.h + definicja _panicRequested
// (dawniej src/main.cpp).
//
//  Klawisz panic ustawiany w kalkSettings.panicKey (domyslnie KEY_MU).
//  Gdy panic naciety, ustawiamy flage `_panicRequested`. Kazdy UI screen
//  sprawdza ja w petli (panicTriggered()) i jesli true - return.
//  app/app (petla glowna) po wyjsciu z UI screen sprawdza flage i jesli
//  ustawiona, wywoluje runCalculator + panicClear().
#include "ui/panic.h"

#include "app/settings.h"
#include "hw/input.h"
#include "ui/seg7.h"

// Definicja globalnej flagi panic (extern w panic.h)
volatile bool _panicRequested = false;

bool panicTriggered() { return _panicRequested; }
void panicClear()      { _panicRequested = false; }

void panicCheck() {
    KalkKey pk = (KalkKey)kalkSettings.panicKey;
    if (pk == KEY_NONE || pk >= KEY_COUNT) return;

    static bool _panicLastDown = false;
    bool nowDown = inputKeyDown(pk);
    if (nowDown && !_panicLastDown) {
        _panicRequested = true;
    }
    _panicLastDown = nowDown;
}

void panicShowCalculator(U8G2& d) {
    d.clearBuffer();
    seg7DrawRight(d, 251, 60, "0", SEG7_BIG);
    d.sendBuffer();
}
