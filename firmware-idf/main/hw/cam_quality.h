#pragma once
// =====================================================================
//  cam_quality.h — ocena TRESCI zdjecia z kamery (nie tylko "czy jest JPEG")
//
//  Powod (2026-12-21, 90DA725129F8): poprawny plik JPEG, a w srodku same
//  pionowe pasy. Test kamery na linii sprawdzal tylko plik i by to przepuscil.
//
//  Czysty C++ bez Arduino/ESP-IDF — ten sam plik kompiluje sie na PC
//  (tools/camera_quality/cq_eval.cpp) i na nim dobrano progi na prawdziwych
//  zdjeciach. Identyczna kopia: firmware-idf/main/hw/cam_quality.h.
//
//  Wejscie: jasnosc 8-bit, pomniejszona 4x (srednia blokow 4x4).
// =====================================================================
#include <stdint.h>
#include <stddef.h>
#include <math.h>

enum CamQVerdict : uint8_t {
    CQ_OK = 0,
    CQ_STRIPES,   // pionowe pasy — kolumny stale na calej wysokosci
    CQ_ROWS,      // poziome pasy
    CQ_BLACK,     // czarne
    CQ_WHITE,     // przeswietlone
    CQ_FLAT       // jednolite, bez szczegolow
};

// Progi — zmierzone 2026-12-21 na 2713 zdjeciach z prawdziwych urzadzen:
//   pionowe pasy: zepsute 98-100%, najgorsze z pozostalych 60%,
//   poziome pasy: egzemplarz z realna wada 83-98% przy sile >= 8; migotanie
//   lampy/monitora tez daje wysoki procent, ale sile ponizej ~5.
#define CQ_STRIPES_PCT   85
#define CQ_STRIPES_AMP   1.5f
#define CQ_ROWS_PCT      80
#define CQ_ROWS_AMP      8.0f
#define CQ_MIN_SPREAD    0.05
#define CQ_BLACK_P99     24      // nawet najjasniejszy 1% obrazu jest czarny
#define CQ_DARK_MEAN     20      // ostrzezenie: bardzo ciemno
#define CQ_WHITE_PCT     60
#define CQ_FLAT_CONTRAST 12

struct CamQResult {
    CamQVerdict verdict;
    uint8_t  mean;       // srednia jasnosc 0-255
    uint8_t  contrast;   // p99 - p1
    uint8_t  p1, p99;
    uint8_t  whitePct;   // % pikseli >= 250
    uint16_t colPct;     // % drobnych zmian poziomych stalych w pionie (pasy = ~100)
    uint16_t rowPct;     // to samo dla wierszy
    float    colAmp;     // sila pasow (RMS, poziomy jasnosci)
    float    rowAmp;
};

// Udzial wzoru STALEGO w pionie w drobnych zmianach jasnosci miedzy sasiednimi
// kolumnami. d(x,y) = I(x+1,y) - I(x,y). Pasy: d nie zalezy od y, wiec
// (srednia po y)^2 ~ srednia z d^2 -> 100%. Prawdziwa scena: krawedzie sa
// w roznych miejscach roznych wierszy, a szum sie usrednia -> kilka %.
// Liczone osobno w 4 pasmach wysokosci i brane MINIMUM: pionowa krawedz kartki
// albo kratka zajmuje zwykle czesc kadru, a wada matrycy — caly.
// stepAlong/stepAcross pozwalaja uzyc tej samej funkcji dla wierszy.
static void _cqPattern(const uint8_t* img, int nAcross, int nAlong, int stepAcross, int stepAlong,
                       uint16_t* pct, float* amp) {
    int minPct = 100;
    double ampSum = 0, spreadMin = 1.0;
    const int bands = 4;
    for (int b = 0; b < bands; b++) {
        const int a0 = nAlong * b / bands, a1 = nAlong * (b + 1) / bands, n = a1 - a0;
        double fixedE = 0, totalE = 0, fixedE2 = 0;
        for (int x = 0; x + 1 < nAcross; x++) {
            int32_t s = 0;
            uint32_t s2 = 0;
            const uint8_t* p = img + (size_t)x * stepAcross + (size_t)a0 * stepAlong;
            for (int a = 0; a < n; a++, p += stepAlong) {
                const int d = (int)p[stepAcross] - (int)p[0];
                s += d;
                s2 += (uint32_t)(d * d);
            }
            const double m = (double)s / n;
            fixedE += m * m;
            fixedE2 += m * m * m * m;
            totalE += (double)s2 / n;
        }
        const int pc = totalE > 0 ? (int)(100.0 * fixedE / totalE + 0.5) : 0;
        if (pc < minPct) minPct = pc;
        ampSum += sqrt(fixedE / (nAcross > 1 ? nAcross - 1 : 1));
        // Jaka czesc kolumn bierze udzial we wzorze: pasy ~0.3, jedna idealnie
        // pionowa krawedz (kartka, ekran) ~0.01 — to nie sa pasy.
        const double spread = fixedE2 > 0 ? fixedE * fixedE / (fixedE2 * (nAcross - 1)) : 0;
        if (spread < spreadMin) spreadMin = spread;
    }
    *pct = spreadMin >= CQ_MIN_SPREAD ? (uint16_t)minPct : 0;
    *amp = (float)(ampSum / bands);
}

static void camQualityAnalyze(const uint8_t* img, int w, int h, CamQResult* r) {
    uint32_t hist[256] = {0};
    uint64_t sum = 0;
    const uint32_t n = (uint32_t)w * (uint32_t)h;
    for (uint32_t i = 0; i < n; i++) { hist[img[i]]++; sum += img[i]; }
    r->mean = (uint8_t)(sum / (n ? n : 1));
    uint32_t acc = 0;
    int p1 = -1, p99 = 255;
    for (int v = 0; v < 256; v++) {
        acc += hist[v];
        if (p1 < 0 && acc * 100ULL >= n) p1 = v;
        if (acc * 100ULL >= n * 99ULL) { p99 = v; break; }
    }
    r->p1 = (uint8_t)(p1 < 0 ? 0 : p1);
    r->p99 = (uint8_t)p99;
    r->contrast = (uint8_t)(r->p99 - r->p1);
    uint32_t white = 0;
    for (int v = 250; v < 256; v++) white += hist[v];
    r->whitePct = (uint8_t)(100ULL * white / (n ? n : 1));

    _cqPattern(img, w, h, 1, w, &r->colPct, &r->colAmp);
    _cqPattern(img, h, w, w, 1, &r->rowPct, &r->rowAmp);

    // Pasy PRZED czarnym/plaskim: ciemne pasy to nadal wada matrycy, a nie
    // zakryty obiektyw. Zdjecie prawie czarne ma jednak za maly sygnal.
    if (r->p99 < CQ_BLACK_P99)                                             r->verdict = CQ_BLACK;
    else if (r->colPct >= CQ_STRIPES_PCT && r->colAmp >= CQ_STRIPES_AMP)   r->verdict = CQ_STRIPES;
    else if (r->rowPct >= CQ_ROWS_PCT && r->rowAmp >= CQ_ROWS_AMP)         r->verdict = CQ_ROWS;
    else if (r->whitePct >= CQ_WHITE_PCT)                                  r->verdict = CQ_WHITE;
    else if (r->contrast < CQ_FLAT_CONTRAST)                               r->verdict = CQ_FLAT;
    else                                                                   r->verdict = CQ_OK;
}

// Silny zafarb (np. brak jednej skladowej): srednie R/G/B calego zdjecia.
static bool camQualityColorCast(uint8_t r, uint8_t g, uint8_t b) {
    const int hi = r > g ? (r > b ? r : b) : (g > b ? g : b);
    const int lo = r < g ? (r < b ? r : b) : (g < b ? g : b);
    return hi >= 40 && hi * 10 > lo * 40;      // > 4x
}

// Linie danych kamery D0..D7 na SUROWEJ klatce podgladu (8 bit/piksel, bez
// JPEG). 0 = nic podejrzanego, 1 = linia *a stale 0/1, 2 = linie *a i *b
// zawsze takie same (mostek). Niskie bity prawdziwego obrazu zawsze sie
// zmieniaja; dla bitow 4-6 wymagamy, zeby zmienial sie ktorys starszy bit
// (inaczej to po prostu ciemna/jasna scena). D7 samego nie da sie ocenic.
static int camQualityDataLines(const uint8_t* raw, size_t n, int* a, int* b) {
    if (n < 1000) return 0;
    bool seen[256] = {false};
    uint32_t ones[8] = {0}, diff[8][8] = {{0}};
    for (size_t i = 0; i < n; i++) {
        const uint8_t v = raw[i];
        seen[v] = true;
        for (int k = 0; k < 8; k++) {
            ones[k] += (v >> k) & 1;
            for (int j = k + 1; j < 8; j++) diff[k][j] += ((v >> k) ^ (v >> j)) & 1;
        }
    }
    int distinct = 0;
    for (int v = 0; v < 256; v++) distinct += seen[v];
    if (distinct < 16) return 0;               // za malo tresci (ciemno)
    bool live[8];                              // bit zmienia sie w >= 2% pikseli
    for (int k = 0; k < 8; k++) live[k] = ones[k] * 50ULL >= n && (n - ones[k]) * 50ULL >= n;
    for (int k = 0; k < 7; k++) {
        if (ones[k] != 0 && ones[k] != n) continue;
        bool higher = k < 4;
        for (int j = k + 1; j < 8; j++) higher = higher || live[j];
        if (higher) { *a = k; return 1; }
    }
    for (int k = 0; k < 8; k++)
        for (int j = k + 1; j < 8; j++)
            if (live[k] && live[j] && diff[k][j] == 0) { *a = k; *b = j; return 2; }
    return 0;
}
