// ui/seg7.cpp — cyfry w stylu wyswietlacza 7-segmentowego (LCD kalkulatora)
// Port 1:1 z src/seg7.h. Rysowane prymitywami u8g2 (bez fontu); obslugiwane
// znaki: 0-9 . - E e r o (spacja = pusta komorka).
#include "ui/seg7.h"

#include <cstdlib>

#include "kalk/display.h"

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
int seg7Width(const char* str, const Seg7Size& s) {
    int w = 0;
    for (const char* p = str; *p; p++) w += seg7CharW(*p, s);
    return w > 0 ? w - s.gap : 0;
}

static void _seg7Px(U8G2& u8g2, int x, int y, bool ghost) {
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
void seg7Draw(U8G2& u8g2, int x, int baseline, const char* str, const Seg7Size& s,
                     bool ghosts) {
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
void seg7DrawRight(U8G2& u8g2, int xRight, int baseline, const char* str, const Seg7Size& s,
                          bool ghosts) {
    int x = xRight - seg7Width(str, s) + 1;
    if (x < 0) x = 0;
    seg7Draw(u8g2, x, baseline, str, s, ghosts);
}
