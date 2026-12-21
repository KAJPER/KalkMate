#pragma once
// ========================================================================
// ui/seg7.h — cyfry 7-segmentowe (tryb kalkulatora, panic)
// Zrodlo: src/seg7.h  |  Grupa portu: G1
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include "kalk/display.h"

#ifndef SEG7_GHOST
#define SEG7_GHOST 0
#endif

struct Seg7Size {
    uint8_t w;     // szerokosc cyfry (px)
    uint8_t h;     // wysokosc cyfry (px)
    uint8_t t;     // grubosc segmentu (nieparzysta)
    uint8_t gap;   // odstep miedzy znakami
    uint8_t sg;    // przerwa na stykach segmentow
};

// Duze cyfry: 44 px wysokosci, pitch 28 px -> 9 cyfr w 250 px.
inline constexpr Seg7Size SEG7_BIG   = { 24, 44, 5, 4, 2 };
// Male (wykladnik "E-5"): polowa wysokosci duzych.
inline constexpr Seg7Size SEG7_SMALL = { 12, 21, 3, 2, 1 };

// Szerokosc napisu w px (bez odstepu za ostatnim znakiem).
int seg7Width(const char* str, const Seg7Size& s);

// Rysuje napis od x; baseline = dolna krawedz cyfr (jak w drawStr).
void seg7Draw(U8G2& u8g2, int x, int baseline, const char* str, const Seg7Size& s,
                     bool ghosts = SEG7_GHOST);

// Wyrownanie do prawej: prawa krawedz ostatniego znaku na xRight.
void seg7DrawRight(U8G2& u8g2, int xRight, int baseline, const char* str, const Seg7Size& s,
                          bool ghosts = SEG7_GHOST);
