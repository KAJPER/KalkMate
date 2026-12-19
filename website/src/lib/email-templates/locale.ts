// Wspólne: typ języka maila, wykrywanie języka (Accept-Language / kraj wysyłki)
// i formatowanie kwot w walucie płatności.

import { locales, type Locale } from "@/lib/i18n";

export type EmailLocale = Locale;
export const EMAIL_LOCALES: readonly EmailLocale[] = locales;

export function isEmailLocale(v: string): v is EmailLocale {
  return (EMAIL_LOCALES as readonly string[]).includes(v);
}

export function detectLocale(acceptLanguage: string | null | undefined): EmailLocale {
  if (typeof acceptLanguage !== "string") return "pl";
  // Kolejność w nagłówku = kolejność preferencji przeglądarki. Bierzemy pierwszy
  // język, który obsługujemy; nic nie pasuje → polski (główny rynek).
  for (const part of acceptLanguage.split(",")) {
    const primary = part.split(";")[0].trim().toLowerCase().split(/[-_]/)[0];
    if (isEmailLocale(primary)) return primary;
  }
  return "pl";
}

// Kraj wysyłki -> język maila. Białoruś (BY) celowo pominięta — nie jest
// krajem wysyłki; "be" wybieramy tylko na podstawie przeglądarki.
export const COUNTRY_LOCALE: Record<string, EmailLocale> = {
  PL: "pl",
  DE: "de",
  CZ: "cs",
  SK: "sk",
  LT: "lt",
  ES: "es",
  PT: "pt",
  FR: "fr",
  BE: "fr", // Belgia
  LU: "fr",
  IT: "it",
};

export function localeFromCountry(country: string | null | undefined): EmailLocale {
  // Brak kraju = stare/krajowe zamówienie (reszta kodu traktuje je jako PL).
  const c = (country || "PL").toUpperCase();
  return COUNTRY_LOCALE[c] ?? "en";
}


// Kwota w walucie PŁATNOŚCI (klient z UK płaci w EUR, a mail jest po angielsku —
// waluty nie wolno zgadywać z języka). PLN zostaje w polskim zapisie "699.00 zł".
export const INTL_LOCALE: Record<EmailLocale, string> = {
  pl: "pl-PL", en: "en-IE", de: "de-DE", cs: "cs-CZ", sk: "sk-SK", lt: "lt-LT",
  be: "be-BY", es: "es-ES", pt: "pt-PT", fr: "fr-FR", it: "it-IT",
};
export function formatMoney(cents: number, currency: string | null | undefined, locale: EmailLocale): string {
  const cur = (currency || "pln").toUpperCase();
  if (cur === "PLN") return `${(cents / 100).toFixed(2)} zł`;
  try {
    const intlLocale = INTL_LOCALE[locale] ?? "en-IE";
    return new Intl.NumberFormat(intlLocale, { style: "currency", currency: cur }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${cur}`;
  }
}
