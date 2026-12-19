// Stale, typy i czyste funkcje pomocnicze checkoutu BuyNow (bez Reacta).
// Wydzielone z components/BuyNow.tsx — zachowanie 1:1.

import type { InPostPoint } from "@/components/InPostGeowidget";
import type { Locale } from "@/lib/i18n";
import { ALL_COUNTRY_CODES, countryName, flagEmoji, cityWithRegion, dialCode } from "@/lib/countries";
import type { ShopCurrency } from "@/lib/content/shop";

export const INPOST_TOKEN = process.env.NEXT_PUBLIC_INPOST_GEOWIDGET_TOKEN || "";

export const COUNTRIES = [
  { code: "PL", name: "🇵🇱 Polska — darmowa wysyłka InPost" },
  { code: "DE", name: "🇩🇪 Deutschland" },
  { code: "FR", name: "🇫🇷 France" },
  { code: "AT", name: "🇦🇹 Österreich" },
  { code: "CZ", name: "🇨🇿 Česká republika" },
  { code: "SK", name: "🇸🇰 Slovensko" },
  { code: "HU", name: "🇭🇺 Magyarország" },
  { code: "NL", name: "🇳🇱 Nederland" },
  { code: "BE", name: "🇧🇪 België / Belgique" },
  { code: "IT", name: "🇮🇹 Italia" },
  { code: "ES", name: "🇪🇸 España" },
  { code: "SE", name: "🇸🇪 Sverige" },
  { code: "DK", name: "🇩🇰 Danmark" },
  { code: "FI", name: "🇫🇮 Suomi" },
  { code: "PT", name: "🇵🇹 Portugal" },
  { code: "RO", name: "🇷🇴 România" },
  { code: "BG", name: "🇧🇬 България" },
  { code: "GR", name: "🇬🇷 Ελλάδα" },
  { code: "HR", name: "🇭🇷 Hrvatska" },
  { code: "GB", name: "🇬🇧 United Kingdom" },
  { code: "US", name: "🇺🇸 United States" },
  { code: "CA", name: "🇨🇦 Canada" },
  { code: "AU", name: "🇦🇺 Australia" },
  { code: "CH", name: "🇨🇭 Schweiz / Suisse" },
  { code: "NO", name: "🇳🇴 Norge" },
  { code: "IL", name: "🇮🇱 Israel" },
];
const FEATURED_CODES = new Set(COUNTRIES.map((c) => c.code));

// Reszta swiata pod wyroznionymi krajami — nazwy w jezyku strony, alfabetycznie.
export function otherCountries(lang: Locale) {
  return ALL_COUNTRY_CODES.filter((c) => !FEATURED_CODES.has(c))
    .map((code) => ({ code, name: `${flagEmoji(code)} ${countryName(code, lang)}` }))
    .sort((a, b) => a.name.slice(a.name.indexOf(" ") + 1).localeCompare(b.name.slice(b.name.indexOf(" ") + 1), lang));
}

export type Stage = "form" | "map" | "payment" | "error" | "success" | "processing" | "pending";

// Kraje bez kodow pocztowych (albo gdzie kurier ich nie wymaga) — tam pole jest
// opcjonalne. Serwer i tak wymaga poza PL tylko ulicy i miasta.
export const NO_POSTCODE = new Set([
  "AE", "AG", "AO", "AW", "BF", "BI", "BJ", "BO", "BS", "BW", "BZ", "CD", "CF", "CG", "CI", "CM", "DJ", "DM",
  "ER", "FJ", "GD", "GH", "GM", "GQ", "GY", "HK", "IE", "KI", "KM", "KN", "LC", "ML", "MO", "MR", "MW", "NR",
  "QA", "RW", "SB", "SC", "SL", "SR", "ST", "SY", "TG", "TL", "TO", "TT", "TV", "UG", "VU", "YE", "ZW",
]);

// "00950" / "00-950" / "00 950" -> "00-950" (PL; pole z klawiatura numeryczna).
export function formatPlPostcode(raw: string): string {
  const d = raw.replace(/\D/g, "").slice(0, 5);
  return d.length > 2 ? `${d.slice(0, 2)}-${d.slice(2)}` : d;
}

export const inputClass =
  "w-full px-4 py-3 bg-[#0B0B0B] border border-[rgba(242,237,227,0.18)] text-[#F2EDE3] text-sm focus:outline-none focus:border-[#D8FF3D] placeholder:text-[#F2EDE3]/30 transition-colors";

// Fallback kraju dostawy, gdy strona nie podaje go wprost, a przegladarka nie
// zdradza regionu — kraj "glowny" dla jezyka (be/en -> brak, zostaje DE).
const LANG_DEFAULT_COUNTRY: Partial<Record<Locale, string>> = {
  de: "DE", cs: "CZ", sk: "SK", lt: "LT", es: "ES", pt: "PT", fr: "FR", it: "IT",
};

// Kraj dostawy, gdy strona nie podaje go wprost (/en): region z jezyka
// przegladarki (en-GB -> GB, en-US -> US, de-AT -> AT, pl-PL -> PL).
function detectCountry(): string | null {
  try {
    const langs = navigator.languages?.length ? navigator.languages : [navigator.language];
    for (const l of langs) {
      const region = (l || "").split("-")[1]?.toUpperCase();
      if (region && (ALL_COUNTRY_CODES as readonly string[]).includes(region)) return region;
    }
  } catch {
    /* brak navigator — zostaje fallback */
  }
  return null;
}

// /en nie podaje kraju — zamiast PLN/Polski bierzemy region z przegladarki,
// a bez regionu DE (UE, EUR — glowny rynek kalkmate.eu). / = PL, /de = DE.
export function initialCountryFor(defaultCountry: string | undefined, lang: Locale): string {
  if (defaultCountry) return defaultCountry;
  if (lang === "pl") return "PL";
  return detectCountry() ?? LANG_DEFAULT_COUNTRY[lang] ?? "DE";
}

// Kraj, na ktory przelacza "EUR" na karcie, gdy aktualnie wybrana jest Polska.
export function intlDefaultFor(initialCountry: string): string {
  if (initialCountry !== "PL") return initialCountry;
  const d = detectCountry();
  return d && d !== "PL" ? d : "DE";
}

// Kwota wyliczona przez serwer (K1: amount/currency/shippingCents/discountCents
// w odpowiedzi create-payment-intent / p24 create-transaction). Gdy serwer
// (jeszcze) tych pol nie zwraca — fallback na lokalne wyliczenie.
// quantity/unitCents/subtotalCents — zamowienie wielu sztuk (wysylka stala
// na zamowienie, rabat procentowy od subtotalu).
export type Quote = {
  amount: number; currency: string; shippingCents: number; discountCents: number;
  quantity: number; unitCents: number; subtotalCents: number;
};

export function quoteFromServer(data: Record<string, unknown> | null | undefined, fallback: Quote): Quote {
  const int = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);
  const cur = typeof data?.currency === "string" && /^[a-z]{3}$/i.test(data.currency)
    ? data.currency.toUpperCase()
    : null;
  const amount = int(data?.amount) ?? fallback.amount;
  const shippingCents = int(data?.shippingCents) ?? fallback.shippingCents;
  const discountCents = int(data?.discountCents) ?? fallback.discountCents;
  const qty = int(data?.quantity);
  const quantity = qty && qty >= 1 ? qty : fallback.quantity;
  // Starszy serwer nie zwraca subtotalu — wyliczamy go z jego kwoty.
  const subtotalCents = int(data?.subtotalCents) ?? Math.max(0, amount - shippingCents + discountCents);
  const unitCents = int(data?.unitCents) ?? Math.round(subtotalCents / quantity);
  return { amount, currency: cur ?? fallback.currency, shippingCents, discountCents, quantity, unitCents, subtotalCents };
}

// Personalizacja jednej sztuki: 4-cyfrowy kod AI + imie/nick na etykiete.
export type UnitPersonalization = { unlockCode: string; name: string };
export const EMPTY_UNIT: UnitPersonalization = { unlockCode: "", name: "" };

// Dane formularza (kolejnosc kluczy = kolejnosc pol w body zapytan do API platnosci).
export type CheckoutFormData = {
  name: string; email: string; phone: string;
  street: string; postcode: string; city: string; region: string;
  country: string;
  consent: boolean;
  marketingConsent: boolean;
};

export function emptyFormData(country: string): CheckoutFormData {
  return {
    name: "", email: "", phone: "",
    street: "", postcode: "", city: "", region: "",
    country,
    consent: false,
    marketingConsent: false,
  };
}

// Zmiana kraju: region czyscimy, prefiks telefonu podmieniamy tylko, gdy klient
// nie wpisal jeszcze numeru (albo zostal sam prefiks poprzedniego kraju).
export function withCountry(form: CheckoutFormData, country: string): CheckoutFormData {
  const oldPrefix = dialCode(form.country);
  const phone = !form.phone.trim() || form.phone.trim() === oldPrefix
    ? (dialCode(country) ? `${dialCode(country)} ` : "")
    : form.phone;
  return { ...form, country, region: "", phone };
}

export type AppliedCoupon = { code: string; discountCents: number; currency: ShopCurrency; quantity: number };

// Body zapytania /api/create-payment-intent (Stripe: karta/Klarna, takze Klarna
// dla PL). Kolejnosc pol jak dotad. attribution/funnelSource dokladane osobno
// (zaleza od chwili wyslania, nie od zamowienia) — reszta to "zamowienie",
// ktorym znakujemy odpowiedz serwera (patrz useCheckoutQuote).
export function paymentIntentOrder(args: {
  form: CheckoutFormData;
  lang: Locale;
  currency: ShopCurrency;
  shippingCents: number;
  couponCode: string | null;
  point: InPostPoint | null;
  personalizeConsent: boolean;
  quantity: number;
  personalizations: UnitPersonalization[];
}) {
  const { form, point, personalizations } = args;
  return {
    ...form,
    // Order nie ma kolumny na stan — "Austin, TX" (patrz lib/countries.ts).
    city: cityWithRegion(form.city, form.region),
    // Jezyk formularza — przypomnienie o porzuconej platnosci (lib/abandonedCheckouts.ts).
    lang: args.lang,
    currency: args.currency,
    shippingCents: args.shippingCents,
    couponCode: args.couponCode,
    pickupPoint: point?.name || null,
    pickupPointAddress: point ? `${point.address.line1}, ${point.address.line2}` : null,
    // Zgody z formularza do API platnosci (dowod zgody przy zamowieniu). Checkbox
    // personalizacji jest jednoczesnie swiadoma rezygnacja z prawa odstapienia.
    personalizeConsent: args.personalizeConsent,
    withdrawalConsent: args.personalizeConsent,
    // Ilosc + personalizacja kazdej sztuki; stare pola unlockCode/personalizeName
    // = sztuka 1 (zgodnosc ze starszym serwerem).
    quantity: args.quantity,
    personalizations,
    unlockCode: personalizations[0]?.unlockCode ?? "",
    personalizeName: personalizations[0]?.name ?? "",
  };
}
export type PaymentIntentOrder = ReturnType<typeof paymentIntentOrder>;

// Google Customer Reviews (apis.google.com/js/platform.js) — globalne API gapi.
export type GcrWindow = Window & {
  renderOptIn?: () => void;
  gapi?: {
    load: (module: string, cb: () => void) => void;
    surveyoptin: { render: (opts: Record<string, unknown>) => void };
  };
};

// Kontekst zamowienia na czas przekierowania do Stripe/P24 (ta sama karta) —
// po powrocie formularz jest pusty, a GCR potrzebuje kraju dostawy.
export const CHECKOUT_CTX_KEY = "km_checkout_ctx";

// Parametry powrotu z platnosci + flaga checkoutu — czyszczone z URL po obsludze
// (refresh nie odpala ponownie formularza, sekrety nie zostaja w historii/analityce).
const RETURN_PARAMS = [
  "checkout", "qty", "redirect_status", "payment_intent", "payment_intent_client_secret",
  "p24_return", "p24_session",
];

export function cleanCheckoutQuery() {
  try {
    const url = new URL(window.location.href);
    let changed = false;
    RETURN_PARAMS.forEach((k) => {
      if (url.searchParams.has(k)) { url.searchParams.delete(k); changed = true; }
    });
    if (changed) window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  } catch {
    /* ignore */
  }
}

// Kod partnera z linku ?ref= (program partnerski) — localStorage, 30 dni.
const REF_KEY = "km_ref";
const REF_TTL_MS = 30 * 86_400_000;
function normalizeRefCode(raw: string): string | null {
  const code = raw.trim().toUpperCase().replace(/\s+/g, "");
  return /^[A-Z0-9]{4,16}$/.test(code) ? code : null;
}
export function rememberRefCode(raw: string) {
  const code = normalizeRefCode(raw);
  if (!code) return;
  try { localStorage.setItem(REF_KEY, JSON.stringify({ code, at: Date.now() })); } catch { /* ignore */ }
}
export function readRefCode(): string | null {
  try {
    const v = JSON.parse(localStorage.getItem(REF_KEY) || "null") as { code?: unknown; at?: unknown } | null;
    if (typeof v?.code === "string" && typeof v.at === "number" && Date.now() - v.at < REF_TTL_MS) return v.code;
  } catch { /* ignore */ }
  return null;
}
export function forgetRefCode() {
  try { localStorage.removeItem(REF_KEY); } catch { /* ignore */ }
}

// Kod partnera do wpisania przy otwarciu formularza: z biezacego ?ref= (zapis do
// localStorage robi efekt po montazu), inaczej zapamietany z wczesniejszej wizyty.
export function pendingRefCode(search: string): string | null {
  try {
    const ref = new URLSearchParams(search).get("ref");
    const fromUrl = ref ? normalizeRefCode(ref) : null;
    return fromUrl ?? readRefCode();
  } catch {
    return null;
  }
}

// Pelne body /api/create-payment-intent: zamowienie + atrybucja (za zgoda) i
// anonimowe zrodlo lejka (lib/funnel.ts) — w tym samym miejscu co dotad (po city).
export function paymentIntentBody(
  order: PaymentIntentOrder,
  attribution: unknown,
  funnelSource: { q: string; rf: string },
) {
  const {
    lang, currency, shippingCents, couponCode, pickupPoint, pickupPointAddress,
    personalizeConsent, withdrawalConsent, quantity, personalizations, unlockCode, personalizeName,
    ...form
  } = order;
  return {
    ...form,
    attribution,
    funnelSource,
    lang, currency, shippingCents, couponCode, pickupPoint, pickupPointAddress,
    personalizeConsent, withdrawalConsent, quantity, personalizations, unlockCode, personalizeName,
  };
}

// Kontekst zapisany przed przekierowaniem do bramki (kraj + e-mail goscia).
export function readCheckoutCtx(): { country: string | null; email: string | null } {
  try {
    const ctx = JSON.parse(sessionStorage.getItem(CHECKOUT_CTX_KEY) || "null") as { country?: unknown; email?: unknown } | null;
    return {
      country: typeof ctx?.country === "string" && ctx.country ? ctx.country : null,
      email: typeof ctx?.email === "string" && ctx.email ? ctx.email : null,
    };
  } catch {
    return { country: null, email: null };
  }
}
