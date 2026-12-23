// Plotno 1-bitowe pod ekran kalkulatora (OLED 256x64) — linie, strzalki i napisy
// czcionkami, ktore ma kalkulator. Bez zaleznosci (canvas/sharp).

import { FONT_BIG, FONT_SMALL, type Glyph } from "./font";

// Litery greckie i znaki, ktorych nie ma w u8g2_font_6x12_te (komorka 5x7, bit 0 = lewy piksel).
const EXTRA: Record<string, Glyph> = {
  "α": [5, 5, 0, 0, 6, 0b10010, 0b01101, 0b00101, 0b01101, 0b10010],
  "β": [5, 8, 0, -2, 6, 0b00110, 0b01001, 0b00111, 0b01001, 0b01001, 0b00111, 0b00001, 0b00001],
  "γ": [5, 6, 0, -2, 6, 0b10001, 0b01010, 0b01010, 0b00100, 0b00100, 0b00100],
  "δ": [5, 7, 0, 0, 6, 0b01110, 0b00001, 0b00110, 0b01001, 0b10001, 0b10001, 0b01110],
  "θ": [4, 7, 0, 0, 5, 0b0110, 0b1001, 0b1001, 0b1111, 0b1001, 0b1001, 0b0110],
  "λ": [5, 7, 0, 0, 6, 0b00001, 0b00010, 0b00100, 0b00110, 0b01010, 0b01001, 0b10001],
  "μ": [5, 7, 0, -2, 6, 0b01001, 0b01001, 0b01001, 0b11001, 0b10111, 0b00001, 0b00001],
  "π": [5, 5, 0, 0, 6, 0b11111, 0b01010, 0b01010, 0b01010, 0b11001],
  "ρ": [4, 7, 0, -2, 5, 0b0110, 0b1001, 0b1001, 0b1001, 0b0111, 0b0001, 0b0001],
  "φ": [5, 8, 0, -2, 6, 0b00100, 0b01110, 0b10101, 0b10101, 0b10101, 0b01110, 0b00100, 0b00100],
  "ω": [5, 5, 0, 0, 6, 0b10001, 0b10001, 0b10101, 0b10101, 0b01010],
  "Δ": [5, 7, 0, 0, 6, 0b00100, 0b00100, 0b01010, 0b01010, 0b10001, 0b10001, 0b11111],
  "−": [4, 1, 0, 3, 5, 0b1111],
  "≈": [5, 4, 0, 1, 6, 0b10010, 0b01101, 0b10010, 0b01101],
  "√": [5, 7, 0, 0, 6, 0b10000, 0b10000, 0b10000, 0b01000, 0b01001, 0b01010, 0b00100],
  "→": [6, 5, 0, 1, 7, 0b001000, 0b010000, 0b111111, 0b010000, 0b001000],
};
EXTRA["µ"] = EXTRA["μ"];
EXTRA["ϕ"] = EXTRA["φ"];

export type FontSize = "big" | "small";

function glyph(ch: string, size: FontSize): Glyph {
  const own = size === "small" ? FONT_SMALL[ch] : FONT_BIG[ch];
  return own ?? EXTRA[ch] ?? FONT_BIG[ch] ?? FONT_BIG["?"];
}

export function textWidth(s: string, size: FontSize = "big"): number {
  let w = 0;
  for (const ch of s) w += glyph(ch, size)[4];
  return Math.max(0, w - 1);
}

export class Bitmap {
  readonly data: Uint8Array; // 1 bajt = 1 piksel (0/1)
  constructor(readonly w: number, readonly h: number) {
    this.data = new Uint8Array(w * h);
  }

  px(x: number, y: number, on = 1): void {
    x = Math.round(x);
    y = Math.round(y);
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.data[y * this.w + x] = on;
  }

  /** `dash` = [zapalone, zgaszone] piksele. */
  line(x0: number, y0: number, x1: number, y1: number, dash?: [number, number]): void {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (let i = 0; i < 4000; i++) {
      if (!dash || i % (dash[0] + dash[1]) < dash[0]) this.px(x0, y0);
      if (x0 === x1 && y0 === y1) return;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }

  /** Strzalka z pelnym grotem (dwie kreski zlewaly sie w plamke). */
  arrow(x0: number, y0: number, x1: number, y1: number, head = 5): void {
    this.line(x0, y0, x1, y1);
    const a = Math.atan2(y1 - y0, x1 - x0), ux = Math.cos(a), uy = Math.sin(a);
    for (let s = 0; s <= head; s += 0.5) {
      const half = s * 0.45;
      for (let q = -half; q <= half + 1e-9; q += 0.5) this.px(x1 - ux * s - uy * q, y1 - uy * s + ux * q);
    }
  }

  rect(x: number, y: number, w: number, h: number, on = 1): void {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, on);
  }

  /** Wypelniony wielokat wypukly (parzystosc przeciec). */
  polygon(pts: [number, number][], on: number): void {
    const ys = pts.map((p) => p[1]);
    for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++) {
      const xs: number[] = [];
      pts.forEach(([xa, ya], i) => {
        const [xb, yb] = pts[(i + 1) % pts.length];
        if ((ya <= y && yb > y) || (yb <= y && ya > y)) xs.push(xa + ((y - ya) / (yb - ya)) * (xb - xa));
      });
      xs.sort((p, q) => p - q);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        for (let x = Math.ceil(xs[i]); x <= Math.floor(xs[i + 1]); x++) this.px(x, y, on);
      }
    }
  }

  dot(x: number, y: number): void {
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (i * i + j * j <= 5) this.px(x + i, y + j);
  }

  /**
   * Napis; y = linia bazowa. `clear` czysci tlo pod napisem, zeby linie wykresu go nie przecinaly.
   * Zwraca szerokosc.
   */
  text(x: number, y: number, s: string, size: FontSize = "big", clear = false): number {
    x = Math.round(x);
    y = Math.round(y);
    const w = textWidth(s, size);
    if (clear) this.rect(x - 1, y - (size === "big" ? 8 : 6) - 1, w + 2, size === "big" ? 11 : 8, 0);
    let cx = x;
    for (const ch of s) {
      const [gw, gh, dx, dy, adv, ...rows] = glyph(ch, size);
      for (let r = 0; r < gh; r++) {
        for (let c = 0; c < gw; c++) if ((rows[r] >> c) & 1) this.px(cx + dx + c, y - dy - gh + 1 + r - 1);
      }
      cx += adv;
    }
    return w;
  }

  /** Ile zapalonych pikseli w prostokacie (szukanie wolnego miejsca na podpis). */
  ink(x: number, y: number, w: number, h: number): number {
    let n = 0;
    for (let j = Math.max(0, y); j < Math.min(this.h, y + h); j++) {
      for (let i = Math.max(0, x); i < Math.min(this.w, x + w); i++) n += this.data[j * this.w + i];
    }
    return n;
  }

  /** Format XBM (bit 0 = lewy piksel, wiersze do pelnych bajtow) — wprost pod u8g2.drawXBM. */
  toXbm(): Uint8Array {
    const stride = (this.w + 7) >> 3;
    const out = new Uint8Array(stride * this.h);
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) if (this.data[y * this.w + x]) out[y * stride + (x >> 3)] |= 1 << (x & 7);
    }
    return out;
  }
}
