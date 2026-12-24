// Rysunki w rozwiazaniach na ekranie kalkulatora (wykresy funkcji, rownia pochyla).
//
// Model AI NIE rysuje: dopisuje w osobnej linii krotki opis
//   @RYS {"typ":"wykres","x":[-3,3],"funkcje":[{"f":"x^2"}],"punkty":[{"x":0,"opis":"W"}]}
// a serwer sam liczy punkty i zamienia te linie na obrazek 1-bitowy:
//   @IMG <szer> <wys> <base64 XBM>
// Wysylamy to tylko kalkulatorom, ktore zglosza obsluge (naglowek x-figures: 1).
// Bledny opis = brak rysunku (null), nigdy blad calego rozwiazania.

import { compileExpr } from "./expr";
import { Bitmap, textWidth } from "./raster";

export const FIG_W = 250; // 256 minus pasek przewijania
export const FIG_H = 64;
const MARK = "@RYS";

// Modele mimo zakazu wpisuja LaTeX (np. "30^\\circ"). Zamiana na zwykly tekst; `formula` = wzor
// dla compileExpr (ulamek i pierwiastek w nawiasach), inaczej podpis na ekran.
const TEX: Record<string, string> = {
  circ: "°", degree: "°", cdot: "·", times: "×", pm: "±", alpha: "α", beta: "β", gamma: "γ", delta: "δ", mu: "μ",
  pi: "π", varphi: "φ", phi: "φ", theta: "θ", omega: "ω", lambda: "λ", rho: "ρ", Delta: "Δ", Omega: "Ω",
};
function deTex(v: string, formula = false): string {
  let s = v.replace(/\\(?:left|right|displaystyle|,|;|!|:|quad)/g, "").replace(/\\(?:text|mathrm|mathbf|vec|overrightarrow)\s*/g, "");
  for (let i = 0; i < 4 && /\\(?:[dt]?frac|sqrt)/.test(s); i++) {
    s = s
      .replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, (_m, a: string, b: string) =>
        formula ? `((${a})/(${b}))` : `${/^[^+\-\s]+$/.test(a) ? a : `(${a})`}/${/^[^+\-·*\s]+$/.test(b) ? b : `(${b})`}`)
      .replace(/\\sqrt\s*\{([^{}]*)\}/g, (_m, a: string) => (formula ? `sqrt(${a})` : `√${a.length > 1 ? `(${a})` : a}`));
  }
  s = s.replace(/\\([A-Za-z]+)/g, (_m, n: string) => TEX[n] ?? n).replace(/\^\s*\{?°\}?/g, "°");
  return formula ? s.replace(/\{/g, "(").replace(/\}/g, ")").replace(/[$\\]/g, "") : s;
}

/** JSON z linii @RYS. Ukosniki LaTeX-a ("\\circ", "\\frac") to niepoprawne albo mylace sekwencje JSON — podwajamy je. */
function parseSpec(line: string): unknown {
  const a = line.indexOf("{"), b = line.lastIndexOf("}");
  if (a < 0 || b < a) return null;
  return JSON.parse(line.slice(a, b + 1).replace(/\\(["\\/]|u[0-9a-fA-F]{4})|\\/g, (m, ok?: string) => (ok ? m : "\\\\")));
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 1e9 ? v : null);
const range = (v: unknown): [number, number] | null => {
  if (!Array.isArray(v) || v.length !== 2) return null;
  const a = num(v[0]), b = num(v[1]);
  return a !== null && b !== null && b - a > 1e-9 ? [a, b] : null;
};
/** Podpis od modelu: bez LaTeX-a i znakow sterujacych, przyciety do szerokosci. */
const label = (v: unknown, maxPx: number): string => {
  if (typeof v !== "string") return "";
  let s = deTex(v).replace(/[$\\{}\x00-\x1f\x7f]/g, "").trim().slice(0, 40);
  while (s && textWidth(s) > maxPx) s = [...s].slice(0, -1).join("");
  return s;
};
const fmt = (v: number): string => String(Number(v.toPrecision(3))).replace("-", "−").replace(".", ",");

/** Krok podzialki 1/2/5·10^n, zeby bylo ok. `n` kresek. */
function niceStep(span: number, n: number): number {
  const raw = span / Math.max(1, n);
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}

/** Miejsca przeciecia f = g w przedziale (zmiana znaku + bisekcja). */
function crossings(f: (x: number) => number, g: (x: number) => number, a: number, b: number): number[] {
  const d = (x: number) => f(x) - g(x);
  const out: number[] = [];
  const N = 600;
  let px = a, py = d(a);
  for (let i = 1; i <= N && out.length < 4; i++) {
    const x = a + ((b - a) * i) / N, y = d(x);
    if (py === 0) out.push(px);
    else if (Number.isFinite(py) && Number.isFinite(y) && py * y < 0) {
      let lo = px, hi = x;
      for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (d(lo) * d(m) <= 0) hi = m; else lo = m; }
      const r = (lo + hi) / 2;
      // Zmiana znaku przez biegun (1/x) to nie przeciecie.
      if (Math.abs(d(r)) < 1e-3 * (1 + Math.abs(f(r)))) out.push(r);
    }
    px = x; py = y;
  }
  if (py === 0) out.push(px);
  return out;
}

function drawPlot(spec: Obj): Bitmap | null {
  const xr = range(spec.x) ?? [-5, 5];
  const rawF = Array.isArray(spec.funkcje) ? spec.funkcje.slice(0, 3) : [];
  const axes = Array.isArray(spec.osie) ? spec.osie : [];
  const ax = label(axes[0], 30) || "x", ay = label(axes[1], 30) || "y";
  // "P = 10 - Q" przy osi Q: zmienna wzoru to nazwa osi poziomej, a nie x.
  const varRe = /^[A-Za-z]$/.test(ax) && ax !== "x" ? new RegExp(`(?<![A-Za-z])${ax}(?![A-Za-z])`, "g") : null;
  const fns = rawF.flatMap((r) => {
    const raw = typeof r === "string" ? r : isObj(r) && typeof r.f === "string" ? r.f : "";
    const plain = deTex(raw, true).replace(/^\s*[A-Za-z](?:_?[A-Za-z0-9])?(?:\([A-Za-z]\))?\s*=/, "");
    const src = varRe && !/(?<![A-Za-z])x(?![A-Za-z])/.test(plain) ? plain.replace(varRe, "x") : plain;
    const f = compileExpr(src);
    return f ? [{ f, src, name: label(isObj(r) ? r.opis : "", 40) }] : [];
  });
  if (!fns.length || fns.length !== rawF.length) return null;

  type Pt = { x: number; y: number; name: string; drop: boolean };
  const pts: Pt[] = [];
  for (const p of Array.isArray(spec.punkty) ? spec.punkty.slice(0, 4) : []) {
    if (!isObj(p)) continue;
    const drop = p.rzut === true;
    // Same wspolrzedne jako nazwa ("(1,1)") — i tak sa w legendzie.
    const name = typeof p.opis === "string" && /^\s*\(/.test(p.opis) ? "" : label(p.opis, 40);
    if (p.przeciecie === true && fns.length > 1) {
      // Punkt wspolny liczy serwer — nie ufamy liczbom modelu.
      const xs = crossings(fns[0].f, fns[1].f, xr[0], xr[1]);
      xs.forEach((x, i) => pts.push({ x, y: fns[0].f(x), name: xs.length > 1 ? `${name || "P"}${i + 1}` : name, drop }));
      continue;
    }
    const x = num(p.x);
    if (x === null || x < xr[0] || x > xr[1]) continue;
    const y = num(p.y) ?? fns[0].f(x);
    if (Number.isFinite(y)) pts.push({ x, y, name, drop });
  }

  // Zakres y: z opisu albo z wartosci (bez skrajnych 5% — bieguny typu 1/x).
  let yr = range(spec.y);
  if (!yr) {
    const ys: number[] = [];
    for (const { f } of fns) for (let i = 0; i <= 400; i++) {
      const y = f(xr[0] + ((xr[1] - xr[0]) * i) / 400);
      if (Number.isFinite(y)) ys.push(y);
    }
    if (ys.length < 10) return null;
    ys.sort((a, b) => a - b);
    let lo = ys[0], hi = ys[ys.length - 1];
    const q1 = ys[Math.floor(ys.length * 0.05)], q3 = ys[Math.floor(ys.length * 0.95)];
    if (hi - lo > 8 * (q3 - q1) && q3 > q1) { lo = q1; hi = q3; }
    for (const p of pts) { lo = Math.min(lo, p.y); hi = Math.max(hi, p.y); }
    // Os x na rysunku, gdy wykres jest blisko zera.
    if (lo > 0 && lo < (hi - lo) * 1.5) lo = 0;
    if (hi < 0) hi = 0;
    if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
    const pad = (hi - lo) * 0.08;
    yr = [lo - pad, hi + pad];
  }

  // Pod osia x ma zostac miejsce na liczby (10 px).
  if (yr[0] < 0 && yr[1] > 0) {
    const H = FIG_H - 3, need = 10;
    if ((-yr[0] / (yr[1] - yr[0])) * H < need) yr = [-(yr[1] * need) / (H - need), yr[1]];
  }

  const legend = [
    ...fns.map((f) => {
      const s = label(f.src.replace(/^\s*(?:y|f\(x\))\s*=/, "").replace(/\^2(?!\d)/g, "²").replace(/\^3(?!\d)/g, "³")
        .replace(/\*/g, "·").replace(/sqrt/g, "√").replace(/pi/g, "π")
        .replace(/exp/g, "\u0001").replace(/x/g, ax.length === 1 ? ax : "x").replace(/\u0001/g, "exp")
        .replace(/(\d)\.(\d)/g, "$1,$2"), 90);
      return f.name.includes("=") ? f.name : f.name ? `${f.name}: ${s}` : `${ay}=${s}`;
    }),
    ...pts.map((p) => `${p.name}(${fmt(p.x)};${fmt(p.y)})`),
  ].filter((v, i, a) => a.indexOf(v) === i).slice(0, 5);
  const legendW = Math.min(104, Math.max(...legend.map((s) => textWidth(s))));

  const b = new Bitmap(FIG_W, FIG_H);
  const L = 1, R = FIG_W - legendW - 12, T = 1, B = FIG_H - 2;
  const X = (x: number) => L + ((x - xr[0]) / (xr[1] - xr[0])) * (R - L);
  const Y = (y: number) => B - ((y - yr![0]) / (yr![1] - yr![0])) * (B - T);
  const axisY = Math.round(Math.min(B - 10, Math.max(T + 8, Y(0)))); // os x (przy krawedzi, gdy 0 poza zakresem)
  const axisX = Math.round(Math.min(R - 4, Math.max(L + (xr[0] >= 0 ? 14 : 0), X(0))));
  // Os y przesunieta w prawo (zakres od 0): cala skala x zaczyna sie od niej.
  const X0 = xr[0] >= 0 ? axisX : L;
  const Xs = (x: number) => (xr[0] >= 0 ? X0 + ((x - xr[0]) / (xr[1] - xr[0])) * (R - 6 - X0) : X(x));
  const Ys = (y: number) => (yr![0] >= 0 ? axisY - ((y - yr![0]) / (yr![1] - yr![0])) * (axisY - T - 2) : Y(y));

  b.arrow(X0, axisY, R, axisY, 4);
  b.arrow(axisX, yr[0] >= 0 ? axisY : B, axisX, T, 4);

  // Krzywe: probka co 1/4 piksela, przerwa na biegunie/poza dziedzina.
  fns.forEach(({ f }, k) => {
    let prev: [number, number] | null = null;
    const x0 = Xs(xr[0]), x1 = xr[0] >= 0 ? R - 6 : R;
    for (let sx = x0, n = 0; sx <= x1; sx += 0.25, n++) {
      const y = f(xr[0] + ((sx - x0) / (x1 - x0)) * (xr[1] - xr[0]));
      const sy = Ys(y);
      if (!Number.isFinite(sy) || sy < T - 200 || sy > B + 200) { prev = null; continue; }
      const jump = prev !== null && Math.abs(sy - prev[1]) > 40;
      // 2. i 3. funkcja linia przerywana, zeby dalo sie je odroznic.
      const on = k === 0 || Math.floor(n / 4) % (k === 1 ? 6 : 4) < (k === 1 ? 4 : 1);
      if (on) { if (prev && !jump) b.line(prev[0], prev[1], sx, sy); else b.px(sx, sy); }
      prev = [sx, sy];
    }
  });

  // Rzuty punktow na osie.
  for (const p of pts) {
    if (!p.drop) continue;
    b.line(Xs(p.x), Ys(p.y), Xs(p.x), axisY, [1, 2]);
    b.line(Xs(p.x), Ys(p.y), axisX, Ys(p.y), [1, 2]);
  }

  // Podzialka: liczby tylko tam, gdzie nie wchodza na wykres.
  const small = (x: number, y: number, s: string) => {
    const w = textWidth(s, "small");
    if (x < 0 || x + w > R || y - 6 < 0 || y > FIG_H - 1) return;
    if (b.ink(Math.round(x) - 1, Math.round(y) - 7, w + 2, 8) <= 2) b.text(x, y, s, "small");
  };
  const stepX = niceStep(xr[1] - xr[0], (R - X0) / 26);
  for (let v = Math.ceil(xr[0] / stepX) * stepX; v <= xr[1] + 1e-9; v += stepX) {
    const sx = Xs(v), s = fmt(Math.abs(v) < stepX / 1e6 ? 0 : v);
    if (s === "0" || sx > R - 7) continue;
    b.line(sx, axisY - 1, sx, axisY + 1);
    small(sx - textWidth(s, "small") / 2, axisY + 9, s);
  }
  const stepY = niceStep(yr[1] - yr[0], FIG_H / 16);
  for (let v = Math.ceil(yr[0] / stepY) * stepY; v <= yr[1] + 1e-9; v += stepY) {
    const sy = Ys(v), s = fmt(Math.abs(v) < stepY / 1e6 ? 0 : v);
    if (s === "0" || sy < T + 6 || sy > B - 2 || Math.abs(sy - axisY) < 6) continue;
    b.line(axisX - 1, sy, axisX + 1, sy);
    small(axisX - 3 - textWidth(s, "small"), sy + 3, s);
  }

  // Nazwy osi, krzywych i punktow — w najmniej zajetym miejscu obok.
  const place = (x: number, y: number, s: string, spots: [number, number][], gap = 1) => {
    if (!s) return;
    const w = textWidth(s);
    let best: [number, number] | null = null, bestInk = Infinity;
    for (const [dx, dy] of spots) {
      const tx = Math.round(x + (dx === 0 ? -w / 2 : dx < 0 ? dx - w : dx)), ty = Math.round(y + dy);
      if (tx < 0 || tx + w > R + 6 || ty < 8 || ty > FIG_H - 2) continue;
      const ink = b.ink(tx - gap, ty - 8, w + 2 * gap, 10);
      if (ink < bestInk) { bestInk = ink; best = [tx, ty]; }
    }
    if (best) b.text(best[0], best[1], s, "big", gap === 1 && bestInk > 0 && bestInk < 12);
  };
  place(R, axisY, ax, [[1, 3], [-2, -3], [-2, 10]]);
  place(axisX, T, ay, [[4, 7], [-4, 7]]);
  for (const p of pts) {
    b.dot(Xs(p.x), Ys(p.y));
    place(Xs(p.x), Ys(p.y), p.name, [[0, -5], [5, -3], [-5, -3], [0, 14], [5, 10], [-5, 10], [6, 3], [-6, 3]]);
  }
  for (const f of fns) {
    if (!f.name) continue;
    // Kandydaci z kilku miejsc krzywej, wzgledem jej konca.
    const ex = Xs(xr[1]), spots: [number, number][] = [];
    for (const t of [0.85, 0.93, 0.98, 0.7, 0.1]) {
      const x = xr[0] + (xr[1] - xr[0]) * t, sy = Ys(f.f(x)), dx = Xs(x) - ex;
      if (sy > T + 4 && sy < B - 4) for (const [ox, oy] of [[4, -2], [4, 9], [-8, -3], [-8, 10]]) {
        const ty = sy + oy;
        if (ty > axisY - 1 && ty - 7 < axisY + 10) continue; // nie na osi ani miedzy liczbami podzialki
        spots.push([dx + ox || 0.1, ty]);
      }
    }
    const w = textWidth(f.name);
    // place() liczy ujemne dx od prawej krawedzi napisu — tu chcemy od lewej.
    place(ex, 0, f.name, spots.map(([dx, y]) => [dx < 0 ? dx + w : dx, y] as [number, number]).map(([dx, y]) => [dx === 0 ? 0.1 : dx, y]), 5); // odstep 5 px, zeby nie zlac sie z podpisem punktu ("A2f")
  }

  legend.forEach((s, i) => b.text(FIG_W - legendW, 10 + i * 12, s));
  return b;
}

/** Klocek na rowni. Kierunki sil liczy serwer z kata; model podaje tylko nazwy i wzory. */
function drawIncline(spec: Obj): Bitmap | null {
  const deg = num(typeof spec.kat === "string" ? parseFloat(deTex(spec.kat).replace(",", ".")) : spec.kat);
  if (deg === null || deg < 5 || deg > 70) return null;
  const forces: Obj = isObj(spec.sily)
    ? spec.sily
    : Object.fromEntries((Array.isArray(spec.sily) ? spec.sily : []).filter((k) => typeof k === "string").map((k) => [k, ""]));
  const a = (Math.min(35, Math.max(20, deg)) * Math.PI) / 180; // bardzo plaska/stroma rownia bylaby nieczytelna — kat jest podpisany
  const b = new Bitmap(FIG_W, FIG_H);
  const base = FIG_H - 2, H = 42;
  const len = Math.min(112, H / Math.tan(a));
  const x0 = 6 + Math.round((112 - len) / 2), x1 = x0 + len, h = len * Math.tan(a);
  // Wierzcholek z prawej: "w gore rowni" = w prawo do gory.
  b.line(x0, base, x1, base);
  b.line(x0, base, x1, base - h);
  b.line(x1, base, x1, base - h);
  // Kat przy podstawie.
  const r = Math.min(24, len * 0.28);
  for (let t = 0; t <= a; t += 0.02) b.px(x0 + r * Math.cos(t), base - r * Math.sin(t));
  const angName = label(spec.opis_kata, 24) || "α";
  b.text(x0 + r + 3, base - 2, angName);

  const u: [number, number] = [Math.cos(a), -Math.sin(a)]; // w gore rowni
  const n: [number, number] = [-Math.sin(a), -Math.cos(a)]; // od powierzchni
  const t = 0.64, bw = 9, bh = 11;
  const fx = x0 + len * t, fy = base - h * t;
  const at = (s: number, d: number): [number, number] => [fx + u[0] * s + n[0] * d, fy + u[1] * s + n[1] * d];
  const box = [at(-bw, 1), at(bw, 1), at(bw, bh), at(-bw, bh)];
  b.polygon(box, 0);
  box.forEach((p, i) => b.line(...p, ...box[(i + 1) % 4]));
  const c = at(0, bh / 2 + 0.5);
  b.dot(...c);

  type F = { key: string; dir: [number, number]; from: [number, number]; len: number };
  const up = spec.tarcie === "w_dol" ? -1 : 1; // tarcie w gore rowni, chyba ze klocek wjezdza
  const all: F[] = [
    { key: "Q", dir: [0, 1], from: c, len: 25 },
    { key: "N", dir: n, from: at(0, bh), len: 18 },
    { key: "T", dir: [u[0] * up, u[1] * up], from: at(bw * up, 3), len: 18 },
    { key: "F", dir: u, from: at(bw, bh - 2), len: 22 },
  ];
  const legend: string[] = [];
  for (const f of all) {
    const v = forces[f.key];
    if (v === undefined || v === null || v === false) continue;
    const [ex, ey] = [f.from[0] + f.dir[0] * f.len, f.from[1] + f.dir[1] * f.len];
    b.arrow(...f.from, ex, ey);
    // Podpis przy grocie, po stronie z mniejsza liczba linii.
    const w = textWidth(f.key);
    const spots: [number, number][] = [[ex + 4, ey + 4], [ex - w - 4, ey + 4], [ex + 3, ey - 2], [ex - w - 3, ey - 2], [ex + 4, ey + 9]];
    const ok = spots
      .filter(([x, y]) => x >= 0 && y >= 8 && y <= FIG_H - 1)
      .sort((p, q) => b.ink(Math.round(p[0]) - 1, Math.round(p[1]) - 8, w + 2, 9) - b.ink(Math.round(q[0]) - 1, Math.round(q[1]) - 8, w + 2, 9));
    if (ok[0]) b.text(ok[0][0], ok[0][1], f.key, "big", true);
    const formula = label(v, 100);
    legend.push(formula && formula !== f.key ? `${f.key} = ${formula}`.replace(/= [A-Z] = /, "= ") : f.key);
  }
  if (!legend.length) return null;
  const angText = `${fmt(deg)}°`;
  if (angName !== angText) legend.push(`${angName} = ${angText}`);
  const lx = Math.min(148, FIG_W - Math.max(...legend.map((s) => textWidth(s))));
  legend.slice(0, 5).forEach((s, i) => b.text(lx, 10 + i * 12, s));
  return b;
}

/** Opis (JSON z linii @RYS) -> rysunek; null = opis bledny. */
export function renderFigure(json: string): Bitmap | null {
  if (json.length > 1500) return null;
  try {
    const spec = parseSpec(json);
    if (!isObj(spec)) return null;
    if (spec.typ === "wykres") return drawPlot(spec);
    if (spec.typ === "rownia") return drawIncline(spec);
  } catch { /* nie-JSON od modelu */ }
  return null;
}

export const isFigureLine = (line: string): boolean => line.trimStart().startsWith(MARK);

/** Linia "@RYS {...}" -> "@IMG w h base64" dla kalkulatora; "" gdy opis bledny. */
export function figureLineToWire(line: string): string {
  const bmp = renderFigure(line.trimStart().slice(MARK.length).trim());
  return bmp ? `@IMG ${bmp.w} ${bmp.h} ${Buffer.from(bmp.toXbm()).toString("base64")}` : "";
}

/** Dopisek do instrukcji modelu — tylko dla kalkulatorow, ktore umieja pokazac rysunek. */
export const FIGURE_RULES = `Rysunki: gdy wykres albo schemat pomaga zrozumieć rozwiązanie (albo zadanie o niego prosi), dodaj go w OSOBNEJ linii zaczynającej się od @RYS, a po niej JSON w jednej linii. Najwyżej 2 rysunki. Kalkulator sam je narysuje — nie rysuj znakami i nie opisuj, że to JSON. W JSON-ie żadnego LaTeX-a ani ukośników wstecznych: pisz "30°", "α", "mg·cosα". Dostępne typy:
- wykres funkcji: @RYS {"typ":"wykres","x":[-3,3],"funkcje":[{"f":"x^2"}],"punkty":[{"x":0,"opis":"W"}]}
  Do 3 funkcji zmiennej x (+ - * / ^, sqrt, sin, cos, tg, ln, log, exp, abs, pi), "opis" to krótka nazwa krzywej. Punkt: samo "x" (y policzy kalkulator) albo {"przeciecie":true,"opis":"E","rzut":true} = punkt wspólny dwóch pierwszych funkcji z liniami do osi. Opcjonalnie "y":[od,do] i "osie":["Q","P"].
- klocek na równi pochyłej: @RYS {"typ":"rownia","kat":30,"opis_kata":"α","sily":{"Q":"mg","N":"mg·cosα","T":"μN"}}
  Siły: Q (ciężar), N (nacisk podłoża), T (tarcie), F (siła ciągnąca w górę równi) — podaj tylko te z zadania, każdą ze wzorem albo wartością ("Q":"mg = 20 N"). Gdy tarcie działa w dół równi, dodaj "tarcie":"w_dol".
Innych schematów nie rysuj — opisz je słowami.`;
