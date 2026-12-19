import { prisma } from "@/lib/db";
import {
  AFFILIATE_TIERS,
  HOLD_DAYS,
  MIN_CASH_PAYOUT_CENTS,
  affiliateBalance,
  ensureAffiliateTables,
  nextTier,
  tierForUnits,
  type AffiliateTier,
} from "@/lib/affiliates";
import { flowEmail } from "@/lib/email-templates/flows";
import type { EmailLocale } from "@/lib/email-templates/locale";
import { langForEmail, unsubscribeUrl } from "@/lib/newsletter";
import {
  ensureMailingTables,
  flowUrl,
  getFlowConfig,
  normalizeEmail,
  registerFlow,
  sendFlowMail,
  type FlowCategory,
  type FlowPreview,
  type FlowSendStatus,
} from "../core";
import { summariesOptedOut } from "../affiliateMailPrefs";

// ===========================================================================
// Cykl zycia partnerow (program partnerski, lib/affiliates.ts).
//
// Dane: AffiliateCode (kod + userId + createdAt), AffiliateCommission
// (prowizja per zamowienie, status earned/reversed), AffiliatePayout
// (wymiana na tokeny / wyplata na konto). Poziomy prowizji: AFFILIATE_TIERS
// (liczba sprzedanych sztuk). KLIKNIEC program nie zlicza (brak tabeli) —
// digest/podsumowanie pokazuja tylko zamowienia i prowizje.
//
// "partnerId" w refKey = userId wlasciciela kodu (jeden kod na konto).
// Wszystkie flow poza "dormant" sa serwisowe (rozliczenia konta partnera, bez
// rabatow). Czas: dni tygodnia / miesiaca liczone w Europe/Warsaw.
// ===========================================================================

const PANEL_PATH = "/panel?tab=affiliate";
const DAY = 86_400_000;
const DEFAULT_LIMIT = 50;
// "Swieze" zdarzenie — zeby po wlaczeniu flow nie wyslac maili o pierwszej
// prowizji / awansie sprzed miesiecy calej bazie partnerow.
const FRESH_DAYS = 14;

export const AFFILIATE_FLOW_IDS = {
  firstCommission: "affiliate-first-commission",
  weeklyDigest: "affiliate-weekly-digest",
  tierUp: "affiliate-tier-up",
  payoutReminder: "affiliate-payout-reminder",
  dormant: "affiliate-dormant-tips",
  monthly: "affiliate-monthly-summary",
} as const;

type L = "pl" | "en" | "de";

// ---------------------------------------------------------------------------
// Pomocnicy
// ---------------------------------------------------------------------------

interface Partner {
  userId: string;
  code: string;
  active: boolean;
  createdAt: number;
  email: string;
}

async function listPartners(): Promise<Partner[]> {
  await ensureAffiliateTables();
  const rows = await prisma.$queryRaw<{ userId: string; code: string; active: number | bigint; createdAt: number | bigint; email: string | null }[]>`
    SELECT a."userId", a."code", a."active", a."createdAt", u."email" AS email
    FROM "AffiliateCode" a JOIN "User" u ON u."id" = a."userId"
    ORDER BY a."createdAt" ASC`;
  const out: Partner[] = [];
  for (const r of rows) {
    const email = normalizeEmail(r.email);
    if (!email) continue;
    out.push({ userId: r.userId, code: r.code, active: Number(r.active) === 1, createdAt: Number(r.createdAt), email });
  }
  return out;
}

async function partnerLocale(email: string): Promise<L> {
  let lang: string | null = null;
  try {
    const rows = await prisma.$queryRaw<{ lang: string }[]>`
      SELECT "lang" FROM "UserLanguage" WHERE "email" = ${email} LIMIT 1`;
    lang = rows[0]?.lang ?? null;
  } catch {
    // tabela newslettera jeszcze nie istnieje
  }
  lang ??= langForEmail(email);
  if (!lang) return "pl";
  return lang === "pl" || lang === "de" ? lang : "en";
}

function textLocale(locale: EmailLocale): L {
  return locale === "pl" || locale === "de" ? locale : "en";
}

function money(cents: number, l: L): string {
  const loc = l === "pl" ? "pl-PL" : l === "de" ? "de-DE" : "en-GB";
  return new Intl.NumberFormat(loc, { style: "currency", currency: "PLN" }).format(cents / 100);
}

const TIER_NAME: Record<L, Record<AffiliateTier["key"], string>> = {
  pl: { start: "Start", bronze: "Brąz", silver: "Srebro", gold: "Złoto", diamond: "Diament" },
  en: { start: "Start", bronze: "Bronze", silver: "Silver", gold: "Gold", diamond: "Diamond" },
  de: { start: "Start", bronze: "Bronze", silver: "Silber", gold: "Gold", diamond: "Diamant" },
};

/** Data w Europe/Warsaw: rok, miesiac (1-12), dzien, dzien tygodnia (1=pn..7=nd). */
export function warsawDate(now: Date): { y: number; m: number; d: number; dow: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit", weekday: "short",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const dows: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
  return { y: Number(get("year")), m: Number(get("month")), d: Number(get("day")), dow: dows[get("weekday")] ?? 0 };
}

/** ISO tydzien daty (UTC polnoc), np. "2026-W51". */
export function isoWeek(ms: number): string {
  const d = new Date(ms);
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dow = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dow); // czwartek tego tygodnia
  const y = t.getUTCFullYear();
  const week = Math.ceil(((t.getTime() - Date.UTC(y, 0, 1)) / DAY + 1) / 7);
  return `${y}-W${String(week).padStart(2, "0")}`;
}

function ym(y: number, m: number): string {
  return `${y}-${String(m).padStart(2, "0")}`;
}

async function flowLimit(flowId: string): Promise<number> {
  const cfg = await getFlowConfig(flowId, { limit: DEFAULT_LIMIT });
  const n = Math.floor(Number(cfg.limit));
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_LIMIT;
}

/** Czy flow wyslal (albo wysyla) cos partnerowi w ostatnich `days` dniach. */
async function sentWithin(flowId: string, userId: string, days: number, now: number): Promise<boolean> {
  await ensureMailingTables();
  const since = new Date(now - days * DAY).toISOString();
  const rows = await prisma.$queryRaw<{ n: number | bigint }[]>`
    SELECT COUNT(*) AS n FROM "MailingSend"
    WHERE "flowId" = ${flowId} AND "refKey" LIKE ${`${userId}:%`} AND "status" IN ('sent', 'sending')
      AND "createdAt" >= ${since}`;
  return Number(rows[0]?.n ?? 0) > 0;
}

async function alreadyClaimed(flowId: string, refKey: string): Promise<boolean> {
  await ensureMailingTables();
  const rows = await prisma.$queryRaw<{ n: number | bigint }[]>`
    SELECT COUNT(*) AS n FROM "MailingSend" WHERE "flowId" = ${flowId} AND "refKey" = ${refKey}`;
  return Number(rows[0]?.n ?? 0) > 0;
}

interface Content {
  subject: string;
  preheader: string;
  eyebrow: string;
  title: string;
  body: string;
  cta: string;
  footerNote?: string;
}

function render(flowId: string, locale: L, c: Content, category: FlowCategory, email: string | null): string {
  return flowEmail({
    locale,
    preheader: c.preheader,
    eyebrow: c.eyebrow,
    title: c.title,
    body: c.body,
    ctaText: c.cta,
    ctaUrl: flowUrl(PANEL_PATH, flowId),
    footerNote: c.footerNote,
    unsubscribeUrl: category === "marketing" && email ? unsubscribeUrl(email) : undefined,
  });
}

async function sendTo(
  flowId: string, category: FlowCategory, p: Partner, refKey: string, build: (l: L) => Content,
): Promise<FlowSendStatus> {
  const l = await partnerLocale(p.email);
  const c = build(l);
  return sendFlowMail({ flowId, to: p.email, refKey, subject: c.subject, html: render(flowId, l, c, category, p.email), locale: l });
}

function previewOf(flowId: string, category: FlowCategory, locale: EmailLocale, build: (l: L) => Content): FlowPreview {
  const l = textLocale(locale);
  const c = build(l);
  return { subject: c.subject, html: render(flowId, l, c, category, category === "marketing" ? "jan@example.com" : null) };
}

const EYEBROW: Record<L, string> = { pl: "Program partnerski", en: "Partner programme", de: "Partnerprogramm" };
const CTA_PANEL: Record<L, string> = { pl: "Otwórz panel partnera", en: "Open partner dashboard", de: "Partner-Dashboard öffnen" };
const SUMMARY_NOTE: Record<L, string> = {
  pl: "Podsumowania możesz wyłączyć w panelu: Program partnerski → Powiadomienia e-mail.",
  en: "You can turn off summaries in your dashboard: Partner programme → Email notifications.",
  de: "Zusammenfassungen kannst du im Dashboard abschalten: Partnerprogramm → E-Mail-Benachrichtigungen.",
};

// Statystyki prowizji w przedziale [from, to) — nowe zamowienia i cofniecia.
interface PeriodStats {
  userId: string;
  orders: number;
  units: number;
  earnedCents: number;
  reversed: number;
}

async function periodStats(from: number, to: number): Promise<Map<string, PeriodStats>> {
  await ensureAffiliateTables();
  const rows = await prisma.$queryRaw<{
    userId: string; orders: number | bigint | null; units: number | bigint | null;
    earned: number | bigint | null; reversed: number | bigint | null;
  }[]>`
    SELECT "userId",
      SUM(CASE WHEN "createdAt" >= ${from} AND "createdAt" < ${to} THEN 1 ELSE 0 END) AS orders,
      SUM(CASE WHEN "createdAt" >= ${from} AND "createdAt" < ${to} AND "status" = 'earned' THEN "units" ELSE 0 END) AS units,
      SUM(CASE WHEN "createdAt" >= ${from} AND "createdAt" < ${to} AND "status" = 'earned' THEN "amountCents" ELSE 0 END) AS earned,
      SUM(CASE WHEN "reversedAt" >= ${from} AND "reversedAt" < ${to} THEN 1 ELSE 0 END) AS reversed
    FROM "AffiliateCommission"
    WHERE ("createdAt" >= ${from} AND "createdAt" < ${to}) OR ("reversedAt" >= ${from} AND "reversedAt" < ${to})
    GROUP BY "userId"`;
  const out = new Map<string, PeriodStats>();
  for (const r of rows) {
    out.set(r.userId, {
      userId: r.userId, orders: Number(r.orders ?? 0), units: Number(r.units ?? 0),
      earnedCents: Number(r.earned ?? 0), reversed: Number(r.reversed ?? 0),
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// 1. Pierwsza prowizja
// ---------------------------------------------------------------------------

interface FirstCommissionData { code: string; amountCents: number; holdDays: number }

function firstCommissionContent(l: L, d: FirstCommissionData): Content {
  const amt = money(d.amountCents, l);
  if (l === "pl") return {
    subject: `Gratulacje! Pierwsza sprzedaż z Twojego kodu: ${amt}`,
    preheader: `Ktoś kupił KalkMate z kodem ${d.code}.`,
    eyebrow: EYEBROW.pl,
    title: "Pierwsza prowizja na koncie",
    body: `Ktoś właśnie kupił KalkMate z Twoim kodem **${d.code}**. Twoja prowizja: **${amt}**.

Prowizja przez ${d.holdDays} dni jest „w drodze” (czas na ewentualne zwroty), potem trafia do salda dostępnego. Możesz ją wymienić na tokeny AI (od 10 zł, z bonusem) albo — gdy uzbierasz 100 zł — zlecić wypłatę na konto.

Im więcej sprzedanych sztuk, tym wyższy procent prowizji. Szczegóły i historia są w panelu partnera.`,
    cta: CTA_PANEL.pl,
  };
  if (l === "de") return {
    subject: `Glückwunsch! Erster Verkauf mit deinem Code: ${amt}`,
    preheader: `Jemand hat KalkMate mit dem Code ${d.code} gekauft.`,
    eyebrow: EYEBROW.de,
    title: "Deine erste Provision",
    body: `Gerade hat jemand KalkMate mit deinem Code **${d.code}** gekauft. Deine Provision: **${amt}**.

Die Provision ist ${d.holdDays} Tage „unterwegs“ (Zeit für mögliche Rückgaben) und landet danach in deinem verfügbaren Guthaben. Du kannst sie gegen KI-Tokens tauschen (ab 10 zł, mit Bonus) oder ab 100 zł eine Auszahlung beantragen.

Je mehr Geräte verkauft werden, desto höher dein Provisionssatz. Details und Verlauf findest du im Partner-Dashboard.`,
    cta: CTA_PANEL.de,
  };
  return {
    subject: `Congrats! First sale with your code: ${amt}`,
    preheader: `Someone bought KalkMate with the code ${d.code}.`,
    eyebrow: EYEBROW.en,
    title: "Your first commission",
    body: `Someone has just bought KalkMate with your code **${d.code}**. Your commission: **${amt}**.

For ${d.holdDays} days the commission is "on its way" (time for possible returns), then it moves to your available balance. You can exchange it for AI tokens (from 10 zł, with a bonus) or request a bank payout once you reach 100 zł.

The more units sold, the higher your commission rate. Details and history are in your partner dashboard.`,
    cta: CTA_PANEL.en,
  };
}

export async function runFirstCommission(now = new Date()): Promise<number> {
  const flowId = AFFILIATE_FLOW_IDS.firstCommission;
  const limit = await flowLimit(flowId);
  const since = now.getTime() - FRESH_DAYS * DAY;
  // Pierwsza (najwczesniejsza) niecofnieta prowizja partnera — swieza.
  const rows = await prisma.$queryRaw<{ userId: string; amountCents: number | bigint; firstAt: number | bigint }[]>`
    SELECT c."userId", c."amountCents", c."createdAt" AS "firstAt"
    FROM "AffiliateCommission" c
    WHERE c."status" = 'earned'
      AND c."createdAt" = (SELECT MIN(x."createdAt") FROM "AffiliateCommission" x WHERE x."userId" = c."userId")
      AND c."createdAt" >= ${since}`;
  if (!rows.length) return 0;
  const partners = new Map((await listPartners()).map((p) => [p.userId, p]));
  let sent = 0;
  for (const r of rows) {
    if (sent >= limit) break;
    const p = partners.get(r.userId);
    if (!p || (await alreadyClaimed(flowId, p.userId))) continue;
    const st = await sendTo(flowId, "transactional", p, p.userId, (l) =>
      firstCommissionContent(l, { code: p.code, amountCents: Number(r.amountCents), holdDays: HOLD_DAYS }));
    if (st === "sent") sent++;
  }
  return sent;
}

// ---------------------------------------------------------------------------
// 2. Tygodniowy digest
// ---------------------------------------------------------------------------

interface DigestData {
  code: string;
  period: string; // "2026-W51" / "2026-11"
  orders: number;
  units: number;
  earnedCents: number;
  reversed: number;
  availableCents: number;
  pendingCents: number;
  tier: AffiliateTier;
  totalUnits: number;
}

function statsBody(l: L, d: DigestData): string {
  const next = nextTier(d.totalUnits);
  const tierLine = {
    pl: `- Poziom: **${TIER_NAME.pl[d.tier.key]}** (${d.tier.pct}%)${next ? ` — do poziomu ${TIER_NAME.pl[next.key]} brakuje ${next.minUnits - d.totalUnits} szt.` : ""}`,
    en: `- Tier: **${TIER_NAME.en[d.tier.key]}** (${d.tier.pct}%)${next ? ` — ${next.minUnits - d.totalUnits} more unit(s) to ${TIER_NAME.en[next.key]}` : ""}`,
    de: `- Stufe: **${TIER_NAME.de[d.tier.key]}** (${d.tier.pct}%)${next ? ` — noch ${next.minUnits - d.totalUnits} Stück bis ${TIER_NAME.de[next.key]}` : ""}`,
  }[l];
  if (l === "pl") return `- Zamówienia z Twoim kodem: **${d.orders}** (${d.units} szt.)
- Prowizja naliczona: **${money(d.earnedCents, "pl")}**${d.reversed ? `\n- Cofnięte prowizje (zwroty/anulowania): ${d.reversed}` : ""}
- Saldo dostępne: **${money(d.availableCents, "pl")}**, w drodze: ${money(d.pendingCents, "pl")}
${tierLine}`;
  if (l === "de") return `- Bestellungen mit deinem Code: **${d.orders}** (${d.units} Stück)
- Gutgeschriebene Provision: **${money(d.earnedCents, "de")}**${d.reversed ? `\n- Stornierte Provisionen (Rückgaben/Stornos): ${d.reversed}` : ""}
- Verfügbares Guthaben: **${money(d.availableCents, "de")}**, unterwegs: ${money(d.pendingCents, "de")}
${tierLine}`;
  return `- Orders with your code: **${d.orders}** (${d.units} unit(s))
- Commission earned: **${money(d.earnedCents, "en")}**${d.reversed ? `\n- Reversed commissions (returns/cancellations): ${d.reversed}` : ""}
- Available balance: **${money(d.availableCents, "en")}**, on its way: ${money(d.pendingCents, "en")}
${tierLine}`;
}

function weeklyContent(l: L, d: DigestData): Content {
  const wk = d.period.split("-W")[1] ?? d.period;
  if (l === "pl") return {
    subject: `Twój tydzień w programie partnerskim (tydz. ${wk}): ${money(d.earnedCents, "pl")}`,
    preheader: `Kod ${d.code}: ${d.orders} zamówień w zeszłym tygodniu.`,
    eyebrow: EYEBROW.pl,
    title: "Podsumowanie tygodnia",
    body: `Tak wyglądał zeszły tydzień (${d.period}) dla kodu **${d.code}**:\n\n${statsBody(l, d)}`,
    cta: CTA_PANEL.pl,
    footerNote: SUMMARY_NOTE.pl,
  };
  if (l === "de") return {
    subject: `Deine Partnerwoche (KW ${wk}): ${money(d.earnedCents, "de")}`,
    preheader: `Code ${d.code}: ${d.orders} Bestellungen letzte Woche.`,
    eyebrow: EYEBROW.de,
    title: "Wochenzusammenfassung",
    body: `So lief die letzte Woche (${d.period}) für den Code **${d.code}**:\n\n${statsBody(l, d)}`,
    cta: CTA_PANEL.de,
    footerNote: SUMMARY_NOTE.de,
  };
  return {
    subject: `Your partner week (week ${wk}): ${money(d.earnedCents, "en")}`,
    preheader: `Code ${d.code}: ${d.orders} order(s) last week.`,
    eyebrow: EYEBROW.en,
    title: "Weekly summary",
    body: `Here is last week (${d.period}) for the code **${d.code}**:\n\n${statsBody(l, d)}`,
    cta: CTA_PANEL.en,
    footerNote: SUMMARY_NOTE.en,
  };
}

async function runSummary(
  flowId: string, from: number, to: number, period: string,
  build: (l: L, d: DigestData) => Content,
): Promise<number> {
  const stats = await periodStats(from, to);
  if (!stats.size) return 0;
  const limit = await flowLimit(flowId);
  const optedOut = await summariesOptedOut();
  let sent = 0;
  for (const p of await listPartners()) {
    if (sent >= limit) break;
    const s = stats.get(p.userId);
    if (!s || (s.orders === 0 && s.reversed === 0)) continue; // brak aktywnosci
    if (optedOut.has(p.userId)) continue;
    const refKey = `${p.userId}:${period}`;
    if (await alreadyClaimed(flowId, refKey)) continue;
    const b = await affiliateBalance(p.userId);
    const d: DigestData = {
      code: p.code, period, orders: s.orders, units: s.units, earnedCents: s.earnedCents, reversed: s.reversed,
      availableCents: b.availableCents, pendingCents: b.pendingCents, tier: tierForUnits(b.units), totalUnits: b.units,
    };
    const st = await sendTo(flowId, "transactional", p, refKey, (l) => build(l, d));
    if (st === "sent") sent++;
  }
  return sent;
}

export async function runWeeklyDigest(now = new Date()): Promise<number> {
  const w = warsawDate(now);
  if (w.dow !== 1) return 0; // tylko w poniedzialek
  const today = Date.UTC(w.y, w.m - 1, w.d);
  const from = today - 7 * DAY;
  return runSummary(AFFILIATE_FLOW_IDS.weeklyDigest, from, today, isoWeek(from), weeklyContent);
}

// ---------------------------------------------------------------------------
// 3. Awans na wyzszy poziom
// ---------------------------------------------------------------------------

interface TierUpData { code: string; tier: AffiliateTier; totalUnits: number }

function tierUpContent(l: L, d: TierUpData): Content {
  const next = nextTier(d.totalUnits);
  const name = TIER_NAME[l][d.tier.key];
  if (l === "pl") return {
    subject: `Awans! Poziom ${name} — prowizja ${d.tier.pct}%`,
    preheader: `Sprzedałeś już ${d.totalUnits} szt. z kodem ${d.code}.`,
    eyebrow: EYEBROW.pl,
    title: `Poziom ${name}: ${d.tier.pct}% prowizji`,
    body: `Z kodem **${d.code}** sprzedało się już **${d.totalUnits} szt.** — wskakujesz na poziom **${name}**. Od kolejnego zamówienia Twoja prowizja wynosi **${d.tier.pct}%**.${next ? `\n\nNastępny poziom: **${TIER_NAME.pl[next.key]}** (${next.pct}%) — brakuje ${next.minUnits - d.totalUnits} szt.` : "\n\nTo najwyższy poziom programu. Dziękujemy!"}`,
    cta: CTA_PANEL.pl,
  };
  if (l === "de") return {
    subject: `Aufgestiegen! Stufe ${name} — ${d.tier.pct}% Provision`,
    preheader: `Schon ${d.totalUnits} Stück mit dem Code ${d.code} verkauft.`,
    eyebrow: EYEBROW.de,
    title: `Stufe ${name}: ${d.tier.pct}% Provision`,
    body: `Mit dem Code **${d.code}** wurden bereits **${d.totalUnits} Stück** verkauft — du steigst auf die Stufe **${name}** auf. Ab der nächsten Bestellung beträgt deine Provision **${d.tier.pct}%**.${next ? `\n\nNächste Stufe: **${TIER_NAME.de[next.key]}** (${next.pct}%) — noch ${next.minUnits - d.totalUnits} Stück.` : "\n\nDas ist die höchste Stufe des Programms. Danke!"}`,
    cta: CTA_PANEL.de,
  };
  return {
    subject: `Level up! ${name} tier — ${d.tier.pct}% commission`,
    preheader: `${d.totalUnits} units sold with the code ${d.code}.`,
    eyebrow: EYEBROW.en,
    title: `${name} tier: ${d.tier.pct}% commission`,
    body: `**${d.totalUnits} units** have been sold with your code **${d.code}** — you've reached the **${name}** tier. From the next order your commission is **${d.tier.pct}%**.${next ? `\n\nNext tier: **${TIER_NAME.en[next.key]}** (${next.pct}%) — ${next.minUnits - d.totalUnits} unit(s) to go.` : "\n\nThat's the top tier of the programme. Thank you!"}`,
    cta: CTA_PANEL.en,
  };
}

export async function runTierUp(now = new Date()): Promise<number> {
  if (AFFILIATE_TIERS.length < 2) return 0; // program bez progow
  const flowId = AFFILIATE_FLOW_IDS.tierUp;
  const limit = await flowLimit(flowId);
  const since = now.getTime() - FRESH_DAYS * DAY;
  // Sztuki teraz vs. sztuki bez prowizji z ostatnich FRESH_DAYS dni — awans
  // tylko gdy prog przekroczyly swieze zamowienia.
  const rows = await prisma.$queryRaw<{ userId: string; total: number | bigint | null; before: number | bigint | null }[]>`
    SELECT "userId", SUM("units") AS total,
      SUM(CASE WHEN "createdAt" < ${since} THEN "units" ELSE 0 END) AS before
    FROM "AffiliateCommission" WHERE "status" = 'earned'
    GROUP BY "userId"
    HAVING MAX("createdAt") >= ${since}`;
  if (!rows.length) return 0;
  const partners = new Map((await listPartners()).map((p) => [p.userId, p]));
  let sent = 0;
  for (const r of rows) {
    if (sent >= limit) break;
    const total = Number(r.total ?? 0);
    const tier = tierForUnits(total);
    const prev = tierForUnits(Number(r.before ?? 0));
    if (tier.key === "start" || tier.minUnits <= prev.minUnits) continue;
    const p = partners.get(r.userId);
    if (!p) continue;
    const refKey = `${p.userId}:tier:${tier.key}`;
    if (await alreadyClaimed(flowId, refKey)) continue;
    const st = await sendTo(flowId, "transactional", p, refKey, (l) => tierUpContent(l, { code: p.code, tier, totalUnits: total }));
    if (st === "sent") sent++;
  }
  return sent;
}

// ---------------------------------------------------------------------------
// 4. Przypomnienie o wyplacie
// ---------------------------------------------------------------------------

interface PayoutData { availableCents: number; minCents: number }

function payoutContent(l: L, d: PayoutData): Content {
  const amt = money(d.availableCents, l);
  const min = money(d.minCents, l);
  if (l === "pl") return {
    subject: `Masz ${amt} do odebrania z programu partnerskiego`,
    preheader: "Możesz zlecić wypłatę albo wymienić saldo na tokeny AI.",
    eyebrow: EYEBROW.pl,
    title: `${amt} czeka na odbiór`,
    body: `Twoje dostępne saldo w programie partnerskim to **${amt}** — więcej niż minimalna kwota wypłaty (${min}).

Masz dwie opcje:
- **wypłata na konto** — podaj IBAN i imię i nazwisko właściciela konta (tylko osoby pełnoletnie), przelew robimy ręcznie;
- **wymiana na tokeny AI** — od razu, z bonusem względem zakupu.

Saldo nie przepada — to tylko przypomnienie.`,
    cta: CTA_PANEL.pl,
  };
  if (l === "de") return {
    subject: `${amt} aus dem Partnerprogramm warten auf dich`,
    preheader: "Du kannst eine Auszahlung beantragen oder das Guthaben gegen KI-Tokens tauschen.",
    eyebrow: EYEBROW.de,
    title: `${amt} zum Abholen`,
    body: `Dein verfügbares Guthaben im Partnerprogramm beträgt **${amt}** — mehr als der Mindestbetrag für eine Auszahlung (${min}).

Zwei Möglichkeiten:
- **Auszahlung aufs Konto** — IBAN und Name des Kontoinhabers angeben (nur Volljährige), wir überweisen manuell;
- **Tausch gegen KI-Tokens** — sofort, mit Bonus gegenüber dem Kauf.

Das Guthaben verfällt nicht — das ist nur eine Erinnerung.`,
    cta: CTA_PANEL.de,
  };
  return {
    subject: `You have ${amt} to collect from the partner programme`,
    preheader: "Request a payout or exchange your balance for AI tokens.",
    eyebrow: EYEBROW.en,
    title: `${amt} ready to collect`,
    body: `Your available partner balance is **${amt}** — more than the minimum payout amount (${min}).

Two options:
- **bank payout** — enter the IBAN and the account holder's name (adults only); we make the transfer manually;
- **exchange for AI tokens** — instant, with a bonus compared to buying them.

Your balance doesn't expire — this is just a reminder.`,
    cta: CTA_PANEL.en,
  };
}

export async function runPayoutReminder(now = new Date()): Promise<number> {
  const flowId = AFFILIATE_FLOW_IDS.payoutReminder;
  const limit = await flowLimit(flowId);
  const w = warsawDate(now);
  const month = ym(w.y, w.m);
  await ensureAffiliateTables();
  // Partnerzy z otwartym zleceniem wyplaty — pomijamy.
  const open = await prisma.$queryRaw<{ userId: string }[]>`
    SELECT DISTINCT "userId" FROM "AffiliatePayout" WHERE "kind" = 'cash' AND "status" = 'requested'`;
  const openSet = new Set(open.map((r) => r.userId));
  let sent = 0;
  for (const p of await listPartners()) {
    if (sent >= limit) break;
    if (openSet.has(p.userId)) continue;
    const refKey = `${p.userId}:${month}`;
    if (await alreadyClaimed(flowId, refKey)) continue;
    const b = await affiliateBalance(p.userId);
    if (b.availableCents < MIN_CASH_PAYOUT_CENTS) continue;
    if (await sentWithin(flowId, p.userId, 30, now.getTime())) continue; // max raz na 30 dni
    const st = await sendTo(flowId, "transactional", p, refKey, (l) =>
      payoutContent(l, { availableCents: b.availableCents, minCents: MIN_CASH_PAYOUT_CENTS }));
    if (st === "sent") sent++;
  }
  return sent;
}

// ---------------------------------------------------------------------------
// 5. Uspiony partner — porady (marketing, wymaga zgody)
// ---------------------------------------------------------------------------

const DORMANT_DAYS = 60;
const DORMANT_REPEAT_DAYS = 90;

function dormantContent(l: L, d: { code: string }): Content {
  if (l === "pl") return {
    subject: `Kilka pomysłów, jak promować kod ${d.code}`,
    preheader: "Co działa u innych partnerów KalkMate — przed próbnymi maturami.",
    eyebrow: EYEBROW.pl,
    title: "Jak promować swój kod",
    body: `Twój kod **${d.code}** od jakiegoś czasu odpoczywa. Oto, co sprawdza się u innych partnerów:

## Krótkie wideo
- TikTok / Reels / Shorts: 15–30 s, jak KalkMate rozwiązuje zadanie maturalne ze zdjęcia — pokaż ekran, nie reklamę.
- Kod w opisie i na ostatniej klatce, plus info, że daje rabat dla kupującego.

## Tam, gdzie są maturzyści
- Grupy maturalne na Facebooku i Discordzie, klasowe czaty — zapytaj moderatorów, czy można.
- Stories przed próbnymi maturami i przed majem — wtedy uczniowie szukają pomocy.

## Szczerze i zgodnie z zasadami
- Oznacz współpracę (#reklama / #współpraca) — tego wymagają przepisy i platformy.
- Nie pisz, że urządzenie wolno używać na egzaminie — nie wolno.

Statystyki i swój kod znajdziesz w panelu partnera.`,
    cta: CTA_PANEL.pl,
  };
  if (l === "de") return {
    subject: `Ein paar Ideen, wie du den Code ${d.code} bewerben kannst`,
    preheader: "Was bei anderen KalkMate-Partnern funktioniert.",
    eyebrow: EYEBROW.de,
    title: "So bewirbst du deinen Code",
    body: `Dein Code **${d.code}** ruht seit einer Weile. Das funktioniert bei anderen Partnern:

## Kurze Videos
- TikTok / Reels / Shorts: 15–30 s, wie KalkMate eine Prüfungsaufgabe vom Foto löst — zeig den Bildschirm, keine Werbung.
- Code in die Beschreibung und auf das letzte Bild, mit dem Hinweis auf den Rabatt für Käufer.

## Dort, wo Abiturienten sind
- Abi-Gruppen auf Facebook und Discord, Klassenchats — frag vorher die Moderatoren.
- Stories vor Probeklausuren und Prüfungen — dann suchen Schüler Hilfe.

## Ehrlich und regelkonform
- Kennzeichne die Kooperation (#Werbung / #Anzeige) — das verlangen Gesetz und Plattformen.
- Schreib nicht, dass das Gerät in Prüfungen erlaubt ist — ist es nicht.

Statistiken und deinen Code findest du im Partner-Dashboard.`,
    cta: CTA_PANEL.de,
  };
  return {
    subject: `A few ideas for promoting your code ${d.code}`,
    preheader: "What works for other KalkMate partners.",
    eyebrow: EYEBROW.en,
    title: "How to promote your code",
    body: `Your code **${d.code}** has been resting for a while. Here's what works for other partners:

## Short videos
- TikTok / Reels / Shorts: 15–30 s showing KalkMate solving an exam problem from a photo — show the screen, not an ad.
- Put the code in the description and on the last frame, and mention it gives buyers a discount.

## Where exam students are
- Exam-prep groups on Facebook and Discord, class chats — ask the moderators first.
- Stories before mock exams and before the real ones — that's when students look for help.

## Honest and within the rules
- Mark the collaboration (#ad / #sponsored) — laws and platforms require it.
- Don't claim the device is allowed in exams — it isn't.

Your stats and code are in the partner dashboard.`,
    cta: CTA_PANEL.en,
  };
}

export async function runDormantTips(now = new Date()): Promise<number> {
  const flowId = AFFILIATE_FLOW_IDS.dormant;
  const limit = await flowLimit(flowId);
  const t = now.getTime();
  const cutoff = t - DORMANT_DAYS * DAY;
  await ensureAffiliateTables();
  const recent = await prisma.$queryRaw<{ userId: string }[]>`
    SELECT DISTINCT "userId" FROM "AffiliateCommission" WHERE "createdAt" >= ${cutoff}`;
  const recentSet = new Set(recent.map((r) => r.userId));
  const w = warsawDate(now);
  const day = `${ym(w.y, w.m)}-${String(w.d).padStart(2, "0")}`;
  let sent = 0;
  for (const p of await listPartners()) {
    if (sent >= limit) break;
    // Aktywny kod zalozony >= 60 dni temu (wiec ewentualna wczesniejsza
    // sprzedaz tez byla) i zadnej prowizji w ostatnich 60 dniach.
    if (!p.active || p.createdAt > cutoff || recentSet.has(p.userId)) continue;
    if (await sentWithin(flowId, p.userId, DORMANT_REPEAT_DAYS, t)) continue;
    const st = await sendTo(flowId, "marketing", p, `${p.userId}:${day}`, (l) => dormantContent(l, { code: p.code }));
    if (st === "sent") sent++;
  }
  return sent;
}

// ---------------------------------------------------------------------------
// 6. Podsumowanie miesiaca
// ---------------------------------------------------------------------------

const MONTH_NAME: Record<L, string[]> = {
  pl: ["styczeń", "luty", "marzec", "kwiecień", "maj", "czerwiec", "lipiec", "sierpień", "wrzesień", "październik", "listopad", "grudzień"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  de: ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"],
};

function monthLabel(l: L, period: string): string {
  const [y, m] = period.split("-").map(Number);
  return `${MONTH_NAME[l][(m || 1) - 1]} ${y}`;
}

function monthlyContent(l: L, d: DigestData): Content {
  const mon = monthLabel(l, d.period);
  if (l === "pl") return {
    subject: `Program partnerski — podsumowanie: ${mon}`,
    preheader: `Kod ${d.code}: ${d.orders} zamówień, ${money(d.earnedCents, "pl")} prowizji.`,
    eyebrow: EYEBROW.pl,
    title: `Twój ${mon}`,
    body: `Podsumowanie miesiąca (${mon}) dla kodu **${d.code}**:\n\n${statsBody(l, d)}`,
    cta: CTA_PANEL.pl,
    footerNote: SUMMARY_NOTE.pl,
  };
  if (l === "de") return {
    subject: `Partnerprogramm — Zusammenfassung: ${mon}`,
    preheader: `Code ${d.code}: ${d.orders} Bestellungen, ${money(d.earnedCents, "de")} Provision.`,
    eyebrow: EYEBROW.de,
    title: `Dein ${mon}`,
    body: `Monatszusammenfassung (${mon}) für den Code **${d.code}**:\n\n${statsBody(l, d)}`,
    cta: CTA_PANEL.de,
    footerNote: SUMMARY_NOTE.de,
  };
  return {
    subject: `Partner programme — summary: ${mon}`,
    preheader: `Code ${d.code}: ${d.orders} order(s), ${money(d.earnedCents, "en")} commission.`,
    eyebrow: EYEBROW.en,
    title: `Your ${mon}`,
    body: `Monthly summary (${mon}) for the code **${d.code}**:\n\n${statsBody(l, d)}`,
    cta: CTA_PANEL.en,
    footerNote: SUMMARY_NOTE.en,
  };
}

export async function runMonthlySummary(now = new Date()): Promise<number> {
  const w = warsawDate(now);
  if (w.d > 3) return 0; // 1.-3. dzien miesiaca
  const from = Date.UTC(w.y, w.m - 2, 1);
  const to = Date.UTC(w.y, w.m - 1, 1);
  const prev = new Date(from);
  return runSummary(AFFILIATE_FLOW_IDS.monthly, from, to, ym(prev.getUTCFullYear(), prev.getUTCMonth() + 1), monthlyContent);
}

// ---------------------------------------------------------------------------
// Rejestracja
// ---------------------------------------------------------------------------

const SAMPLE_DIGEST: DigestData = {
  code: "MATURA26", period: "2026-W50", orders: 3, units: 3, earnedCents: 5367, reversed: 0,
  availableCents: 12450, pendingCents: 5367, tier: tierForUnits(12), totalUnits: 12,
};

registerFlow({
  id: AFFILIATE_FLOW_IDS.firstCommission,
  name: "Partner: pierwsza prowizja",
  description: "Gratulacje po pierwszej sprzedaży z kodu partnera (kwota prowizji, jak działa saldo). Raz na partnera; tylko prowizje z ostatnich 14 dni.",
  category: "transactional",
  defaultEnabled: true,
  run: () => runFirstCommission(),
  preview: (locale) => previewOf(AFFILIATE_FLOW_IDS.firstCommission, "transactional", locale, (l) =>
    firstCommissionContent(l, { code: "MATURA26", amountCents: 1789, holdDays: HOLD_DAYS })),
});

registerFlow({
  id: AFFILIATE_FLOW_IDS.weeklyDigest,
  name: "Partner: tygodniowe podsumowanie",
  description: "W poniedziałek: zamówienia, prowizja i saldo z poprzedniego tygodnia — tylko gdy była aktywność i partner nie wyłączył podsumowań w panelu.",
  category: "transactional",
  defaultEnabled: true,
  run: () => runWeeklyDigest(),
  preview: (locale) => previewOf(AFFILIATE_FLOW_IDS.weeklyDigest, "transactional", locale, (l) => weeklyContent(l, SAMPLE_DIGEST)),
});

registerFlow({
  id: AFFILIATE_FLOW_IDS.tierUp,
  name: "Partner: awans na wyższy poziom",
  description: "Gdy świeże zamówienia przenoszą partnera na wyższy próg prowizji (Brąz/Srebro/Złoto/Diament). Raz na poziom.",
  category: "transactional",
  defaultEnabled: true,
  run: () => runTierUp(),
  preview: (locale) => previewOf(AFFILIATE_FLOW_IDS.tierUp, "transactional", locale, (l) =>
    tierUpContent(l, { code: "MATURA26", tier: tierForUnits(10), totalUnits: 10 })),
});

registerFlow({
  id: AFFILIATE_FLOW_IDS.payoutReminder,
  name: "Partner: saldo do wypłaty",
  description: "Dostępne saldo ≥ minimalnej kwoty wypłaty, a partner nie ma zleconej wypłaty. Maks. raz na 30 dni.",
  category: "transactional",
  defaultEnabled: true,
  run: () => runPayoutReminder(),
  preview: (locale) => previewOf(AFFILIATE_FLOW_IDS.payoutReminder, "transactional", locale, (l) =>
    payoutContent(l, { availableCents: 15420, minCents: MIN_CASH_PAYOUT_CENTS })),
});

registerFlow({
  id: AFFILIATE_FLOW_IDS.dormant,
  name: "Partner: porady dla uśpionych",
  description: "60 dni bez sprzedaży (kod założony ≥60 dni temu): porady jak promować kod. Raz na 90 dni; wymaga zgody marketingowej.",
  category: "marketing",
  defaultEnabled: true,
  run: () => runDormantTips(),
  preview: (locale) => previewOf(AFFILIATE_FLOW_IDS.dormant, "marketing", locale, (l) => dormantContent(l, { code: "MATURA26" })),
});

registerFlow({
  id: AFFILIATE_FLOW_IDS.monthly,
  name: "Partner: podsumowanie miesiąca",
  description: "1.–3. dnia miesiąca: wyniki poprzedniego miesiąca dla partnerów z aktywnością (respektuje wyłączenie podsumowań w panelu).",
  category: "transactional",
  defaultEnabled: true,
  run: () => runMonthlySummary(),
  preview: (locale) => previewOf(AFFILIATE_FLOW_IDS.monthly, "transactional", locale, (l) =>
    monthlyContent(l, { ...SAMPLE_DIGEST, period: "2026-11", orders: 7, units: 8, earnedCents: 14210 })),
});
