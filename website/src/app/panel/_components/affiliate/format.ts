// Formatowanie kwot/dat, parsowanie kwoty z pola tekstowego, walidacja IBAN
// i kopiowanie do schowka — czyste helpery bez stanu Reacta.

import { useMemo } from "react";
import type { Locale } from "@/lib/i18n";

export const NUM_LOCALE: Record<Locale, string> = {
  pl: "pl-PL", en: "en-GB", de: "de-DE", cs: "cs-CZ", sk: "sk-SK", lt: "lt-LT",
  be: "be-BY", es: "es-ES", pt: "pt-PT", fr: "fr-FR", it: "it-IT",
};

export type Formatters = {
  /** grosze -> "12,50 zł" */
  money: (cents: number) => string;
  /** liczba w zapisie skroconym (np. 12,5 tys.) */
  compact: (n: number) => string;
  /** znacznik czasu (ms) -> data w jezyku panelu */
  date: (ms: number) => string;
  /** grosze -> wartosc pola kwoty z separatorem dziesietnym jezyka ("" gdy <= 0) */
  zlInput: (cents: number) => string;
};

export function useFormatters(loc: string): Formatters {
  return useMemo(() => {
    const cur = new Intl.NumberFormat(loc, { style: "currency", currency: "PLN" });
    const cmp = new Intl.NumberFormat(loc, { notation: "compact", maximumFractionDigits: 1 });
    const dec = (1.5).toLocaleString(loc).replace(/\d/g, "") || ".";
    return {
      money: (cents) => cur.format(cents / 100),
      compact: (n) => cmp.format(n),
      date: (ms) => new Date(ms).toLocaleDateString(loc),
      zlInput: (cents) => (cents <= 0 ? "" : (cents / 100).toFixed(2).replace(".", dec)),
    };
  }, [loc]);
}

// "12,50" / "12.50" -> 1250 groszy (NaN gdy puste/zle)
export function parseZl(v: string): number {
  const s = v.replace(/\s+/g, "").replace(",", ".");
  if (!/^\d+(\.\d{0,2})?$/.test(s)) return NaN;
  return Math.round(parseFloat(s) * 100);
}

// Ta sama regula co normalizeIban() po stronie serwera (src/lib/affiliates.ts):
// spacje precz, 26 cyfr = polski rachunek bez prefiksu PL, suma kontrolna mod 97.
// Zwraca znormalizowany IBAN albo null.
export function normalizeIban(v: string): string | null {
  let s = v.replace(/\s+/g, "").toUpperCase();
  if (/^\d{26}$/.test(s)) s = `PL${s}`;
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return null;
  const rearranged = s.slice(4) + s.slice(0, 4);
  let rem = 0;
  for (const ch of rearranged) {
    const digits = /[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch;
    for (const d of digits) rem = (rem * 10 + Number(d)) % 97;
  }
  return rem === 1 ? s : null;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Starsze przegladarki / brak uprawnien
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}
