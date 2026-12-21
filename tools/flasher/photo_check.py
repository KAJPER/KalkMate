# -*- coding: utf-8 -*-
"""Ocena zdjecia z testu kamery NA KOMPUTERZE (pelna rozdzielczosc).

Kalkulator ocenia zdjecie sam (src/cam_quality.h), ale tylko na miniaturze 4x -
na wiecej nie ma czasu ani pamieci. Programator pobiera zdjecie kablem i tu
liczymy to samo + rzeczy, ktorych kalkulator nie sprawdza: uszkodzony / uciety
JPEG, ostrosc, pasy na czesci kadru.

Progi bledow (STRIPES/ROWS/BLACK/WHITE/FLAT) sa IDENTYCZNE z cam_quality.h -
przy zmianie tam zmien tez tu. Progi ostrzezen dobrane 2026-12-21 na probce
134 prawdziwych zdjec z kalkulatorow (te same zdjecia rozmyte sztucznie = nieostre)."""

import io

import numpy as np
from PIL import Image

STRIPES_PCT, STRIPES_AMP = 85, 1.5
ROWS_PCT, ROWS_AMP = 80, 8.0
MIN_SPREAD = 0.05
BLACK_P99, DARK_MEAN, WHITE_PCT, FLAT_CONTRAST = 24, 20, 60, 12
SHARP_MIN = 0.15            # ponizej = nieostre (prawdziwe zdjecia >= 0.17, rozmyte <= 0.14)
SHARP_GOOD = 0.25           # powyzej = ostre
SHARP_MIN_DETAIL = 6.0      # za malo krawedzi w kadrze, zeby ocenic ostrosc
PART_PCT, PART_AMP = 90, 4.0
CUT_ROWS_PCT = 4            # tyle % wysokosci od dolu jednolite = uciety JPEG


def _shrink(a, k):
    h, w = a.shape[0] // k * k, a.shape[1] // k * k
    return a[:h, :w].reshape(h // k, k, w // k, k).mean(axis=(1, 3))


def _pattern(img):
    """(procent, sila) wzoru stalego w pionie - _cqPattern z cam_quality.h."""
    d = np.diff(img.astype(np.float64), axis=1)
    h = d.shape[0]
    pct, amps, spread = 100, [], 1.0
    for b in range(4):
        p = d[h * b // 4: h * (b + 1) // 4]
        m2 = p.mean(axis=0) ** 2
        fixed, total = m2.sum(), (p ** 2).mean(axis=0).sum()
        pct = min(pct, int(100 * fixed / total + 0.5) if total > 0 else 0)
        amps.append((fixed / len(m2)) ** 0.5)
        f2 = (m2 ** 2).sum()
        spread = min(spread, fixed * fixed / (f2 * len(m2)) if f2 > 0 else 0)
    return (pct if spread >= MIN_SPREAD else 0), float(np.mean(amps))


def _tiles(a, k):
    h, w = a.shape[0] // k * k, a.shape[1] // k * k
    return a[:h, :w].reshape(h // k, k, w // k, k).transpose(0, 2, 1, 3).reshape(-1, k * k)


def _sharpness(y):
    """(ostrosc, ilosc krawedzi). Ostrosc = stosunek drobnych szczegolow do grubych
    w najbardziej wyrazistych miejscach kadru, po odjeciu szumu matrycy."""
    a1 = _shrink(y, 2)
    a2 = _shrink(a1, 2)
    a3 = _shrink(a2, 2)
    a4 = _shrink(a3, 2)

    def band(fine, coarse):
        # gladkie powiekszenie - "schodki" udawalyby drobne szczegoly
        up = np.asarray(Image.fromarray(coarse.astype(np.float32)).resize(
            (coarse.shape[1] * 2, coarse.shape[0] * 2), Image.Resampling.BICUBIC))
        return fine[:up.shape[0], :up.shape[1]] - up

    fine = _tiles(band(a1, a2), 64).var(axis=1)       # kafel 128 px zdjecia
    rough = _tiles(band(a3, a4), 16).var(axis=1)
    n = min(len(fine), len(rough))
    fine, rough = fine[:n], rough[:n]
    noise = np.percentile(fine, 10)
    top = np.argsort(rough)[-max(4, n // 20):]
    detail = float(np.sqrt(rough[top].mean()))
    return float(np.sqrt(max(0.0, fine[top].mean() - noise) / max(rough[top].mean(), 1e-6))), detail


def analyze(jpeg):
    """bytes JPEG -> dict: verdict (OK | DECODE | STRIPES | ROWS | BLACK | WHITE | FLAT),
    warnings (NOFOCUS, COLOR, DARK, PARTSTRIPES, CUT) i liczby. NIGDY nie rzuca."""
    try:
        im = Image.open(io.BytesIO(jpeg))
        im.load()                       # ucięty plik = wyjątek
        gray = im.mode == "L"
        rgb = np.asarray(im.convert("RGB"), dtype=np.float32)
    except Exception as e:  # noqa: BLE001
        return {"verdict": "DECODE", "warnings": [], "error": str(e)[:200]}
    y = rgb @ np.array([77, 150, 29], dtype=np.float32) / 256
    small = np.floor(_shrink(y, 4))
    p1, p99 = np.percentile(small, [1, 99])
    mean, contrast = float(small.mean()), float(p99 - p1)
    white = 100.0 * float((small >= 250).mean())
    col, col_amp = _pattern(small)
    row, row_amp = _pattern(small.T)
    if p99 < BLACK_P99:
        verdict = "BLACK"
    elif col >= STRIPES_PCT and col_amp >= STRIPES_AMP:
        verdict = "STRIPES"
    elif row >= ROWS_PCT and row_amp >= ROWS_AMP:
        verdict = "ROWS"
    elif white >= WHITE_PCT:
        verdict = "WHITE"
    elif contrast < FLAT_CONTRAST:
        verdict = "FLAT"
    else:
        verdict = "OK"
    r = {"verdict": verdict, "width": im.width, "height": im.height, "mean": round(mean),
         "contrast": round(contrast), "col_pct": col, "col_amp": round(col_amp, 1),
         "row_pct": row, "row_amp": round(row_amp, 1)}
    sharp, detail = _sharpness(y)
    r["sharpness"], r["detail"] = round(sharp, 3), round(detail, 1)
    parts = [_pattern(q) for q in np.array_split(small, 4, axis=1)]
    r["part_pct"], r["part_amp"] = max(((p, round(a, 1)) for p, a in parts if a >= PART_AMP), default=(0, 0.0))
    std = y.std(axis=1)
    flat = 0
    while flat < len(std) and std[-1 - flat] < 0.7:
        flat += 1
    # czarny / bialy dol to zwykle tlo pod kartka; uciety JPEG konczy sie szarym
    if flat and not 24 < float(y[-flat:].mean()) < 235:
        flat = 0
    r["cut_pct"] = round(100.0 * flat / len(std), 1)
    c = rgb.mean(axis=(0, 1))
    w = r["warnings"] = []
    if verdict == "OK":
        if r["cut_pct"] >= CUT_ROWS_PCT:
            w.append("CUT")
        if r["part_pct"] >= PART_PCT:
            w.append("PARTSTRIPES")
        if detail >= SHARP_MIN_DETAIL and sharp < SHARP_MIN:
            w.append("NOFOCUS")
        if not gray and c.max() >= 40 and c.max() > 4 * c.min():
            w.append("COLOR")
        if mean < DARK_MEAN:
            w.append("DARK")
    return r


def describe(r):
    """Jedno zdanie dla czlowieka (okno programatora / log)."""
    if r["verdict"] == "DECODE":
        return "pliku nie da sie odczytac"
    if r["detail"] < SHARP_MIN_DETAIL:
        sharp = "ostrosci nie da sie ocenic (za malo szczegolow w kadrze)"
    else:
        sharp = ("ostre" if r["sharpness"] >= SHARP_GOOD
                 else "lekko nieostre" if r["sharpness"] >= SHARP_MIN else "NIEOSTRE")
    light = "ciemne" if r["mean"] < 45 else "bardzo jasne" if r["mean"] > 215 else "jasnosc dobra"
    stripes = max(r["col_pct"] if r["col_amp"] >= STRIPES_AMP else 0,
                  r["row_pct"] if r["row_amp"] >= ROWS_AMP else 0)
    return f"{r['width']}x{r['height']}, {sharp}, {light}, pasy {stripes}%"
