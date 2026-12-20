// Lejek zakupowy (bez cookies i danych osobowych — dziala bez zgody na
// analityke). Zdarzenia sa anonimowe: event + jezyk + kraj + typ urzadzenia
// (+ dostawca platnosci, + opcjonalnie: detail = krotka etykieta z bialej
// listy, channel/campaign = zrodlo wejscia TEJ odslony). Zadnego IP, sesji
// ani identyfikatorow — zdarzen tej samej osoby nie da sie ze soba powiazac.
// Opis i podstawa prawna: docs/analityka-konwersji.md.
//
// Tabela "FunnelEvent" tworzona surowym SQL (jak CouponReservation w
// lib/coupons.ts) — produkcyjnej bazy nie ruszamy przez prisma migrate.
// createdAt = BIGINT (ms): $queryRaw czyta INTEGER jako 32-bit i wywraca sie
// na timestampach w ms.

import { randomUUID } from "crypto";
import { prisma } from "@/lib/db";
import { isLocale, localeFromPathname, type Locale } from "@/lib/i18n";
import { Prisma } from "@prisma/client";
import { warsawDay, warsawDayKeyFromNumber, warsawDayNumberSql, warsawDayStartMs } from "@/app/api/admin/_lib/stats";
import { classify, type Channel } from "@/lib/attribution";

/** Zdarzenia wysylane z przegladarki (/api/funnel). */
export const CLIENT_FUNNEL_EVENTS = [
  // kroki lejka
  "landing_view", "view_buy", "sticky_click", "form_open", "form_submit",
  // mikro-zdarzenia CRO (wymagaja / dopuszczaja "detail" z bialej listy)
  "scroll_depth", "section_view", "cta_click", "faq_open", "plan_interact",
  "coupon_result", "checkout_error", "checkout_close",
] as const;
/** Zdarzenia zapisywane tylko po stronie serwera. */
// payment_return = klient wrocil z bramki (P24/Stripe) i strona poznala wynik.
// Wysylany z przegladarki, ale TYLKO osobna sciezka w /api/funnel (wymaga
// providera i detail z PAYMENT_RETURN_RESULTS) — nie przez isClientFunnelEvent.
export const SERVER_FUNNEL_EVENTS = ["payment_start", "payment_return"] as const;
export type FunnelEvent = (typeof CLIENT_FUNNEL_EVENTS)[number] | (typeof SERVER_FUNNEL_EVENTS)[number];
export type FunnelDevice = "mobile" | "desktop";
/** Klucze w statystykach: zdarzenia + "paid" (oplacone zamowienia z tabeli Order). */
// Panel "Lejek" (FunnelPanel, /api/admin/funnel) zna tylko te kroki — pozostale
// zdarzenia raportuje /api/admin/conversion (lib/conversion.ts).
export type FunnelKey = "view_buy" | "sticky_click" | "form_open" | "form_submit" | "payment_start" | "paid";
export const FUNNEL_KEYS: FunnelKey[] = ["view_buy", "sticky_click", "form_open", "form_submit", "payment_start", "paid"];

export function isClientFunnelEvent(v: unknown): v is (typeof CLIENT_FUNNEL_EVENTS)[number] {
  return typeof v === "string" && (CLIENT_FUNNEL_EVENTS as readonly string[]).includes(v);
}

export const BOT_UA = /bot|crawler|spider|crawling|headless|lighthouse|facebookexternalhit|linkedinbot|twitterbot|googlebot|bingbot|slurp|duckduckbot|baidu|yandex|semrush|ahrefs|mj12bot/i;

export function deviceFromUserAgent(ua: string | null | undefined): FunnelDevice {
  return /Mobi|Android|iPhone|iPad|iPod/i.test(ua || "") ? "mobile" : "desktop";
}

// Dla zdarzen serwerowych: urzadzenie z user-agenta, jezyk ze sciezki w
// Referer (checkout wysyla fetch ze strony landingu, np. /de) — brak -> null.
export function funnelContextFromHeaders(h: Headers): { lang: Locale | null; device: FunnelDevice } {
  let lang: Locale | null = null;
  try {
    const ref = h.get("referer");
    if (ref) lang = localeFromPathname(new URL(ref).pathname);
  } catch {
    /* zly Referer */
  }
  return { lang, device: deviceFromUserAgent(h.get("user-agent")) };
}

// Kraj: kod ISO-2 albo "OTHER"; reszta -> null.
function normCountry(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const c = v.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(c) || c === "OTHER" ? c : null;
}

// --- Biala lista wartosci "detail" ------------------------------------------
// Kazde zdarzenie ma swoj zbior dozwolonych etykiet; wszystko inne jest
// odrzucane (serwer nie przyjmuje wolnego tekstu od klienta).
export const TIME_BUCKETS = ["lt10s", "10-30s", "30-60s", "1-3m", "3-10m", "gt10m"] as const;
export const SCROLL_MILESTONES = ["25", "50", "75", "100"] as const;
export const LANDING_SECTIONS = ["jak-dziala", "przedmioty", "hardware", "galeria", "opinie", "wypozyczenie", "faq"] as const;
export const CTA_IDS = ["hero_buy", "hero_how", "hero_rent", "nav_rent", "rental_go", "rental_buy", "footer_buy", "buy_order", "buy_cart"] as const;
export const COUPON_RESULTS = ["ok", "invalid", "rejected", "error"] as const;
export const CHECKOUT_ERRORS = [
  "pickup_point", "address", "region", "personalize_code", "personalize_name", "personalize_consent",
  "server", "connection", "coupon_rejected", "payment_failed",
] as const;
export const CHECKOUT_STAGES = ["form", "map", "payment", "processing", "error", "success", "pending"] as const;
// Wynik powrotu z bramki: paid = API potwierdzilo wplate, pending = brak
// potwierdzenia w czasie odpytywania (P24 po anulowaniu/bledzie tez tu trafia —
// bramka nie mowi nam, dlaczego klient wrocil), failed = Stripe zglosil blad/anulowanie.
export const PAYMENT_RETURN_RESULTS = ["paid", "pending", "failed"] as const;
export type PaymentReturnResult = (typeof PAYMENT_RETURN_RESULTS)[number];
export type PaymentProvider = "stripe" | "p24";
export function normProvider(v: unknown): PaymentProvider | null {
  return v === "stripe" || v === "p24" ? v : null;
}
const PLAN_RE = /^(qty_[1-9]|country_pl|country_intl|coupon_toggle)$/;
const FAQ_RE = /^([1-9]|[1-3][0-9])$/;

const DETAIL_RULES: Record<string, { required: boolean; test: (d: string) => boolean }> = {
  landing_view:    { required: false, test: () => false },
  sticky_click:    { required: false, test: () => false },
  view_buy:        { required: false, test: (d) => (TIME_BUCKETS as readonly string[]).includes(d) },
  form_open:       { required: false, test: (d) => (TIME_BUCKETS as readonly string[]).includes(d) },
  form_submit:     { required: false, test: (d) => (TIME_BUCKETS as readonly string[]).includes(d) },
  scroll_depth:    { required: true, test: (d) => (SCROLL_MILESTONES as readonly string[]).includes(d) },
  section_view:    { required: true, test: (d) => (LANDING_SECTIONS as readonly string[]).includes(d) },
  cta_click:       { required: true, test: (d) => (CTA_IDS as readonly string[]).includes(d) },
  faq_open:        { required: true, test: (d) => FAQ_RE.test(d) },
  plan_interact:   { required: true, test: (d) => PLAN_RE.test(d) },
  coupon_result:   { required: true, test: (d) => (COUPON_RESULTS as readonly string[]).includes(d) },
  checkout_error:  { required: true, test: (d) => (CHECKOUT_ERRORS as readonly string[]).includes(d) },
  checkout_close:  { required: true, test: (d) => (CHECKOUT_STAGES as readonly string[]).includes(d) },
  payment_start:   { required: false, test: () => false },
  payment_return:  { required: true, test: (d) => (PAYMENT_RETURN_RESULTS as readonly string[]).includes(d) },
};

/** Zwraca: string (poprawna etykieta), null (brak/odrzucona, ale zdarzenie bez wymogu), undefined (zdarzenie do odrzucenia). */
export function normDetail(event: string, v: unknown): string | null | undefined {
  const rule = DETAIL_RULES[event];
  if (!rule) return undefined;
  if (typeof v === "string" && v.length <= 24 && rule.test(v)) return v;
  return rule.required ? undefined : null;
}

const CHANNELS = new Set<string>(["search", "paid", "social", "email", "ai", "referral", "direct"]);
export function normChannel(v: unknown): Channel | null {
  return typeof v === "string" && CHANNELS.has(v) ? (v as Channel) : null;
}
// utm_medium (np. "flow" = automatyczne maile z lib/mailing, "cpc", "email") —
// odroznia flow mailowe od kampanii o tej samej nazwie. Max 20 znakow.
export function normMedium(v: unknown): string | null {
  if (typeof v !== "string") return null;
  return v.trim().toLowerCase().replace(/[^\p{L}\p{N}._\-+]/gu, "").slice(0, 20) || null;
}
// Kampania z utm_campaign: male litery/cyfry/._-+ i spacja, max 40 znakow
// (jak clean() w attribution.ts) — wolny tekst z URL, wiec w API top-20.
export function normCampaign(v: unknown): string | null {
  if (typeof v !== "string") return null;
  return v.trim().toLowerCase().replace(/[^\p{L}\p{N}._\-+ ]/gu, "").slice(0, 40) || null;
}

/**
 * Zrodlo odslony z parametrow wyslanych przez klienta: `q` = tylko utm_* i
 * flagi identyfikatorow reklam (bez wartosci), `rf` = sama nazwa hosta
 * referrera. Wynik: kanal + kampania (nic wiecej nie jest zapisywane).
 */
export interface FunnelSource { channel: Channel | null; campaign: string | null; medium: string | null }
export function classifySource(q: unknown, rf: unknown): FunnelSource {
  const search = typeof q === "string" ? q.slice(0, 300) : "";
  const host = typeof rf === "string" && /^[a-z0-9.\-]{1,100}$/i.test(rf) ? rf : "";
  const t = classify(search, host ? `https://${host}/` : "");
  return {
    channel: t ? normChannel(t.channel) : null,
    campaign: t?.campaign ? normCampaign(t.campaign) : null,
    medium: t?.medium ? normMedium(t.medium) : null,
  };
}

// Zdarzenia serwerowe: zrodlo z formularza klienta (body.funnelSource) albo,
// awaryjnie, z UTM w adresie strony z naglowka Referer (bez UTM = brak).
export function funnelSourceFromRequest(bodySource: unknown, h: Headers): FunnelSource {
  if (bodySource && typeof bodySource === "object") {
    const b = bodySource as Record<string, unknown>;
    if (typeof b.q === "string" || typeof b.rf === "string") return classifySource(b.q, b.rf);
  }
  try {
    const ref = h.get("referer");
    if (ref) {
      const u = new URL(ref);
      if (/[?&](utm_|gclid=|gbraid=|wbraid=|msclkid=|ttclid=|fbclid=)/.test(u.search)) return classifySource(u.search, "");
    }
  } catch { /* zly Referer */ }
  return { channel: null, campaign: null, medium: null };
}

let _ready = false;
export async function ensureFunnelTable(): Promise<void> {
  if (_ready) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "FunnelEvent" (
      "id"        TEXT PRIMARY KEY,
      "event"     TEXT NOT NULL,
      "lang"      TEXT,
      "country"   TEXT,
      "device"    TEXT,
      "provider"  TEXT,
      "createdAt" BIGINT NOT NULL
    )`);
  // Kolumny dodane pozniej (CRO) — istniejaca tabela produkcyjna dostaje je
  // przez ALTER (CREATE TABLE IF NOT EXISTS ich nie doda).
  const cols = await prisma.$queryRawUnsafe<{ name: string }[]>(`PRAGMA table_info("FunnelEvent")`);
  const have = new Set(cols.map((c) => c.name));
  for (const c of ["detail", "channel", "campaign", "medium"]) {
    if (!have.has(c)) {
      try { await prisma.$executeRawUnsafe(`ALTER TABLE "FunnelEvent" ADD COLUMN "${c}" TEXT`); } catch { /* wyscig dwoch procesow */ }
    }
  }
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "FunnelEvent_event_createdAt" ON "FunnelEvent" ("event", "createdAt")`);
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "FunnelEvent_createdAt" ON "FunnelEvent" ("createdAt")`);
  _ready = true;
}

export interface FunnelEventInput {
  event: FunnelEvent;
  lang?: unknown;
  country?: unknown;
  device?: FunnelDevice | null;
  provider?: "stripe" | "p24" | null;
  detail?: unknown;
  channel?: unknown;
  campaign?: unknown;
  medium?: unknown;
}

export async function recordFunnelEvent(e: FunnelEventInput): Promise<void> {
  await ensureFunnelTable();
  const lang = isLocale(e.lang) ? e.lang : null;
  const device = e.device === "mobile" || e.device === "desktop" ? e.device : null;
  const detail = normDetail(e.event, e.detail);
  if (detail === undefined) return; // zdarzenie wymaga poprawnego "detail"
  if (e.event === "payment_return" && !normProvider(e.provider)) return; // powrot bez bramki = bez sensu
  await prisma.$executeRaw`
    INSERT INTO "FunnelEvent" ("id", "event", "lang", "country", "device", "provider", "createdAt", "detail", "channel", "campaign", "medium")
    VALUES (${randomUUID()}, ${e.event}, ${lang}, ${normCountry(e.country)}, ${device}, ${normProvider(e.provider)}, ${Date.now()},
            ${detail}, ${normChannel(e.channel)}, ${normCampaign(e.campaign)}, ${normMedium(e.medium)})`;
}

type Counts = Record<FunnelKey, number>;
const zero = (): Counts => ({ view_buy: 0, sticky_click: 0, form_open: 0, form_submit: 0, payment_start: 0, paid: 0 });

export interface FunnelStats {
  fromMs: number;
  toMs: number;
  days: string[]; // "YYYY-MM-DD" (Warszawa), od najstarszego
  daily: Record<string, Counts>;
  totals: Counts;
  // Oplacone zamowienia nie maja urzadzenia ani jezyka — "paid" = 0 w podzialach.
  byDevice: Record<FunnelDevice | "unknown", Counts>;
  byLang: Record<string, Counts>;
}

// Kolejne dni kalendarzowe (Warszawa) miedzy fromMs a toMs.
function dayKeys(fromMs: number, toMs: number): string[] {
  const out: string[] = [];
  const last = warsawDay(Math.max(fromMs, toMs - 1));
  let key = warsawDay(fromMs);
  for (let i = 0; i < 400; i++) {
    out.push(key);
    if (key >= last) break;
    const [y, m, d] = key.split("-").map(Number);
    key = new Date(Date.UTC(y, m - 1, d) + 86_400_000).toISOString().slice(0, 10);
  }
  return out;
}

export async function funnelStats(fromMs: number, toMs: number): Promise<FunnelStats> {
  await ensureFunnelTable();
  const days = dayKeys(fromMs, toMs);
  const daily: Record<string, Counts> = {};
  for (const d of days) daily[d] = zero();
  const totals = zero();
  const byDevice: FunnelStats["byDevice"] = { mobile: zero(), desktop: zero(), unknown: zero() };
  const byLang: Record<string, Counts> = {};

  // Grupowanie po dniu warszawskim liczonym w SQL (perf 2026-12: wczesniej
  // grupy godzinowe — przy 90 dniach ~35 tys. wierszy przez Prisme do JS;
  // teraz kilka tysiecy). Wynik identyczny (tests/perf-aggregation.test.ts).
  const evDay = Prisma.raw(warsawDayNumberSql(`"createdAt"`, fromMs, toMs));
  const rows = await prisma.$queryRaw<{ event: string; device: string | null; lang: string | null; d: bigint | number; n: bigint | number }[]>`
    SELECT "event", "device", "lang", ${evDay} AS d, COUNT(*) AS n
    FROM "FunnelEvent"
    WHERE "createdAt" >= ${fromMs} AND "createdAt" < ${toMs}
    GROUP BY "event", "device", "lang", d`;
  for (const r of rows) {
    if (!(FUNNEL_KEYS as string[]).includes(r.event)) continue;
    const k = r.event as FunnelKey;
    const n = Number(r.n);
    const day = warsawDayKeyFromNumber(r.d);
    if (daily[day]) daily[day][k] += n;
    totals[k] += n;
    const dev = r.device === "mobile" || r.device === "desktop" ? r.device : "unknown";
    byDevice[dev][k] += n;
    const lang = r.lang || "?";
    (byLang[lang] ??= zero())[k] += n;
  }

  // Oplacone: z tabeli Order (webhooki zostaja nietkniete). Bez anulowanych —
  // anulowane sa zawsze wczesniej zwracane (jak w /api/admin/analytics).
  // COUNT per dzien w SQL (wczesniej findMany kazdego zamowienia); warunki
  // 1:1 z dawnym where Prismy, indeks Order(status, paidAt) z dbInit.
  const paidDay = Prisma.raw(warsawDayNumberSql(`COALESCE("paidAt", "createdAt")`, fromMs, toMs));
  const paid = await prisma.$queryRaw<{ d: bigint | number; n: bigint | number }[]>`
    SELECT ${paidDay} AS d, COUNT(*) AS n
    FROM "Order"
    WHERE "status" = 'paid'
      AND NOT ("fulfillmentStatus" = 'cancelled')
      AND (("paidAt" >= ${fromMs} AND "paidAt" < ${toMs})
        OR ("paidAt" IS NULL AND "createdAt" >= ${fromMs} AND "createdAt" < ${toMs}))
    GROUP BY d`;
  for (const g of paid) {
    const n = Number(g.n);
    const day = warsawDayKeyFromNumber(g.d);
    if (daily[day]) daily[day].paid += n;
    totals.paid += n;
  }

  return { fromMs, toMs, days, daily, totals, byDevice, byLang };
}

/** Zakres "ostatnie n dni" (od 00:00 Warszawy n-1 dni temu do teraz). */
export function lastDaysRange(n: number, now: number = Date.now()): { fromMs: number; toMs: number } {
  const [y, m, d] = warsawDay(now).split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, d) - (n - 1) * 86_400_000).toISOString().slice(0, 10);
  return { fromMs: warsawDayStartMs(first), toMs: now };
}

// --- Retencja -------------------------------------------------------------
// Zdarzenia sa anonimowe, ale i tak nie trzymamy ich w nieskonczonosc: 13
// miesiecy (porownanie rok do roku, np. sezon maturalny) i kasujemy.
// Wywolywane raz na dobe z dbInit.runMaintenance().
export const FUNNEL_RETENTION_DAYS = 395;

export async function purgeOldFunnelEvents(days = FUNNEL_RETENTION_DAYS): Promise<number> {
  await ensureFunnelTable();
  const cutoff = Date.now() - days * 86_400_000;
  return prisma.$executeRaw`DELETE FROM "FunnelEvent" WHERE "createdAt" < ${cutoff}`;
}
