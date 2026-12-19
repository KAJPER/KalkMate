"use client";

import { useSyncExternalStore } from "react";
import { type Locale, locales, defaultLocale } from "@/lib/i18n";

const KEY = "kalkmate-panel-lang";

// Tylko pewne mapowania: tag przeglądarki → obsługiwany język po samym
// podstawowym podtagu (pt-BR → pt, es-MX → es, fr-CA → fr, de-AT → de,
// en-US → en). Słowacki ma teraz własne tłumaczenie (wcześniej sk → cs).
// Języków "pokrewnych" (ca/gl → es, ru/uk → be itp.) celowo NIE zgadujemy —
// wtedy szukamy dalej w navigator.languages, a w ostateczności zostaje "pl".
function detectBrowserLocale(): Locale | null {
  const prefs =
    typeof navigator === "undefined"
      ? []
      : navigator.languages && navigator.languages.length > 0
        ? navigator.languages
        : [navigator.language || ""];
  for (const tag of prefs) {
    const primary = (tag || "").toLowerCase().split(/[-_]/)[0];
    if ((locales as readonly string[]).includes(primary)) return primary as Locale;
  }
  return null;
}

// Wybór z tej karty (działa też, gdy localStorage jest zablokowany) + subskrybenci.
let memoryLang: Locale | null = null;
const listeners = new Set<() => void>();

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  window.addEventListener("storage", cb); // zmiana języka w innej karcie
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

function readLang(): Locale {
  if (memoryLang) return memoryLang;
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && (locales as readonly string[]).includes(saved)) return saved as Locale;
  } catch {
    /* localStorage niedostępny */
  }
  return detectBrowserLocale() ?? defaultLocale;
}

// Język panelu (zalogowany dashboard). Panel ma jedną ścieżkę /panel bez routingu
// językowego, więc wybór języka trzymamy w localStorage. SSR i pierwsza hydracja
// dostają null (domyślne "pl", ready=false), potem React czyta zapamiętany wybór /
// język przeglądarki — krótki flash jest akceptowalny w panelu aplikacji.
export function usePanelLang(): {
  lang: Locale;
  setLang: (l: Locale) => void;
  ready: boolean;
} {
  const stored = useSyncExternalStore<Locale | null>(subscribe, readLang, () => null);

  const setLang = (l: Locale) => {
    memoryLang = l;
    try {
      localStorage.setItem(KEY, l);
    } catch {
      /* ignore */
    }
    listeners.forEach((f) => f());
  };

  return { lang: stored ?? defaultLocale, setLang, ready: stored !== null };
}
