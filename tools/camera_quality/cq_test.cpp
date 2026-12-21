// Testy src/cam_quality.h na sztucznych obrazach. g++ -O2 -I../../src cq_test.cpp && ./a.out
#include <cstdio>
#include <cstdlib>
#include <vector>
#include "cam_quality.h"
static const int W = 512, H = 384;
typedef std::vector<uint8_t> Img;
static int fails = 0;
static uint8_t cl(int v) { return v < 0 ? 0 : v > 255 ? 255 : v; }
static int rnd(int n) { return rand() % n; }
static void expect(const char* n, const Img& i, int want) {
    CamQResult r; camQualityAnalyze(i.data(), W, H, &r);
    const bool ok = r.verdict == want; fails += !ok;
    printf("%s %-26s werdykt=%d (ma byc %d) mean=%u c=%u col=%u/%.1f row=%u/%.1f\n", ok ? "OK  " : "BLAD", n, r.verdict, want,
           r.mean, r.contrast, r.colPct, r.colAmp, r.rowPct, r.rowAmp);
}
static void lines(const char* n, const Img& i, int want, int wa, int wb) {
    int a = -1, b = -1; const int g = camQualityDataLines(i.data(), 160 * 120, &a, &b);
    const bool ok = g == want && (!want || a == wa) && (want != 2 || b == wb); fails += !ok;
    printf("%s linie: %-19s wynik=%d D%d D%d\n", ok ? "OK  " : "BLAD", n, g, a, b);
}
int main() {
    srand(1);
    Img t(W * H);
    auto fill = [&](auto f) { for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) t[y * W + x] = cl(f(x, y)); };
    std::vector<int> c(2000); for (auto& v : c) v = rnd(40) - 20;
    fill([&](int x, int y) { return 200 + c[x] + rnd(3) - (abs(x - 256) + abs(y - 192)) / 12; }); expect("pionowe pasy", t, CQ_STRIPES);
    fill([&](int x, int y) { return 45 + c[x] + rnd(3); }); expect("ciemne pionowe pasy", t, CQ_STRIPES);
    fill([&](int x, int y) { return 90 + c[y] + rnd(3); }); expect("poziome pasy", t, CQ_ROWS);
    fill([&](int x, int y) { return rnd(4); }); expect("czarne", t, CQ_BLACK);
    fill([&](int x, int y) { return 255; }); expect("biale", t, CQ_WHITE);
    fill([&](int x, int y) { return 120 + rnd(4); }); expect("jednolite", t, CQ_FLAT);
    fill([&](int x, int y) { return ((y / 8) % 3 == 0 && rnd(3) == 0) ? 60 : 190 + rnd(5); }); expect("wiersze tekstu", t, CQ_OK);
    fill([&](int x, int y) { return ((x + y / 40) % 10 == 0 || (y + x / 40) % 10 == 0) ? 130 : 200 + rnd(5); }); expect("kratka lekko krzywo", t, CQ_OK);
    fill([&](int x, int y) { return (x > 100 && x < 400 ? 200 : 40) + rnd(6); }); expect("pionowa krawedz kartki", t, CQ_OK);
    Img p(160 * 120); for (int i = 0; i < 160 * 120; i++) p[i] = cl(40 + (i % 160) + rnd(20) - (i / 160) / 3);
    lines("zdrowe", p, 0, 0, 0);
    for (int k = 0; k < 7; k++) { Img q = p; for (auto& v : q) v &= ~(1 << k); lines("stale 0", q, 1, k, 0); }
    for (int k = 0; k < 4; k++) { Img q = p; for (auto& v : q) v |= 1 << k; lines("stale 1", q, 1, k, 0); }
    for (int k = 0; k < 7; k++) { Img q = p; for (auto& v : q) { int o = ((v >> k) | (v >> (k + 1))) & 1; v = (v & ~(3 << k)) | (o * (3 << k)); } lines("mostek", q, 2, k, k + 1); }
    Img d(160 * 120); for (auto& v : d) v = 3 + rnd(4); lines("ciemno", d, 0, 0, 0);
    printf("%s: bledow %d\n", fails ? "BLAD" : "WSZYSTKO OK", fails);
    return fails != 0;
}
