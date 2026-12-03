#pragma once
// =====================================================================
//  seg7.h — cyfry w stylu wyswietlacza 7-segmentowego (LCD kalkulatora)
//
//  Rysowane prymitywami u8g2 (bez fontu): kazda cyfra to 7 segmentow
//  o scietych koncach. Segmenty wylaczone ("duchy", jak na prawdziwym
//  LCD) rysowane rzadkim ditheringiem 25% — na OLED wygladaja jak
//  przygaszone. Domyslnie WYLACZONE (SEG7_GHOST 0) — kropkowane duchy
//  wygladaly jak smieci (np. "pałka" na srodku zera). SEG7_GHOST 1 wlacza.
//
//  Obslugiwane znaki: 0-9 . - E e r o (spacja = pusta komorka).
//  Kropka zajmuje waska komorke (jak w zapisie "3.14" na kalkulatorze).
// =====================================================================

#include <U8g2lib.h>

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
static const Seg7Size SEG7_BIG   = { 24, 44, 5, 4, 2 };
// Male (wykladnik "E-5"): polowa wysokosci duzych.
static const Seg7Size SEG7_SMALL = { 12, 21, 3, 2, 1 };

// Bity segmentow: a=1 b=2 c=4 d=8 e=16 f=32 g=64
static uint8_t _seg7Mask(char c) {
    static const uint8_t DIG[10] = { 0x3F, 0x06, 0x5B, 0x4F, 0x66, 0x6D, 0x7D, 0x07, 0x7F, 0x6F };
    if (c >= '0' && c <= '9') return DIG[c - '0'];
    switch (c) {
        case '-':           return 0x40;
        case 'E': case 'e': return 0x79;
        case 'r':           return 0x50;
        case 'o':           return 0x5C;
        default:            return 0x00;
    }
}

static int seg7CharW(char c, const Seg7Size& s) {
    return (c == '.') ? s.t + s.gap : s.w + s.gap;
}

// Szerokosc napisu w px (bez odstepu za ostatnim znakiem).
static int seg7Width(const char* str, const Seg7Size& s) {
    int w = 0;
    for (const char* p = str; *p; p++) w += seg7CharW(*p, s);
    return w > 0 ? w - s.gap : 0;
}

static inline void _seg7Px(U8G2& u8g2, int x, int y, bool ghost) {
    if (!ghost || (((x | y) & 1) == 0)) u8g2.drawPixel(x, y);   // duch: co 2. kolumna w co 2. wierszu
}

// Segment poziomy: srodek od x0 do x1 na wysokosci yc, sciete konce.
static void _seg7H(U8G2& u8g2, int x0, int x1, int yc, int t, bool ghost) {
    const int hh = t / 2;
    for (int i = 0; i < t; i++) {
        const int d = abs(i - hh);
        const int y = yc - hh + i;
        if (!ghost) { if (x1 - x0 + 1 - 2 * d > 0) u8g2.drawHLine(x0 + d, y, x1 - x0 + 1 - 2 * d); continue; }
        for (int x = x0 + d; x <= x1 - d; x++) _seg7Px(u8g2, x, y, true);
    }
}

// Segment pionowy: srodek od y0 do y1 na kolumnie xc, sciete konce.
static void _seg7V(U8G2& u8g2, int xc, int y0, int y1, int t, bool ghost) {
    const int hh = t / 2;
    for (int i = 0; i < t; i++) {
        const int d = abs(i - hh);
        const int x = xc - hh + i;
        if (!ghost) { if (y1 - y0 + 1 - 2 * d > 0) u8g2.drawVLine(x, y0 + d, y1 - y0 + 1 - 2 * d); continue; }
        for (int y = y0 + d; y <= y1 - d; y++) _seg7Px(u8g2, x, y, true);
    }
}

// Jedna komorka cyfry: lewy gorny rog (x, top).
static void _seg7Cell(U8G2& u8g2, int x, int top, uint8_t mask, const Seg7Size& s, bool ghosts) {
    const int hh = s.t / 2;
    const int L = x + hh, R = x + s.w - 1 - hh;
    const int T = top + hh, B = top + s.h - 1 - hh, M = top + (s.h - 1) / 2;
    const int g = s.sg;
    for (int seg = 0; seg < 7; seg++) {
        const bool on = mask & (1 << seg);
        if (!on && !ghosts) continue;
        const bool gh = !on;
        switch (seg) {
            case 0: _seg7H(u8g2, L + g, R - g, T, s.t, gh); break;   // a
            case 1: _seg7V(u8g2, R, T + g, M - g, s.t, gh); break;   // b
            case 2: _seg7V(u8g2, R, M + g, B - g, s.t, gh); break;   // c
            case 3: _seg7H(u8g2, L + g, R - g, B, s.t, gh); break;   // d
            case 4: _seg7V(u8g2, L, M + g, B - g, s.t, gh); break;   // e
            case 5: _seg7V(u8g2, L, T + g, M - g, s.t, gh); break;   // f
            case 6: _seg7H(u8g2, L + g, R - g, M, s.t, gh); break;   // g
        }
    }
}

// Rysuje napis od x; baseline = dolna krawedz cyfr (jak w drawStr).
static void seg7Draw(U8G2& u8g2, int x, int baseline, const char* str, const Seg7Size& s,
                     bool ghosts = SEG7_GHOST) {
    const int top = baseline - s.h + 1;
    for (const char* p = str; *p; p++) {
        if (*p == '.') {
            u8g2.drawBox(x, baseline - s.t + 1, s.t, s.t);
        } else if (*p != ' ') {
            _seg7Cell(u8g2, x, top, _seg7Mask(*p), s, ghosts);
        }
        x += seg7CharW(*p, s);
    }
}

// Wyrownanie do prawej: prawa krawedz ostatniego znaku na xRight.
static void seg7DrawRight(U8G2& u8g2, int xRight, int baseline, const char* str, const Seg7Size& s,
                          bool ghosts = SEG7_GHOST) {
    int x = xRight - seg7Width(str, s) + 1;
    if (x < 0) x = 0;
    seg7Draw(u8g2, x, baseline, str, s, ghosts);
}
