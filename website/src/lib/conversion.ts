// Raport konwersji dla /api/admin/conversion — agreguje anonimowe zdarzenia
// lejka (lib/funnel.ts, tabela FunnelEvent) i oplacone zamowienia (Order +
// OrderAttribution). Opis pol: docs/analityka-konwersji.md.
//
// Uwaga metodologiczna: zdarzenia nie maja identyfikatora osoby (to celowe),
// wiec "konwersja kroku" = licznik kroku / licznik poprzedniego kroku w tym
// samym okresie, a nie sledzenie jednej osoby. Przy malej probie albo
// zamowieniach z innych sciezek (np. /koszyk, reczne) wartosc moze przekroczyc 100%.

import { prisma } from "@/lib/db";
import { Prisma } from "@prisma/client";
import { warsawDay, warsawDayKeyFromNumber, warsawDayNumberSql, warsawDayStartMs } from "@/app/api/admin/_lib/stats";
import { paidOrdersWithAttribution } from "@/lib/attribution";
import { ensureFunnelTable, lastDaysRange, normCampaign, normMedium } from "@/lib/funnel";

export const CONVERSION_PERIODS = [7, 30, 90] as const;

export const STEP_KEYS = ["landing_view", "view_buy", "form_open", "form_submit", "payment_start", "paid"] as const;
export type StepKey = (typeof STEP_KEYS)[number];
const STEP_LABELS: Record<StepKey, string> = {
  landing_view: "Wejście na landing",
  view_buy: "Sekcja zakupu w widoku",
  form_open: "Otwarte okno zamówienia",
  form_submit: "Formularz wysłany (poprawny)",
  payment_start: "Start płatności",
  paid: "Opłacone zamówienie",
};
type StepCounts = Record<StepKey, number>;
const zero = (): StepCounts => ({ landing_view: 0, view_buy: 0, form_open: 0, form_submit: 0, payment_start: 0, paid: 0 });

const DETAIL_EVENTS = [
  "scroll_depth", "section_view", "cta_click", "faq_open", "plan_interact", "coupon_result",
  "checkout_error", "checkout_close", "view_buy", "form_open", "form_submit",
] as const;

const pct = (a: number, b: number): number | null => (b > 0 ? Math.round((a / b) * 1000) / 10 : null); // 1 miejsce po przecinku
const delta = (cur: number, prev: number): number | null => (prev > 0 ? Math.round(((cur - prev) / prev) * 1000) / 10 : null);
const dayStr = (ms: number) => warsawDay(ms);

type Row = Record<string, string | number | bigint | null>;
const num = (v: unknown) => Number(v ?? 0);

interface PaidOrder {
  ms: number; createdMs: number; channel: string; campaign: string | null; medium: string | null;
  amount: number; currency: string;
}

// Oplacone zamowienia z okresu [fromMs, toMs) (jak w funnelStats: bez anulowanych)
// + zrodlo z OrderAttribution (last-touch; brak -> "unknown").
async function paidOrders(fromMs: number, toMs: number): Promise<PaidOrder[]> {
  const from = new Date(fromMs);
  const to = new Date(toMs);
  const orders = await prisma.order.findMany({
    where: {
      status: "paid",
      NOT: { fulfillmentStatus: "cancelled" },
      OR: [{ paidAt: { gte: from, lt: to } }, { paidAt: null, createdAt: { gte: from, lt: to } }],
    },
    select: { id: true, paidAt: true, createdAt: true, amount: true, currency: true },
  });
  const attr = new Map<string, { channel: string | null; campaign: string | null; medium: string | null }>();
  if (orders.length) {
    try {
      for (const a of await paidOrdersWithAttribution(fromMs)) {
        attr.set(a.id, { channel: a.lastChannel || a.firstChannel, campaign: a.lastCampaign, medium: null });
      }
      // utm_medium (flow mailowe vs kampanie) — paidOrdersWithAttribution go nie zwraca.
      const med = await prisma.$queryRaw<{ orderId: string; m: string | null }[]>`
        SELECT a."orderId", a."lastMedium" AS m FROM "OrderAttribution" a
        JOIN "Order" o ON o.id = a."orderId"
        WHERE o.status = 'paid' AND a."lastMedium" IS NOT NULL`;
      for (const r of med) {
        const a = attr.get(r.orderId);
        if (a) a.medium = r.m ? normMedium(r.m) : null;
      }
    } catch (e) {
      console.error("[conversion] attribution read failed:", e);
    }
  }
  return orders.map((o) => {
    const a = attr.get(o.id);
    return {
      ms: (o.paidAt ?? o.createdAt).getTime(),
      createdMs: o.createdAt.getTime(),
      channel: a?.channel || "unknown",
      campaign: a?.campaign ? normCampaign(a.campaign) : null,
      medium: a?.medium ?? null,
      amount: o.amount,
      currency: (o.currency || "pln").toLowerCase(),
    };
  });
}

async function stepTotals(fromMs: number, toMs: number): Promise<StepCounts> {
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT "event", COUNT(*) AS n FROM "FunnelEvent"
    WHERE "createdAt" >= ${fromMs} AND "createdAt" < ${toMs}
      AND "event" IN ('landing_view', 'view_buy', 'form_open', 'form_submit', 'payment_start')
    GROUP BY "event"`;
  const t = zero();
  for (const r of rows) t[r.event as StepKey] = num(r.n);
  return t;
}

function stepList(cur: StepCounts, prev: StepCounts) {
  return STEP_KEYS.map((key, i) => {
    const before = i > 0 ? STEP_KEYS[i - 1] : null;
    return {
      key,
      label: STEP_LABELS[key],
      count: cur[key],
      prev: prev[key],
      deltaPct: delta(cur[key], prev[key]),
      // % z poprzedniego kroku, ten sam okres i okres porownawczy
      rateFromPrev: before ? pct(cur[key], cur[before]) : null,
      prevRateFromPrev: before ? pct(prev[key], prev[before]) : null,
    };
  });
}

function rates(c: StepCounts, withPaid: boolean) {
  return {
    viewToOpen: pct(c.form_open, c.view_buy),
    openToSubmit: pct(c.form_submit, c.form_open),
    submitToPayment: pct(c.payment_start, c.form_submit),
    landingToPayment: pct(c.payment_start, c.landing_view),
    landingToPaid: withPaid ? pct(c.paid, c.landing_view) : null,
  };
}

function breakdown(map: Map<string, StepCounts>, withPaid: boolean, limit = 50) {
  return [...map.entries()]
    .map(([key, c]) => ({ key, ...c, rates: rates(c, withPaid) }))
    .sort((a, b) => b.landing_view - a.landing_view || b.form_open - a.form_open)
    .slice(0, limit);
}

function ranking(map: Map<string, number>, denom: number, denomName: string, limit = 50) {
  return [...map.entries()]
    .map(([key, count]) => ({ key, count, [denomName]: pct(count, denom) }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

const TTP_BUCKETS: [string, number][] = [["lt5m", 5 * 60e3], ["5-30m", 30 * 60e3], ["30m-2h", 2 * 3600e3], ["2-24h", 24 * 3600e3]];
function ttpBucket(ms: number): string {
  for (const [k, max] of TTP_BUCKETS) if (ms < max) return k;
  return "gt24h";
}
const TTP_ORDER = ["lt5m", "5-30m", "30m-2h", "2-24h", "gt24h"];
const TIME_ORDER = ["lt10s", "10-30s", "30-60s", "1-3m", "3-10m", "gt10m"];

// --- Start platnosci i oplacone wg zrodla (kanal / kampania / flow mailowy) ---
// Wiersz = kampania (utm_campaign) albo — bez kampanii — kanal. kind:
// "flow" = automatyczne maile (utm_medium=flow, lib/mailing), "campaign" =
// pozostale kampanie UTM, "channel" = wejscia bez kampanii. Przychod w
// groszach/centach per waluta (bez przeliczania kursow).
export interface PaymentSourceRow {
  key: string;
  kind: "flow" | "campaign" | "channel";
  channel: string;
  paymentStart: number;
  paymentStartP24: number;
  paymentStartStripe: number;
  paid: number;
  revenuePln: number;
  revenueEur: number;
  startToPaid: number | null;
}

export function paymentsBySource(starts: Row[], paid: PaidOrder[], limit = 30): PaymentSourceRow[] {
  const map = new Map<string, PaymentSourceRow>();
  const get = (channel: string | null, campaign: string | null, medium: string | null) => {
    const kind: PaymentSourceRow["kind"] = campaign ? (medium === "flow" ? "flow" : "campaign") : "channel";
    const key = campaign || channel || "unknown";
    const id = `${kind}:${key}`;
    let r = map.get(id);
    if (!r) {
      r = { key, kind, channel: channel || "unknown", paymentStart: 0, paymentStartP24: 0, paymentStartStripe: 0, paid: 0, revenuePln: 0, revenueEur: 0, startToPaid: null };
      map.set(id, r);
    }
    return r;
  };
  for (const s of starts) {
    const r = get(s.channel as string | null, s.campaign as string | null, s.medium as string | null);
    const n = num(s.n);
    r.paymentStart += n;
    if (s.provider === "p24") r.paymentStartP24 += n;
    else if (s.provider === "stripe") r.paymentStartStripe += n;
  }
  for (const o of paid) {
    const r = get(o.channel === "unknown" ? null : o.channel, o.campaign, o.medium);
    r.paid++;
    if (o.currency === "eur") r.revenueEur += o.amount;
    else r.revenuePln += o.amount;
  }
  return [...map.values()]
    .map((r) => ({ ...r, startToPaid: pct(r.paid, r.paymentStart) }))
    .sort((a, b) => b.paid - a.paid || b.paymentStart - a.paymentStart || a.key.localeCompare(b.key))
    .slice(0, limit);
}

export async function conversionReport(daysRaw: number, now: number = Date.now()) {
  const days = (CONVERSION_PERIODS as readonly number[]).includes(daysRaw) ? daysRaw : 30;
  const { fromMs, toMs } = lastDaysRange(days, now);
  await ensureFunnelTable(); // kolumna "medium" (ALTER) na starej bazie
  // Okres porownawczy: tyle samo dni kalendarzowych bezposrednio przed biezacym.
  const [y, m, d] = warsawDay(fromMs).split("-").map(Number);
  const prevFromMs = warsawDayStartMs(new Date(Date.UTC(y, m - 1, d) - days * 86_400_000).toISOString().slice(0, 10));
  const prevToMs = fromMs;

  const range = { fromMs, toMs };
  // Dzien warszawski liczony w SQL (perf 2026-12; wczesniej grupy godzinowe do JS).
  const evDayExpr = Prisma.raw(warsawDayNumberSql(`"createdAt"`, fromMs, toMs));
  const [evDays, evDevice, evLang, evChannel, evCampaign, evDetail, evPayStart, prevTotals, paidCur, paidPrev] = await Promise.all([
    prisma.$queryRaw<Row[]>`
      SELECT "event", ${evDayExpr} AS d, COUNT(*) AS n FROM "FunnelEvent"
      WHERE "createdAt" >= ${fromMs} AND "createdAt" < ${toMs}
        AND "event" IN ('landing_view', 'view_buy', 'form_open', 'form_submit', 'payment_start')
      GROUP BY "event", d`,
    prisma.$queryRaw<Row[]>`
      SELECT "event", "device", COUNT(*) AS n FROM "FunnelEvent"
      WHERE "createdAt" >= ${fromMs} AND "createdAt" < ${toMs}
        AND "event" IN ('landing_view', 'view_buy', 'form_open', 'form_submit', 'payment_start')
      GROUP BY "event", "device"`,
    prisma.$queryRaw<Row[]>`
      SELECT "event", "lang", COUNT(*) AS n FROM "FunnelEvent"
      WHERE "createdAt" >= ${fromMs} AND "createdAt" < ${toMs}
        AND "event" IN ('landing_view', 'view_buy', 'form_open', 'form_submit', 'payment_start')
      GROUP BY "event", "lang"`,
    prisma.$queryRaw<Row[]>`
      SELECT "event", "channel", COUNT(*) AS n FROM "FunnelEvent"
      WHERE "createdAt" >= ${fromMs} AND "createdAt" < ${toMs}
        AND "event" IN ('landing_view', 'view_buy', 'form_open', 'form_submit', 'payment_start')
      GROUP BY "event", "channel"`,
    prisma.$queryRaw<Row[]>`
      SELECT "event", "campaign", COUNT(*) AS n FROM "FunnelEvent"
      WHERE "createdAt" >= ${fromMs} AND "createdAt" < ${toMs} AND "campaign" IS NOT NULL
        AND "event" IN ('landing_view', 'view_buy', 'form_open', 'form_submit', 'payment_start')
      GROUP BY "event", "campaign"`,
    prisma.$queryRaw<Row[]>`
      SELECT "event", "detail", COUNT(*) AS n FROM "FunnelEvent"
      WHERE "createdAt" >= ${fromMs} AND "createdAt" < ${toMs} AND "detail" IS NOT NULL
        AND "event" IN ('scroll_depth', 'section_view', 'cta_click', 'faq_open', 'plan_interact', 'coupon_result',
                        'checkout_error', 'checkout_close', 'view_buy', 'form_open', 'form_submit')
      GROUP BY "event", "detail"`,
    prisma.$queryRaw<Row[]>`
      SELECT "channel", "campaign", "medium", "provider", COUNT(*) AS n FROM "FunnelEvent"
      WHERE "createdAt" >= ${fromMs} AND "createdAt" < ${toMs} AND "event" = 'payment_start'
      GROUP BY "channel", "campaign", "medium", "provider"`,
    stepTotals(prevFromMs, prevToMs),
    paidOrders(fromMs, toMs),
    paidOrders(prevFromMs, prevToMs),
  ]);

  // --- sumy, dzienna seria
  const totals = zero();
  const dayKeys: string[] = [];
  for (let t = fromMs, i = 0; i < 400; i++) {
    const k = dayStr(t);
    if (!dayKeys.includes(k)) dayKeys.push(k);
    if (k >= dayStr(Math.max(fromMs, toMs - 1))) break;
    t += 86_400_000;
  }
  const daily: Record<string, StepCounts> = {};
  for (const k of dayKeys) daily[k] = zero();
  for (const r of evDays) {
    const k = r.event as StepKey;
    const n = num(r.n);
    totals[k] += n;
    const day = warsawDayKeyFromNumber(num(r.d));
    if (daily[day]) daily[day][k] += n;
  }
  for (const o of paidCur) {
    totals.paid++;
    const day = dayStr(o.ms);
    if (daily[day]) daily[day].paid++;
  }
  const prev: StepCounts = { ...prevTotals, paid: paidPrev.length };

  // --- podzialy
  const group = (rows: Row[], col: string, norm: (v: string | null) => string) => {
    const map = new Map<string, StepCounts>();
    for (const r of rows) {
      const k = norm(r[col] as string | null);
      const c = map.get(k) ?? zero();
      c[r.event as StepKey] += num(r.n);
      map.set(k, c);
    }
    return map;
  };
  const byDevice = group(evDevice, "device", (v) => (v === "mobile" || v === "desktop" ? v : "unknown"));
  const byLang = group(evLang, "lang", (v) => v || "?");
  const byChannel = group(evChannel, "channel", (v) => v || "unknown");
  for (const o of paidCur) {
    const c = byChannel.get(o.channel) ?? zero();
    c.paid++;
    byChannel.set(o.channel, c);
  }
  const byCampaign = group(evCampaign, "campaign", (v) => v || "?");
  for (const o of paidCur) {
    if (!o.campaign) continue;
    const c = byCampaign.get(o.campaign) ?? zero();
    c.paid++;
    byCampaign.set(o.campaign, c);
  }

  // --- rozkłady "detail"
  const det = new Map<string, Map<string, number>>();
  for (const e of DETAIL_EVENTS) det.set(e, new Map());
  for (const r of evDetail) det.get(r.event as string)?.set(r.detail as string, num(r.n));
  const landing = totals.landing_view;
  const orderOf = (order: string[]) => (a: { key: string }, b: { key: string }) => order.indexOf(a.key) - order.indexOf(b.key);
  const sumMap = (mp: Map<string, number>) => [...mp.values()].reduce((s, v) => s + v, 0);

  const scroll = ["25", "50", "75", "100"].map((k) => ({ key: k, count: det.get("scroll_depth")!.get(k) ?? 0, pctOfLanding: pct(det.get("scroll_depth")!.get(k) ?? 0, landing) }));
  const sectionOrder = ["jak-dziala", "przedmioty", "hardware", "galeria", "opinie", "wypozyczenie", "faq"];
  const sections = sectionOrder.map((k) => ({ key: k, count: det.get("section_view")!.get(k) ?? 0, pctOfLanding: pct(det.get("section_view")!.get(k) ?? 0, landing) }));
  const cta = ranking(det.get("cta_click")!, landing, "pctOfLanding");
  // sticky_click ma wlasne zdarzenie — doklejamy do rankingu CTA.
  const stickyRow = await prisma.$queryRaw<Row[]>`
    SELECT COUNT(*) AS n FROM "FunnelEvent" WHERE "event" = 'sticky_click' AND "createdAt" >= ${fromMs} AND "createdAt" < ${toMs}`;
  const sticky = num(stickyRow[0]?.n);
  if (sticky > 0) cta.push({ key: "sticky", count: sticky, pctOfLanding: pct(sticky, landing) });
  cta.sort((a, b) => b.count - a.count);
  const faq = ranking(det.get("faq_open")!, landing, "pctOfLanding", 40);
  const plan = ranking(det.get("plan_interact")!, totals.form_open, "pctOfFormOpen");
  const coupon = ranking(det.get("coupon_result")!, sumMap(det.get("coupon_result")!), "pctOfCouponAttempts");
  const errTotal = sumMap(det.get("checkout_error")!);
  const checkoutErrors = ranking(det.get("checkout_error")!, errTotal, "pctOfErrors").map((r) => ({ ...r, perFormOpen: pct(r.count, totals.form_open) }));
  const closeTotal = sumMap(det.get("checkout_close")!);
  const checkoutClose = ranking(det.get("checkout_close")!, closeTotal, "pctOfCloses");
  const timeTo = (ev: string) => [...det.get(ev)!.entries()].map(([key, count]) => ({ key, count })).sort(orderOf(TIME_ORDER));

  const ttp = new Map<string, number>();
  for (const o of paidCur) {
    const b = ttpBucket(Math.max(0, o.ms - o.createdMs));
    ttp.set(b, (ttp.get(b) ?? 0) + 1);
  }
  const timeToPay = TTP_ORDER.map((key) => ({ key, count: ttp.get(key) ?? 0, pctOfPaid: pct(ttp.get(key) ?? 0, paidCur.length) }));

  const period = (a: number, b: number) => ({ fromMs: a, toMs: b, from: dayStr(a), to: dayStr(Math.max(a, b - 1)) });
  return {
    days,
    period: period(range.fromMs, range.toMs),
    previous: period(prevFromMs, prevToMs),
    steps: stepList(totals, prev),
    overall: {
      landingToPaid: pct(totals.paid, totals.landing_view),
      prevLandingToPaid: pct(prev.paid, prev.landing_view),
      landingToPayment: pct(totals.payment_start, totals.landing_view),
      prevLandingToPayment: pct(prev.payment_start, prev.landing_view),
      paymentToPaid: pct(totals.paid, totals.payment_start),
      prevPaymentToPaid: pct(prev.paid, prev.payment_start),
    },
    byDevice: breakdown(byDevice, false),
    byLang: breakdown(byLang, false),
    bySource: breakdown(byChannel, true),
    byCampaign: breakdown(byCampaign, true, 20),
    paymentsBySource: paymentsBySource(evPayStart, paidCur),
    scrollDepth: scroll,
    sections,
    ctaClicks: cta,
    faqOpens: faq,
    planInteractions: plan,
    coupon,
    checkoutErrors,
    checkoutClose,
    timeToAction: { view_buy: timeTo("view_buy"), form_open: timeTo("form_open"), form_submit: timeTo("form_submit") },
    timeToPay,
    daily: dayKeys.map((day) => ({ day, ...daily[day] })),
  };
}
