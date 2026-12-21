// Ocena miniatur zdjec tym samym kodem, co firmware (src/cam_quality.h).
// g++ -O2 -o cq_eval cq_eval.cpp && ./cq_eval part0.bin part1.bin ... > wyniki.csv
// Format wejscia (dump.js): nazwa[80], u32 w, u32 h, w*h*3 bajtow RGB.
#include <cstdio>
#include <vector>
#include "cam_quality.h"
int main(int argc, char** argv) {
    puts("plik,werdykt,mean,contrast,p99,white,colPct,colAmp,rowPct,rowAmp,r,g,b,kolor,linie");
    for (int i = 1; i < argc; i++) {
        FILE* f = fopen(argv[i], "rb");
        if (!f) return 1;
        char name[80]; uint32_t wh[2];
        while (fread(name, 1, 80, f) == 80 && fread(wh, 4, 2, f) == 2) {
            const size_t n = (size_t)wh[0] * wh[1];
            std::vector<uint8_t> rgb(n * 3), y(n);
            if (fread(rgb.data(), 1, n * 3, f) != n * 3) return 2;
            uint64_t c[3] = {0, 0, 0};
            for (size_t k = 0; k < n; k++) {
                const uint8_t* p = &rgb[k * 3];
                y[k] = (uint8_t)((p[0] * 77 + p[1] * 150 + p[2] * 29) >> 8);
                for (int q = 0; q < 3; q++) c[q] += p[q];
            }
            int la = 0, lb = 0;
            CamQResult r;
            camQualityAnalyze(y.data(), wh[0], wh[1], &r);
            name[79] = 0;
            printf("%s,%d,%u,%u,%u,%u,%u,%.2f,%u,%.2f,%u,%u,%u,%d,%d\n", name, r.verdict, r.mean, r.contrast, r.p99,
                   r.whitePct, r.colPct, r.colAmp, r.rowPct, r.rowAmp, (unsigned)(c[0] / n),
                   (unsigned)(c[1] / n), (unsigned)(c[2] / n),
                   camQualityColorCast(c[0] / n, c[1] / n, c[2] / n), camQualityDataLines(y.data(), n, &la, &lb));
        }
        fclose(f);
    }
}
