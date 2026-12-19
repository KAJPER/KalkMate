import type { Locale } from "@/lib/i18n";

export const DATE_LOCALE: Record<Locale, string> = {
  pl: "pl-PL",
  en: "en-GB",
  de: "de-DE",
  cs: "cs-CZ",
  sk: "sk-SK",
  lt: "lt-LT",
  be: "be-BY",
  es: "es-ES",
  pt: "pt-PT",
  fr: "fr-FR",
  it: "it-IT",
};

export const TAB_IDS = ["orders", "chat", "ai", "calculator", "notes", "tests", "affiliate", "referral", "settings"] as const;
// Zakładki korzystające z danych kalkulatora (jedno wspólne pobranie).
export const CALC_TABS = ["calculator", "notes", "tests"] as const;

// Dane zakładki uznajemy za świeże przez 60 s — powrót do zakładki nie odpala
// ponownie wszystkich zapytań (słabe telefony / mobilny internet).
export const FRESH_MS = 60_000;
// Pakiet startowy przy rejestracji (200 tys.) — punkt odniesienia dla paska salda.
export const TOKEN_REFERENCE = 200_000;
// Kod z pudełka dodaje jednorazowo 2 mln tokenów — punkt odniesienia dla
// szacunku "ile zadań" i tabelki wydajności modeli.
export const LICENSE_TOKENS = 2_000_000;
export const CAPTURES_PAGE = 24;

export function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}
