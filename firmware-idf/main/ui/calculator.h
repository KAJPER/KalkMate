#pragma once
// ========================================================================
// ui/calculator.h — tryb kalkulatora + odblokowanie AI kodem, C/CE 5 s = reset
// Zrodlo: src/calculator.h  |  Grupa portu: G4
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include "kalk/display.h"

#define _CALC_BASE_Y    60     // dolna krawedz duzych cyfr (44 px, ekran 64 px)
#define _CALC_RIGHT_X   251    // prawa krawedz ostatniej cyfry

// ---------------------------------------------------------------------
//  Główna pętla kalkulatora
//  Wraca gdy:
//   - wpisano sekwencję zgadzającą się z aiUnlockCode → return
//  Ratunkowy reset fabryczny: przytrzymaj C/CE 5 s — menu potwierdzenia
//  (factory_reset.h) pojawia sie od razu, jeszcze w trakcie trzymania.
//  Dostepne bez wpisywania kodu AI — inaczej wadliwy klawisz uzyty w kodzie
//  blokowalby jedyna droge do jego zmiany.
// ---------------------------------------------------------------------
void runCalculator(U8G2& u8g2);
