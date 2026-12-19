#!/usr/bin/env python3
"""
Generator lead magnetu: public/materialy/30-zadan-maturalnych.pdf

30 zadan w stylu matury CKE (12 matematyka, 9 fizyka, 9 chemia) z pelnymi
rozwiazaniami. KAZDA odpowiedz jest sprawdzana rachunkowo w check_all()
(assert) — generator nie zapisze PDF, jesli ktorys wynik sie nie zgadza.

Render: HTML -> PDF przez Chromium (Playwright z node_modules strony),
fonty systemowe (polskie znaki). Kolory jak w maili (email-templates/layout.ts C).

Uzycie (z katalogu website/):
    python3 scripts/generate-lead-magnet.py            # generuje PDF
    python3 scripts/generate-lead-magnet.py --check    # tylko weryfikacja rachunkow
    python3 scripts/generate-lead-magnet.py --html out.html  # dodatkowo zapisz HTML
"""
from __future__ import annotations

import html
import math
import os
import subprocess
import sys
import tempfile
from fractions import Fraction as F
from itertools import product

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # website/
OUT = os.path.join(ROOT, "public", "materialy", "30-zadan-maturalnych.pdf")

# Kolory marki (src/lib/email-templates/layout.ts, C)
C = {
    "ink": "#0B0B0B", "card": "#141414", "cardLine": "#2A2A2A", "paper": "#F2EDE3",
    "paperSub": "#9C9890", "paperDim": "#6B6863", "signal": "#D8FF3D", "signalDark": "#1A1F08",
}


def close(a: float, b: float, tol: float = 1e-9) -> bool:
    return abs(a - b) <= tol * max(1.0, abs(a), abs(b))


# ===========================================================================
# Weryfikacja rachunkowa (kazde zadanie liczone niezaleznie od tekstu)
# ===========================================================================

def check_all() -> None:
    # --- MATEMATYKA ---
    # M1: x^2 - 5x + 6 <= 0  ->  [2, 3]
    sols = [x / 100 for x in range(-1000, 1001) if (x / 100) ** 2 - 5 * (x / 100) + 6 <= 1e-12]
    assert close(min(sols), 2) and close(max(sols), 3)
    # M2: ciag arytm. a3=7, a7=19 -> r=3, a1=1, S10=145
    r = F(19 - 7, 7 - 3); a1 = 7 - 2 * r
    assert (r, a1) == (3, 1) and sum(a1 + k * r for k in range(10)) == 145
    # M3: ciag geom. a1=3, q=2: S6=189, a6=96
    assert sum(3 * 2 ** k for k in range(6)) == 189 and 3 * 2 ** 5 == 96
    # M4: log2(32) - log3(9) + log(1000) = 6 ; log2(1/8) = -3
    assert close(math.log2(32) - math.log(9, 3) + math.log10(1000), 6)
    # M5: prosta przez A(-1,2), B(3,10): y=2x+4 ; prostopadla przez C(2,-1): y=-x/2
    a = F(10 - 2, 3 - (-1)); b = 2 - a * (-1)
    assert (a, b) == (2, 4)
    ap = -1 / a; bp = -1 - ap * 2
    assert (ap, bp) == (F(-1, 2), 0)
    # M6: sin a = 3/5, a ostry -> cos=4/5, tg=3/4, sin2a = 24/25
    s = F(3, 5); c2 = 1 - s * s
    assert c2 == F(16, 25)
    c = F(4, 5)
    assert s / c == F(3, 4) and 2 * s * c == F(24, 25)
    # M7: trojkat 6-8-10: P=24, R=5, r=2
    hyp = math.hypot(6, 8)
    assert close(hyp, 10) and 6 * 8 / 2 == 24 and close(hyp / 2, 5)
    assert close(2 * 24 / (6 + 8 + 10), 2) and close((6 + 8 - 10) / 2, 2)
    # M8: graniastoslup prawidlowy czworokatny a=4, przekatna 9 -> H=7, V=112, Pc
    H2 = 81 - 2 * 16
    assert H2 == 49 and 16 * 7 == 112
    assert 2 * 16 + 4 * 4 * 7 == 144
    # M9: dwie kostki, suma jest liczba pierwsza: 15/36 = 5/12
    primes = {2, 3, 5, 7, 11}
    cnt = sum(1 for x, y in product(range(1, 7), repeat=2) if x + y in primes)
    assert cnt == 15 and F(cnt, 36) == F(5, 12)
    # M10: 5000 zl, 4% rocznie, kap. roczna, 2 lata -> 5408 zl ; po 19% podatku od odsetek: 5330,48
    assert close(5000 * 1.04 ** 2, 5408)
    assert close(5000 + 408 * 0.81, 5330.48)
    # M11: f(x)=x^3-3x^2-9x+1, f'=3(x+1)(x-3), f(-1)=6, f(3)=-26
    f = lambda x: x ** 3 - 3 * x ** 2 - 9 * x + 1
    fp = lambda x: 3 * x ** 2 - 6 * x - 9
    assert fp(-1) == 0 and fp(3) == 0 and f(-1) == 6 and f(3) == -26
    assert fp(-2) > 0 and fp(0) < 0 and fp(4) > 0
    # M12: ogrodzenie 120 m, 3 boki (2y + x = 120), max P = 1800 dla y=30, x=60
    best = max(((y * (120 - 2 * y)), y) for y in [k / 10 for k in range(0, 601)])
    assert close(best[0], 1800) and close(best[1], 30)

    # --- FIZYKA (g = 10 m/s^2, chyba ze podano inaczej) ---
    # F1: a=2, t=5 -> v=10, s=25 ; s w 5. sekundzie = s(5)-s(4) = 25-16 = 9
    assert 2 * 5 == 10 and 0.5 * 2 * 25 == 25 and 0.5 * 2 * 25 - 0.5 * 2 * 16 == 9
    # F2: rzut poziomy h=20, v0=15: t=2, z=30, vk=25
    t = math.sqrt(2 * 20 / 10)
    assert close(t, 2) and close(15 * t, 30) and close(math.hypot(15, 10 * t), 25)
    # F3: m=2, F=10, mu=0.2 -> T=4, a=3 ; s po 4 s = 24
    T = 0.2 * 2 * 10
    assert close(T, 4) and close((10 - T) / 2, 3) and close(0.5 * 3 * 16, 24)
    # F4: m=10, h=5, v=8 -> Ep=500, Ek=320, Q=180 ; srednia sila oporu na drodze 15 m = 12 N
    assert 10 * 10 * 5 == 500 and 0.5 * 10 * 64 == 320 and 500 - 320 == 180 and close(180 / 15, 12)
    # F5: (6||3)+4 przy 12 V: Rz=6, I=2, U||=4, I6=2/3, I3=4/3, P=24
    Rp = F(6 * 3, 6 + 3); Rz = Rp + 4; I = F(12) / Rz
    assert Rp == 2 and Rz == 6 and I == 2 and I * Rp == 4
    assert F(4, 6) == F(2, 3) and F(4, 3) == F(4, 3) and 12 * I == 24
    # F6: satelita na wysokosci h=R (r=2R), g0=9.81, R=6370 km: v=sqrt(g0 R/2) ~ 5,59 km/s; T = 2*pi*r/v ~ 4 h
    v = math.sqrt(9.81 * 6.37e6 / 2)
    assert 5580 < v < 5600
    Tsec = 2 * math.pi * 2 * 6.37e6 / v
    assert 14300 < Tsec < 14330  # ~3,98 h
    # F7: 0,5 kg lodu -10 C -> woda 20 C: 10500 + 167000 + 42000 = 219500 J
    q = 0.5 * 2100 * 10 + 0.5 * 334000 + 0.5 * 4200 * 20
    assert close(q, 219500)
    # F8: f=10 cm, x=15 cm -> y=30 cm, p=2
    y = 1 / (1 / 10 - 1 / 15)
    assert close(y, 30) and close(y / 15, 2)
    # F9: lambda=500 nm, W=2,3 eV: Ef = hc/lambda ~ 2,49 eV, Ek ~ 0,19 eV ; lambda_gr ~ 540 nm
    h, cc, e = 6.63e-34, 3.0e8, 1.6e-19
    Ef = h * cc / 500e-9
    assert close(Ef, 3.978e-19, 1e-3) and close(Ef / e, 2.486, 1e-3)
    assert close(Ef / e - 2.3, 0.186, 1e-2)
    assert 538e-9 < h * cc / (2.3 * e) < 542e-9

    # --- CHEMIA (masy molowe: H 1, C 12, O 16, Na 23, Cl 35,5, Ca 40, Cu 63,5, N 14) ---
    # C1: 250 g roztworu 8%: 20 g NaCl + 230 g wody
    assert close(250 * 0.08, 20) and close(250 - 20, 230)
    # C2: 4 g NaOH w 250 cm3: 0,1 mol / 0,25 dm3 = 0,4 mol/dm3
    assert close(4 / 40, 0.1) and close(0.1 / 0.25, 0.4)
    # C3: 8 g CH4: 0,5 mol -> 11,2 dm3 CO2 i 18 g H2O ; O2: 1 mol = 22,4 dm3
    n = 8 / 16
    assert close(n, 0.5) and close(n * 22.4, 11.2) and close(2 * n * 18, 18) and close(2 * n * 22.4, 22.4)
    # C4: HCl 0,01 -> pH 2 ; po 10x rozc. pH 3 ; NaOH 0,001 -> pH 11
    assert close(-math.log10(0.01), 2) and close(-math.log10(0.001), 3) and close(14 + math.log10(0.001), 11)
    # C5: 200 g 10% + 300 g 20% -> 16%
    assert close((200 * 0.10 + 300 * 0.20) / 500 * 100, 16)
    # C6: Cu + 4HNO3 -> Cu(NO3)2 + 2NO2 + 2H2O (bilans atomow i ladunkow e-)
    left = {"Cu": 1, "H": 4, "N": 4, "O": 12}
    right = {"Cu": 1, "H": 2 * 2, "N": 2 + 2, "O": 6 + 2 * 2 + 2}
    assert left == right
    assert 1 * 2 == 2 * 1  # Cu oddaje 2 e-, 2 x N(+V -> +IV) przyjmuje po 1 e-
    # C7: 10 g CaCO3 -> teoret. 5,6 g CaO ; otrzymano 5,04 g -> 90%
    assert close(10 / 100 * 56, 5.6) and close(5.04 / 5.6 * 100, 90)
    # C8: 40,0% C, 6,7% H, 53,3% O ; M=60 -> C2H4O2
    nC, nH, nO = 40.0 / 12, 6.7 / 1, 53.3 / 16
    m = min(nC, nH, nO)
    assert round(nC / m) == 1 and round(nH / m) == 2 and round(nO / m) == 1
    assert 2 * 12 + 4 * 1 + 2 * 16 == 60
    assert close(24 / 60 * 100, 40) and close(4 / 60 * 100, 6.667, 1e-3) and close(32 / 60 * 100, 53.333, 1e-3)
    # C9: H2 + I2 <-> 2HI, 1 mol + 1 mol w 1 dm3, w rownowadze 1,6 mol HI -> K = 64
    x = 1.6 / 2
    assert close(1.6 ** 2 / ((1 - x) * (1 - x)), 64)


# ===========================================================================
# Tresc
# ===========================================================================

def frac(a: str, b: str) -> str:
    return f'<span class="fr"><span class="nu">{a}</span><span class="de">{b}</span></span>'


def sq(x: str) -> str:
    return f'√<span class="ov">{x}</span>'


# (przedmiot, poziom, punkty, tytul, tresc, [kroki rozwiazania], odpowiedz)
MAT = [
    ("P", 2, "Nierówność kwadratowa",
     "Rozwiąż nierówność <i>x</i>² − 5<i>x</i> + 6 ≤ 0.",
     ["Szukamy miejsc zerowych trójmianu: Δ = (−5)² − 4·1·6 = 25 − 24 = 1, √Δ = 1.",
      f"<i>x</i>₁ = {frac('5 − 1', '2')} = 2, &nbsp; <i>x</i>₂ = {frac('5 + 1', '2')} = 3.",
      "Współczynnik przy <i>x</i>² jest dodatni (a = 1 &gt; 0), więc parabola ma ramiona skierowane w górę — trójmian jest niedodatni między pierwiastkami (włącznie z nimi)."],
     "<i>x</i> ∈ ⟨2; 3⟩"),
    ("P", 3, "Ciąg arytmetyczny",
     "W ciągu arytmetycznym (<i>a<sub>n</sub></i>) mamy <i>a</i>₃ = 7 oraz <i>a</i>₇ = 19. Oblicz pierwszy wyraz, różnicę ciągu oraz sumę dziesięciu początkowych wyrazów.",
     ["Ze wzoru <i>a<sub>n</sub></i> = <i>a</i>₁ + (<i>n</i> − 1)<i>r</i>: &nbsp; <i>a</i>₇ − <i>a</i>₃ = 4<i>r</i>, więc 4<i>r</i> = 19 − 7 = 12, <i>r</i> = 3.",
      "<i>a</i>₁ = <i>a</i>₃ − 2<i>r</i> = 7 − 6 = 1.",
      f"<i>S</i>₁₀ = {frac('2<i>a</i>₁ + 9<i>r</i>', '2')} · 10 = {frac('2 + 27', '2')} · 10 = 29 · 5 = 145."],
     "<i>a</i>₁ = 1, <i>r</i> = 3, <i>S</i>₁₀ = 145"),
    ("P", 2, "Ciąg geometryczny",
     "Ciąg geometryczny (<i>a<sub>n</sub></i>) ma pierwszy wyraz <i>a</i>₁ = 3 i iloraz <i>q</i> = 2. Oblicz szósty wyraz oraz sumę sześciu początkowych wyrazów tego ciągu.",
     ["<i>a</i>₆ = <i>a</i>₁ · <i>q</i>⁵ = 3 · 32 = 96.",
      f"<i>S</i>₆ = <i>a</i>₁ · {frac('1 − <i>q</i>⁶', '1 − <i>q</i>')} = 3 · {frac('1 − 64', '1 − 2')} = 3 · 63 = 189.",
      "Sprawdzenie: 3 + 6 + 12 + 24 + 48 + 96 = 189."],
     "<i>a</i>₆ = 96, <i>S</i>₆ = 189"),
    ("P", 2, "Logarytmy",
     "Oblicz wartość wyrażenia log₂ 32 − log₃ 9 + log 1000.",
     ["log₂ 32 = 5, bo 2⁵ = 32.",
      "log₃ 9 = 2, bo 3² = 9.",
      "log 1000 = log₁₀ 1000 = 3, bo 10³ = 1000.",
      "5 − 2 + 3 = 6."],
     "6"),
    ("P", 3, "Geometria analityczna",
     "Punkty <i>A</i> = (−1, 2) i <i>B</i> = (3, 10) leżą na prostej <i>k</i>. Wyznacz równanie prostej <i>k</i> w postaci kierunkowej oraz równanie prostej prostopadłej do <i>k</i> przechodzącej przez punkt <i>C</i> = (2, −1).",
     [f"Współczynnik kierunkowy: <i>a</i> = {frac('10 − 2', '3 − (−1)')} = {frac('8', '4')} = 2.",
      "Podstawiamy punkt <i>A</i>: 2 = 2 · (−1) + <i>b</i>, więc <i>b</i> = 4. Prosta <i>k</i>: <i>y</i> = 2<i>x</i> + 4 (sprawdzenie dla <i>B</i>: 2·3 + 4 = 10 ✓).",
      f"Prosta prostopadła ma współczynnik <i>a</i>′ = −{frac('1', '2')} (bo <i>a</i> · <i>a</i>′ = −1).",
      f"Przez <i>C</i>: −1 = −{frac('1', '2')} · 2 + <i>b</i>′ ⇒ <i>b</i>′ = 0."],
     f"<i>k</i>: <i>y</i> = 2<i>x</i> + 4; prostopadła: <i>y</i> = −{frac('1', '2')}<i>x</i>"),
    ("P", 3, "Trygonometria",
     f"Kąt α jest ostry i sin α = {frac('3', '5')}. Oblicz cos α, tg α oraz sin 2α.",
     [f"Z jedynki trygonometrycznej: cos²α = 1 − sin²α = 1 − {frac('9', '25')} = {frac('16', '25')}.",
      f"α jest ostry, więc cos α &gt; 0: cos α = {frac('4', '5')}.",
      f"tg α = {frac('sin α', 'cos α')} = {frac('3', '4')}.",
      f"sin 2α = 2 sin α cos α = 2 · {frac('3', '5')} · {frac('4', '5')} = {frac('24', '25')}."],
     f"cos α = {frac('4', '5')}, tg α = {frac('3', '4')}, sin 2α = {frac('24', '25')}"),
    ("P", 3, "Planimetria",
     "Przyprostokątne trójkąta prostokątnego mają długości 6 i 8. Oblicz pole trójkąta oraz promienie okręgu opisanego na tym trójkącie i okręgu wpisanego w ten trójkąt.",
     [f"Przeciwprostokątna: <i>c</i> = {sq('6² + 8²')} = {sq('100')} = 10.",
      f"Pole: <i>P</i> = {frac('6 · 8', '2')} = 24.",
      f"Środek okręgu opisanego na trójkącie prostokątnym leży w środku przeciwprostokątnej: <i>R</i> = {frac('<i>c</i>', '2')} = 5.",
      f"Promień okręgu wpisanego: <i>r</i> = {frac('2<i>P</i>', '<i>a</i> + <i>b</i> + <i>c</i>')} = {frac('48', '24')} = 2 (to samo daje wzór <i>r</i> = {frac('<i>a</i> + <i>b</i> − <i>c</i>', '2')} = {frac('4', '2')})."],
     "<i>P</i> = 24, <i>R</i> = 5, <i>r</i> = 2"),
    ("P", 4, "Stereometria",
     "Krawędź podstawy graniastosłupa prawidłowego czworokątnego ma długość 4, a przekątna graniastosłupa ma długość 9. Oblicz objętość i pole powierzchni całkowitej tego graniastosłupa.",
     [f"Przekątna kwadratu w podstawie: <i>d</i> = 4{sq('2')}, więc <i>d</i>² = 32.",
      f"Przekątna graniastosłupa, przekątna podstawy i wysokość tworzą trójkąt prostokątny: <i>H</i>² = 9² − <i>d</i>² = 81 − 32 = 49, <i>H</i> = 7.",
      "<i>V</i> = <i>a</i>² · <i>H</i> = 16 · 7 = 112.",
      "<i>P<sub>c</sub></i> = 2<i>a</i>² + 4<i>aH</i> = 2 · 16 + 4 · 4 · 7 = 32 + 112 = 144."],
     "<i>V</i> = 112, <i>P<sub>c</sub></i> = 144"),
    ("P", 2, "Prawdopodobieństwo",
     "Rzucamy dwa razy symetryczną sześcienną kostką do gry. Oblicz prawdopodobieństwo, że suma wyrzuconych oczek będzie liczbą pierwszą.",
     ["Ω — pary uporządkowane (<i>a</i>, <i>b</i>), |Ω| = 6 · 6 = 36; zdarzenia elementarne są jednakowo prawdopodobne.",
      "Możliwe sumy będące liczbami pierwszymi: 2, 3, 5, 7, 11.",
      "Liczba par: suma 2 → 1, suma 3 → 2, suma 5 → 4, suma 7 → 6, suma 11 → 2. Razem |<i>A</i>| = 15.",
      f"<i>P</i>(<i>A</i>) = {frac('15', '36')} = {frac('5', '12')}."],
     f"{frac('5', '12')}"),
    ("P", 2, "Procent składany",
     "Pan Adam wpłacił 5000 zł na lokatę dwuletnią oprocentowaną 4% w skali roku, z roczną kapitalizacją odsetek. Oblicz kwotę na lokacie po dwóch latach (pomiń podatek). Ile wyniosłaby ta kwota, gdyby od odsetek pobrano 19% podatku na koniec lokaty?",
     ["Po roku kapitał rośnie 1,04 razy, po dwóch latach: <i>K</i> = 5000 · 1,04² = 5000 · 1,0816 = 5408 zł.",
      "Odsetki: 5408 − 5000 = 408 zł. Podatek: 0,19 · 408 = 77,52 zł.",
      "Po podatku: 5000 + 408 − 77,52 = 5330,48 zł."],
     "5408 zł; po podatku 5330,48 zł"),
    ("R", 4, "Pochodna — monotoniczność i ekstrema",
     "Wyznacz przedziały monotoniczności oraz ekstrema lokalne funkcji <i>f</i>(<i>x</i>) = <i>x</i>³ − 3<i>x</i>² − 9<i>x</i> + 1.",
     ["<i>f</i>′(<i>x</i>) = 3<i>x</i>² − 6<i>x</i> − 9 = 3(<i>x</i>² − 2<i>x</i> − 3) = 3(<i>x</i> + 1)(<i>x</i> − 3).",
      "<i>f</i>′(<i>x</i>) &gt; 0 dla <i>x</i> ∈ (−∞; −1) ∪ (3; +∞), &nbsp; <i>f</i>′(<i>x</i>) &lt; 0 dla <i>x</i> ∈ (−1; 3).",
      "Funkcja jest rosnąca w (−∞; −1⟩ i w ⟨3; +∞), malejąca w ⟨−1; 3⟩.",
      "Maksimum lokalne w <i>x</i> = −1: <i>f</i>(−1) = −1 − 3 + 9 + 1 = 6. Minimum lokalne w <i>x</i> = 3: <i>f</i>(3) = 27 − 27 − 27 + 1 = −26."],
     "rosnąca w (−∞; −1⟩ i ⟨3; +∞), malejąca w ⟨−1; 3⟩; <i>f</i><sub>max</sub> = <i>f</i>(−1) = 6, <i>f</i><sub>min</sub> = <i>f</i>(3) = −26"),
    ("R", 4, "Optymalizacja",
     "Działkę w kształcie prostokąta, przylegającą jednym bokiem do rzeki, trzeba ogrodzić z trzech pozostałych stron siatką o długości 120 m. Jakie wymiary powinna mieć działka, aby jej pole było największe? Oblicz to pole.",
     ["Niech <i>y</i> — boki prostopadłe do rzeki, <i>x</i> — bok równoległy. Wtedy 2<i>y</i> + <i>x</i> = 120, czyli <i>x</i> = 120 − 2<i>y</i>, gdzie <i>y</i> ∈ (0; 60).",
      "<i>P</i>(<i>y</i>) = <i>y</i>(120 − 2<i>y</i>) = −2<i>y</i>² + 120<i>y</i> — parabola z ramionami w dół.",
      f"Wierzchołek: <i>y<sub>w</sub></i> = {frac('−120', '2 · (−2)')} = 30 ∈ (0; 60) — tam pole jest największe.",
      "<i>x</i> = 120 − 60 = 60, <i>P</i> = 30 · 60 = 1800 m²."],
     "30 m × 60 m (dłuższy bok wzdłuż rzeki), <i>P</i><sub>max</sub> = 1800 m²"),
]

FIZ = [
    ("P", 2, "Ruch jednostajnie przyspieszony",
     "Samochód rusza z miejsca i porusza się ruchem jednostajnie przyspieszonym z przyspieszeniem 2 m/s². Oblicz jego prędkość po 5 s, drogę przebytą w tym czasie oraz drogę przebytą w samej piątej sekundzie ruchu.",
     ["<i>v</i> = <i>at</i> = 2 · 5 = 10 m/s.",
      f"<i>s</i>(5) = {frac('<i>at</i>²', '2')} = {frac('2 · 25', '2')} = 25 m.",
      "W piątej sekundzie: <i>s</i>(5) − <i>s</i>(4) = 25 − 16 = 9 m."],
     "10 m/s; 25 m; 9 m"),
    ("P", 3, "Rzut poziomy",
     "Kamień rzucono poziomo z wysokości 20 m z prędkością 15 m/s. Pomiń opór powietrza, przyjmij <i>g</i> = 10 m/s². Oblicz czas lotu, zasięg rzutu i wartość prędkości kamienia tuż przed upadkiem.",
     [f"Ruch pionowy to spadek swobodny: <i>h</i> = {frac('<i>gt</i>²', '2')} ⇒ <i>t</i> = {sq('2<i>h</i>/<i>g</i>')} = {sq('4')} = 2 s.",
      "Zasięg: <i>z</i> = <i>v</i>₀<i>t</i> = 15 · 2 = 30 m.",
      f"Składowa pionowa prędkości: <i>v<sub>y</sub></i> = <i>gt</i> = 20 m/s; <i>v</i> = {sq('15² + 20²')} = {sq('625')} = 25 m/s."],
     "2 s; 30 m; 25 m/s"),
    ("P", 3, "Dynamika z tarciem",
     "Klocek o masie 2 kg ciągnięty jest po poziomym stole siłą 10 N skierowaną poziomo. Współczynnik tarcia kinetycznego wynosi 0,2, <i>g</i> = 10 m/s². Oblicz przyspieszenie klocka i drogę, jaką przebędzie w ciągu 4 s, jeśli startował z miejsca.",
     ["Siła tarcia: <i>T</i> = μ<i>mg</i> = 0,2 · 2 · 10 = 4 N.",
      f"II zasada dynamiki: <i>a</i> = {frac('<i>F</i> − <i>T</i>', '<i>m</i>')} = {frac('10 − 4', '2')} = 3 m/s².",
      f"<i>s</i> = {frac('<i>at</i>²', '2')} = {frac('3 · 16', '2')} = 24 m."],
     "3 m/s²; 24 m"),
    ("P", 3, "Zasada zachowania energii",
     "Sanki z dzieckiem (łączna masa 10 kg) zjeżdżają z górki o wysokości 5 m, startując z zerową prędkością. U podnóża mają prędkość 8 m/s. Przyjmij <i>g</i> = 10 m/s². Oblicz energię rozproszoną na skutek oporów ruchu. Oblicz średnią siłę oporu, jeśli długość zbocza wynosi 15 m.",
     ["Energia potencjalna na szczycie: <i>E<sub>p</sub></i> = <i>mgh</i> = 10 · 10 · 5 = 500 J.",
      f"Energia kinetyczna na dole: <i>E<sub>k</sub></i> = {frac('<i>mv</i>²', '2')} = {frac('10 · 64', '2')} = 320 J.",
      "Energia rozproszona (praca sił oporu): <i>Q</i> = 500 − 320 = 180 J.",
      f"<i>W</i> = <i>F</i> · <i>s</i> ⇒ <i>F</i> = {frac('180 J', '15 m')} = 12 N."],
     "180 J; 12 N"),
    ("P", 3, "Obwód prądu stałego",
     "Oporniki 6 Ω i 3 Ω połączono równolegle, a następnie szeregowo z opornikiem 4 Ω. Układ podłączono do źródła o napięciu 12 V (pomiń opór wewnętrzny). Oblicz natężenie prądu płynącego ze źródła, natężenia prądów w opornikach 6 Ω i 3 Ω oraz moc wydzielaną w całym obwodzie.",
     [f"Opór połączenia równoległego: <i>R</i><sub>∥</sub> = {frac('6 · 3', '6 + 3')} = 2 Ω. Opór zastępczy: <i>R<sub>z</sub></i> = 2 + 4 = 6 Ω.",
      f"<i>I</i> = {frac('<i>U</i>', '<i>R<sub>z</sub></i>')} = {frac('12', '6')} = 2 A.",
      f"Napięcie na części równoległej: <i>U</i><sub>∥</sub> = <i>I</i> · <i>R</i><sub>∥</sub> = 4 V; <i>I</i>₆ = {frac('4', '6')} = {frac('2', '3')} A, <i>I</i>₃ = {frac('4', '3')} A (suma 2 A ✓).",
      "<i>P</i> = <i>UI</i> = 12 · 2 = 24 W."],
     f"2 A; {frac('2', '3')} A i {frac('4', '3')} A; 24 W"),
    ("R", 3, "Satelita na orbicie kołowej",
     "Satelita krąży po orbicie kołowej na wysokości równej promieniowi Ziemi (<i>R</i> = 6370 km). Przyspieszenie grawitacyjne przy powierzchni Ziemi <i>g</i>₀ = 9,81 m/s². Oblicz wartość prędkości satelity i okres jego obiegu.",
     [f"Siła grawitacji jest siłą dośrodkową: {frac('<i>GMm</i>', '<i>r</i>²')} = {frac('<i>mv</i>²', '<i>r</i>')} ⇒ <i>v</i> = {sq('<i>GM</i>/<i>r</i>')}.",
      f"Przy powierzchni <i>GM</i> = <i>g</i>₀<i>R</i>², a <i>r</i> = 2<i>R</i>, więc <i>v</i> = {sq('<i>g</i>₀<i>R</i>/2')} = {sq('9,81 · 6,37·10⁶ / 2')} ≈ 5,59·10³ m/s.",
      f"<i>T</i> = {frac('2π<i>r</i>', '<i>v</i>')} = {frac('2π · 1,274·10⁷ m', '5,59·10³ m/s')} ≈ 1,43·10⁴ s ≈ 3,98 h."],
     "<i>v</i> ≈ 5,6 km/s; <i>T</i> ≈ 4 h"),
    ("P", 3, "Bilans cieplny",
     "Ile ciepła trzeba dostarczyć, aby 0,5 kg lodu o temperaturze −10 °C zamienić w wodę o temperaturze 20 °C? Ciepło właściwe lodu 2100 J/(kg·K), wody 4200 J/(kg·K), ciepło topnienia lodu 334 kJ/kg.",
     ["Ogrzanie lodu do 0 °C: <i>Q</i>₁ = <i>mc</i><sub>l</sub>Δ<i>T</i> = 0,5 · 2100 · 10 = 10 500 J.",
      "Topnienie: <i>Q</i>₂ = <i>mL</i> = 0,5 · 334 000 = 167 000 J.",
      "Ogrzanie wody do 20 °C: <i>Q</i>₃ = 0,5 · 4200 · 20 = 42 000 J.",
      "<i>Q</i> = 10 500 + 167 000 + 42 000 = 219 500 J."],
     "≈ 219,5 kJ"),
    ("P", 3, "Soczewka skupiająca",
     "Przedmiot ustawiono w odległości 15 cm od soczewki skupiającej o ogniskowej 10 cm. Oblicz odległość obrazu od soczewki i powiększenie. Podaj cechy obrazu.",
     [f"Równanie soczewki: {frac('1', '<i>f</i>')} = {frac('1', '<i>x</i>')} + {frac('1', '<i>y</i>')} ⇒ {frac('1', '<i>y</i>')} = {frac('1', '10')} − {frac('1', '15')} = {frac('3 − 2', '30')} = {frac('1', '30')}, <i>y</i> = 30 cm.",
      f"Powiększenie: <i>p</i> = {frac('<i>y</i>', '<i>x</i>')} = {frac('30', '15')} = 2.",
      "Przedmiot leży między <i>f</i> a 2<i>f</i>, więc obraz jest rzeczywisty, odwrócony i powiększony."],
     "30 cm; <i>p</i> = 2; obraz rzeczywisty, odwrócony, powiększony"),
    ("R", 3, "Zjawisko fotoelektryczne",
     "Na płytkę metalu o pracy wyjścia 2,3 eV pada światło o długości fali 500 nm. Oblicz energię fotonu (w J i eV), maksymalną energię kinetyczną fotoelektronów oraz długość fali granicznej. Przyjmij <i>h</i> = 6,63·10⁻³⁴ J·s, <i>c</i> = 3·10⁸ m/s, 1 eV = 1,6·10⁻¹⁹ J.",
     [f"<i>E<sub>f</sub></i> = {frac('<i>hc</i>', 'λ')} = {frac('6,63·10⁻³⁴ · 3·10⁸', '5·10⁻⁷')} ≈ 3,98·10⁻¹⁹ J ≈ 2,49 eV.",
      "Równanie Einsteina–Millikana: <i>E<sub>k</sub></i> = <i>E<sub>f</sub></i> − <i>W</i> ≈ 2,49 − 2,3 = 0,19 eV (≈ 3·10⁻²⁰ J).",
      f"Długość fali granicznej: λ<sub>gr</sub> = {frac('<i>hc</i>', '<i>W</i>')} = {frac('1,989·10⁻²⁵', '3,68·10⁻¹⁹')} ≈ 5,4·10⁻⁷ m = 540 nm."],
     "≈ 3,98·10⁻¹⁹ J ≈ 2,49 eV; <i>E<sub>k</sub></i> ≈ 0,19 eV; λ<sub>gr</sub> ≈ 540 nm"),
]

CHE = [
    ("P", 2, "Stężenie procentowe",
     "Oblicz, ile gramów chlorku sodu i ile gramów wody należy użyć, aby otrzymać 250 g roztworu o stężeniu 8%.",
     [f"<i>m<sub>s</sub></i> = {frac('<i>C<sub>p</sub></i> · <i>m<sub>r</sub></i>', '100%')} = {frac('8% · 250 g', '100%')} = 20 g NaCl.",
      "<i>m</i><sub>wody</sub> = <i>m<sub>r</sub></i> − <i>m<sub>s</sub></i> = 250 − 20 = 230 g."],
     "20 g NaCl i 230 g wody"),
    ("P", 2, "Stężenie molowe",
     "W wodzie rozpuszczono 4 g wodorotlenku sodu i otrzymano 250 cm³ roztworu. Oblicz stężenie molowe roztworu. <i>M</i>(NaOH) = 40 g/mol.",
     [f"<i>n</i> = {frac('<i>m</i>', '<i>M</i>')} = {frac('4 g', '40 g/mol')} = 0,1 mol.",
      "<i>V</i> = 250 cm³ = 0,25 dm³.",
      f"<i>C<sub>m</sub></i> = {frac('<i>n</i>', '<i>V</i>')} = {frac('0,1', '0,25')} = 0,4 mol/dm³."],
     "0,4 mol/dm³"),
    ("P", 3, "Stechiometria spalania",
     "Spalono całkowicie 8 g metanu. Oblicz objętość powstałego tlenku węgla(IV) w warunkach normalnych, masę powstałej wody oraz objętość zużytego tlenu (warunki normalne, <i>V<sub>m</sub></i> = 22,4 dm³/mol).",
     ["Równanie: CH₄ + 2O₂ → CO₂ + 2H₂O.",
      f"<i>n</i>(CH₄) = {frac('8 g', '16 g/mol')} = 0,5 mol.",
      "<i>n</i>(CO₂) = 0,5 mol ⇒ <i>V</i> = 0,5 · 22,4 = 11,2 dm³.",
      "<i>n</i>(H₂O) = 1 mol ⇒ <i>m</i> = 1 · 18 = 18 g.",
      "<i>n</i>(O₂) = 1 mol ⇒ <i>V</i> = 22,4 dm³."],
     "11,2 dm³ CO₂; 18 g H₂O; 22,4 dm³ O₂"),
    ("P", 3, "pH roztworów",
     "Oblicz pH: a) roztworu HCl o stężeniu 0,01 mol/dm³; b) tego roztworu po dziesięciokrotnym rozcieńczeniu wodą; c) roztworu NaOH o stężeniu 0,001 mol/dm³ (temperatura 25 °C).",
     ["a) HCl jest mocnym kwasem, dysocjuje całkowicie: [H⁺] = 0,01 = 10⁻² mol/dm³, pH = 2.",
      "b) Po rozcieńczeniu [H⁺] = 10⁻³ mol/dm³, pH = 3.",
      "c) [OH⁻] = 10⁻³ mol/dm³, pOH = 3, pH = 14 − 3 = 11."],
     "a) 2; b) 3; c) 11"),
    ("P", 2, "Mieszanie roztworów",
     "Zmieszano 200 g roztworu soli o stężeniu 10% z 300 g roztworu tej samej soli o stężeniu 20%. Oblicz stężenie procentowe otrzymanego roztworu.",
     ["Masa soli: 0,10 · 200 + 0,20 · 300 = 20 + 60 = 80 g.",
      "Masa roztworu: 200 + 300 = 500 g.",
      f"<i>C<sub>p</sub></i> = {frac('80', '500')} · 100% = 16%."],
     "16%"),
    ("R", 3, "Bilans redoks",
     "Dobierz współczynniki stechiometryczne metodą bilansu elektronowego w równaniu reakcji miedzi ze stężonym kwasem azotowym(V): Cu + HNO₃ → Cu(NO₃)₂ + NO₂ + H₂O. Wskaż utleniacz i reduktor.",
     ["Stopnie utlenienia: Cu⁰ → Cu<sup>+II</sup> (utlenianie), N<sup>+V</sup> → N<sup>+IV</sup> w NO₂ (redukcja).",
      "Bilans: Cu⁰ → Cu<sup>+II</sup> + 2e⁻ &nbsp;|·1; &nbsp; N<sup>+V</sup> + 1e⁻ → N<sup>+IV</sup> &nbsp;|·2.",
      "Stąd 1 Cu i 2 NO₂; dodatkowe 2 cząsteczki HNO₃ dostarczają jony azotanowe do Cu(NO₃)₂ — razem 4 HNO₃; wodór: 4 H → 2 H₂O.",
      "Sprawdzenie tlenu: lewa 4 · 3 = 12, prawa 6 + 2 · 2 + 2 = 12 ✓."],
     "Cu + 4HNO₃ → Cu(NO₃)₂ + 2NO₂ + 2H₂O; utleniacz: HNO₃ (N<sup>+V</sup>), reduktor: Cu"),
    ("P", 3, "Wydajność reakcji",
     "Podczas prażenia 10 g węglanu wapnia otrzymano 5,04 g tlenku wapnia. Oblicz wydajność reakcji. <i>M</i>(CaCO₃) = 100 g/mol, <i>M</i>(CaO) = 56 g/mol.",
     ["CaCO₃ → CaO + CO₂ (stosunek molowy 1 : 1).",
      "<i>n</i>(CaCO₃) = 10/100 = 0,1 mol ⇒ teoretycznie 0,1 mol CaO = 5,6 g.",
      f"Wydajność: <i>W</i> = {frac('5,04', '5,6')} · 100% = 90%."],
     "90%"),
    ("R", 3, "Wzór rzeczywisty związku",
     "Związek organiczny zawiera (w procentach masowych) 40,0% węgla, 6,7% wodoru i 53,3% tlenu. Jego masa molowa wynosi 60 g/mol. Wyznacz wzór empiryczny i rzeczywisty tego związku oraz zaproponuj jego nazwę (związek ma właściwości kwasowe).",
     ["W 100 g: <i>n</i>(C) = 40,0/12 = 3,33 mol; <i>n</i>(H) = 6,7/1 = 6,7 mol; <i>n</i>(O) = 53,3/16 = 3,33 mol.",
      "Stosunek C : H : O = 3,33 : 6,7 : 3,33 ≈ 1 : 2 : 1 ⇒ wzór empiryczny CH₂O (<i>M</i> = 30 g/mol).",
      "60/30 = 2 ⇒ wzór rzeczywisty C₂H₄O₂.",
      "Związek o właściwościach kwasowych: CH₃COOH — kwas etanowy (octowy)."],
     "CH₂O; C₂H₄O₂ — kwas etanowy (CH₃COOH)"),
    ("R", 3, "Stała równowagi",
     "Do naczynia o objętości 1 dm³ wprowadzono 1 mol H₂ i 1 mol I₂. Po ustaleniu się równowagi H₂ + I₂ ⇄ 2HI w naczyniu znajdowało się 1,6 mola HI. Oblicz stałą równowagi <i>K<sub>c</sub></i> w tej temperaturze.",
     ["Powstało 1,6 mol HI, więc przereagowało po 0,8 mol H₂ i I₂.",
      "W równowadze: [H₂] = [I₂] = 1 − 0,8 = 0,2 mol/dm³, [HI] = 1,6 mol/dm³.",
      f"<i>K<sub>c</sub></i> = {frac('[HI]²', '[H₂][I₂]')} = {frac('1,6²', '0,2 · 0,2')} = {frac('2,56', '0,04')} = 64."],
     "<i>K<sub>c</sub></i> = 64"),
]

assert len(MAT) == 12 and len(FIZ) == 9 and len(CHE) == 9


# ===========================================================================
# HTML
# ===========================================================================

CSS = f"""
@page {{ size: A4; margin: 16mm 15mm 18mm 15mm; }}
@page :first {{ margin: 0; }}
@page full {{ margin: 0; }}
* {{ box-sizing: border-box; }}
html, body {{ margin: 0; padding: 0; }}
body {{ font-family: 'Inter', 'Noto Sans', 'DejaVu Sans', 'Liberation Sans', Arial, sans-serif; color: #1b1b1b; font-size: 10.6pt; line-height: 1.5; }}
.mono {{ font-family: 'JetBrains Mono', 'DejaVu Sans Mono', 'Noto Sans Mono', monospace; }}
.cover {{ background: {C['ink']}; color: {C['paper']}; height: 297mm; padding: 26mm 22mm; position: relative; page-break-after: always; }}
.brand {{ font-weight: 800; font-size: 26pt; letter-spacing: -0.5px; }}
.brand em {{ color: {C['signal']}; font-style: italic; }}
.cover h1 {{ font-size: 44pt; line-height: 1.0; margin: 38mm 0 6mm 0; letter-spacing: -1px; }}
.cover h1 span {{ color: {C['signal']}; font-style: italic; }}
.cover .lead {{ color: {C['paperSub']}; font-size: 13pt; max-width: 140mm; }}
.cover .tags {{ position: absolute; bottom: 26mm; left: 22mm; right: 22mm; display: flex; gap: 6mm; }}
.cover .tag {{ border: 1px solid {C['cardLine']}; padding: 4mm 5mm; flex: 1; }}
.cover .tag b {{ display:block; color: {C['signal']}; font-size: 20pt; }}
.eyebrow {{ font-family: 'DejaVu Sans Mono', monospace; font-size: 8pt; letter-spacing: 0.18em; text-transform: uppercase; color: {C['paperDim']}; }}
.howto {{ page-break-after: always; }}
h2.sec {{ background: {C['ink']}; color: {C['paper']}; padding: 5mm 6mm; margin: 0 0 6mm 0; font-size: 18pt; page-break-before: always; }}
h2.sec .code {{ color: {C['signal']}; font-family: 'DejaVu Sans Mono', monospace; font-size: 10pt; letter-spacing: 0.15em; display: block; margin-bottom: 1mm; }}
.task {{ border-left: 3px solid {C['signal']}; padding: 1mm 0 1mm 5mm; margin: 0 0 6mm 0; break-inside: avoid; }}
.task h3 {{ font-size: 11.5pt; margin: 0 0 1.5mm 0; }}
.task h3 .no {{ display:inline-block; background: {C['ink']}; color: {C['signal']}; font-family: 'DejaVu Sans Mono', monospace; font-size: 9pt; padding: 0.5mm 2mm; margin-right: 2mm; }}
.task h3 .meta {{ font-weight: 400; color: #777; font-size: 9pt; margin-left: 2mm; }}
.stmt {{ margin: 0 0 2mm 0; }}
.space {{ height: 26mm; border: 1px dashed #cfcfcf; margin: 2mm 0 0 0; }}
.sol {{ background: #f6f4ee; padding: 3mm 4mm; margin: 0 0 5mm 0; break-inside: avoid; border-left: 3px solid {C['ink']}; }}
.sol h4 {{ margin: 0 0 1.5mm 0; font-size: 10.5pt; }}
.sol ol {{ margin: 0 0 2mm 0; padding-left: 5mm; }}
.sol li {{ margin: 0 0 1mm 0; }}
.ans {{ background: {C['ink']}; color: {C['paper']}; padding: 2mm 3mm; display: block; }}
.ans b {{ color: {C['signal']}; }}
.fr {{ display: inline-flex; flex-direction: column; vertical-align: middle; text-align: center; margin: 0 0.15em; font-size: 92%; line-height: 1.15; }}
.fr .nu {{ border-bottom: 1px solid currentColor; padding: 0 0.15em; }}
.fr .de {{ padding: 0 0.15em; }}
.ans .fr .nu {{ border-color: {C['paper']}; }}
.ov {{ border-top: 1px solid currentColor; padding: 0 0.1em; }}
.solpart h2.sec {{ page-break-before: always; }}
.about {{ page: full; background: {C['ink']}; color: {C['paper']}; padding: 26mm 22mm; page-break-before: always; height: 297mm; }}
.about h2 {{ font-size: 28pt; margin: 10mm 0 6mm 0; line-height: 1.05; }}
.about h2 span {{ color: {C['signal']}; font-style: italic; }}
.about p, .about li {{ color: {C['paperSub']}; font-size: 11.5pt; }}
.about li b {{ color: {C['paper']}; }}
.about .note {{ border-left: 3px solid {C['signal']}; padding: 3mm 5mm; margin-top: 8mm; color: {C['paper']}; }}
.about .cta {{ display: inline-block; margin-top: 10mm; background: {C['signal']}; color: {C['ink']}; padding: 4mm 7mm; font-weight: 800; text-decoration: none; font-size: 13pt; }}
"""


def level(lv: str) -> str:
    return "poziom podstawowy" if lv == "P" else "poziom rozszerzony"


def build_html() -> str:
    e = html.escape
    sections = [("MAT", "Matematyka", MAT), ("FIZ", "Fizyka", FIZ), ("CHE", "Chemia", CHE)]
    parts: list[str] = []
    parts.append(f"""
<div class="cover">
  <div class="brand">Kalk<em>Mate</em></div>
  <h1>30 zadań<br><span>maturalnych</span></h1>
  <p class="lead">Zadania w stylu arkuszy CKE z pełnymi rozwiązaniami krok po kroku i odpowiedziami.
  Rozwiąż samodzielnie, a dopiero potem zajrzyj do rozwiązań na końcu działu.</p>
  <div class="tags">
    <div class="tag"><b>12</b><span class="eyebrow">matematyka</span></div>
    <div class="tag"><b>9</b><span class="eyebrow">fizyka</span></div>
    <div class="tag"><b>9</b><span class="eyebrow">chemia</span></div>
  </div>
</div>
<div class="howto">
  <p class="eyebrow">Jak korzystać</p>
  <h2 style="font-size:20pt;margin:2mm 0 4mm 0;">Najpierw sam, potem rozwiązanie</h2>
  <ol>
    <li>Rozwiązuj zadania z kartą „Wybrane wzory matematyczne” lub „Wybrane wzory i stałe fizykochemiczne” oraz prostym kalkulatorem — tak jak na maturze.</li>
    <li>Zapisuj pełny tok rozumowania: egzaminator ocenia metodę, nie tylko wynik.</li>
    <li>Porównaj swoje rozwiązanie z rozwiązaniem wzorcowym. Każdy błąd opisz: „nie umiem”, „pomyłka rachunkowa”, „zabrakło czasu”.</li>
    <li>Zadania z kategorii „nie umiem” powtórz po tygodniu.</li>
  </ol>
  <p>Oznaczenia: <b>P</b> — poziom podstawowy, <b>R</b> — poziom rozszerzony. Liczba punktów jest orientacyjna.
  Zadania są autorskie, przygotowane w stylu arkuszy CKE — to nie są oficjalne zadania egzaminacyjne.
  W fizyce, o ile nie podano inaczej, przyjmij <i>g</i> = 10 m/s².</p>
  <p>Masy molowe do zadań z chemii: H — 1, C — 12, N — 14, O — 16, Na — 23, Cl — 35,5, Ca — 40, Cu — 63,5 (g/mol).</p>
</div>
""")
    n = 0
    for code, name, tasks in sections:
        first = n + 1
        parts.append(f'<h2 class="sec"><span class="code">{code} · zadania {first}–{first + len(tasks) - 1}</span>{e(name)}</h2>')
        for i, (lv, pts, title, stmt, _steps, _ans) in enumerate(tasks):
            no = first + i
            parts.append(f"""<div class="task"><h3><span class="no">{no:02d}</span>{e(title)}<span class="meta">{lv} · {level(lv)} · {pts} pkt</span></h3>
<p class="stmt">{stmt}</p><div class="space"></div></div>""")
        parts.append(f'<h2 class="sec"><span class="code">{code} · rozwiązania</span>{e(name)} — rozwiązania</h2>')
        for i, (lv, pts, title, _stmt, steps, ans) in enumerate(tasks):
            no = first + i
            items = "".join(f"<li>{s}</li>" for s in steps)
            parts.append(f"""<div class="sol"><h4>Zadanie {no} · {e(title)}</h4><ol>{items}</ol>
<span class="ans"><b>Odpowiedź:</b> {ans}</span></div>""")
        n += len(tasks)

    parts.append(f"""
<div class="about">
  <div class="brand">Kalk<em>Mate</em></div>
  <h2>Utknąłeś w zadaniu?<br><span>Zrób mu zdjęcie.</span></h2>
  <p>KalkMate to polski kalkulator z kamerą i AI do nauki. Robisz zdjęcie zadania z podręcznika, zbioru albo arkusza,
  a na ekranie pojawia się rozwiązanie krok po kroku — tak jak w tym PDF-ie.</p>
  <ul>
    <li><b>Matematyka, fizyka, chemia, biologia</b> — poziom podstawowy i rozszerzony, pod standardy oceniania CKE.</li>
    <li><b>Bez rozpraszaczy</b> — żadnych aplikacji, gier ani powiadomień. Na co dzień zwykły kalkulator, tryb AI otwierasz własnym kodem.</li>
    <li><b>Notatki i sprawdziany</b> — wgrywasz z panelu na kalkmate.pl i czytasz na urządzeniu.</li>
  </ul>
  <p class="note">Uczciwie: na maturze wolno mieć wyłącznie prosty kalkulator. KalkMate (kamera + łączność z AI) nie jest dozwolony
  na egzaminach — to narzędzie do nauki w domu, żeby w maju umieć rozwiązać zadanie samodzielnie.</p>
  <a class="cta" href="https://kalkmate.pl/?utm_source=pdf&amp;utm_medium=lead-magnet&amp;utm_campaign=30-zadan">kalkmate.pl →</a>
  <p style="margin-top:14mm;font-size:9pt;color:{C['paperDim']};">© KAJPA Kacper Popko · KalkMate · kontakt@kalkmate.pl · Materiał do użytku własnego i edukacyjnego.</p>
</div>
""")
    footer_note = "KalkMate · 30 zadań maturalnych · kalkmate.pl"
    return f"""<!DOCTYPE html><html lang="pl"><head><meta charset="utf-8"><title>30 zadań maturalnych — KalkMate</title>
<meta name="author" content="KalkMate"><style>{CSS}</style></head><body data-footer="{e(footer_note)}">{''.join(parts)}</body></html>"""


NODE_RENDER = r"""
const { chromium } = require('playwright');
(async () => {
  const [src, out] = process.argv.slice(2);
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto('file://' + src, { waitUntil: 'load' });
  await page.pdf({
    path: out, format: 'A4', printBackground: true, preferCSSPageSize: true,
    displayHeaderFooter: true,
    headerTemplate: '<span></span>',
    footerTemplate: '<div style="width:100%;font-size:7.5px;color:#6B6863;font-family:DejaVu Sans,sans-serif;padding:0 15mm;display:flex;justify-content:space-between;"><span>KalkMate · 30 zadań maturalnych · kalkmate.pl</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>',
  });
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
"""


def render_pdf(doc: str, out: str) -> None:
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        src = os.path.join(tmp, "lead.html")
        with open(src, "w", encoding="utf-8") as fh:
            fh.write(doc)
        js = os.path.join(tmp, "render.cjs")
        with open(js, "w", encoding="utf-8") as fh:
            fh.write(NODE_RENDER)
        # playwright z node_modules strony albo z globalnego NODE_PATH
        node_path = os.pathsep.join(p for p in [os.path.join(ROOT, "node_modules"), os.environ.get("NODE_PATH", "")] if p)
        env = dict(os.environ, NODE_PATH=node_path)
        subprocess.run(["node", js, src, out], check=True, cwd=ROOT, env=env)


def main() -> None:
    check_all()
    print("Weryfikacja rachunkow: OK (30 zadan)")
    if "--check" in sys.argv:
        return
    doc = build_html()
    if "--html" in sys.argv:
        p = sys.argv[sys.argv.index("--html") + 1]
        with open(p, "w", encoding="utf-8") as fh:
            fh.write(doc)
    render_pdf(doc, OUT)
    print(f"Zapisano: {OUT} ({os.path.getsize(OUT) // 1024} KB)")


if __name__ == "__main__":
    main()
