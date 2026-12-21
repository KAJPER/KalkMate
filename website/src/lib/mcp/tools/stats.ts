// Narzedzia statystyk (scope stats:read) — wylacznie dane zagregowane.

import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { warsawDay, warsawDayStartMs } from "@/app/api/admin/_lib/stats";
import { funnelStats, lastDaysRange } from "@/lib/funnel";
import { conversionReport } from "@/lib/conversion";
import { CHANNEL_LABELS, landingVisitsSince, paidOrdersWithAttribution, type Channel } from "@/lib/attribution";
import { getCouponStats } from "@/lib/coupons";
import { listCampaigns } from "@/lib/newsletter";
import { defineTool, type McpTool } from "./types";
import { fmtMoney, money, pct } from "../format";

// ---------------------------------------------------------------------------
// Okresy
// ---------------------------------------------------------------------------

export const SALES_PERIODS = ["today", "yesterday", "7d", "30d", "90d", "365d", "this_month", "last_month"] as const;
export type SalesPeriod = (typeof SALES_PERIODS)[number];

const dayKey = (ms: number) => warsawDay(ms);
const shiftDay = (key: string, days: number) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d) + days * 86_400_000).toISOString().slice(0, 10);
};

export function periodRange(period: SalesPeriod, now = Date.now()): { fromMs: number; toMs: number; prevFromMs: number; prevToMs: number } {
  const today = dayKey(now);
  const todayStart = warsawDayStartMs(today);
  switch (period) {
    case "today":
      return { fromMs: todayStart, toMs: now, prevFromMs: warsawDayStartMs(shiftDay(today, -1)), prevToMs: now - 86_400_000 };
    case "yesterday": {
      const y = warsawDayStartMs(shiftDay(today, -1));
      return { fromMs: y, toMs: todayStart, prevFromMs: warsawDayStartMs(shiftDay(today, -2)), prevToMs: y };
    }
    case "this_month": {
      const first = `${today.slice(0, 7)}-01`;
      const [yy, mm] = today.split("-").map(Number);
      const prevFirst = new Date(Date.UTC(yy, mm - 2, 1)).toISOString().slice(0, 10);
      const elapsed = now - warsawDayStartMs(first);
      const pf = warsawDayStartMs(prevFirst);
      return { fromMs: warsawDayStartMs(first), toMs: now, prevFromMs: pf, prevToMs: Math.min(pf + elapsed, warsawDayStartMs(first)) };
    }
    case "last_month": {
      const [yy, mm] = today.split("-").map(Number);
      const first = new Date(Date.UTC(yy, mm - 2, 1)).toISOString().slice(0, 10);
      const thisFirst = `${today.slice(0, 7)}-01`;
      const prevFirst = new Date(Date.UTC(yy, mm - 3, 1)).toISOString().slice(0, 10);
      return { fromMs: warsawDayStartMs(first), toMs: warsawDayStartMs(thisFirst), prevFromMs: warsawDayStartMs(prevFirst), prevToMs: warsawDayStartMs(first) };
    }
    default: {
      const n = Number(period.replace("d", ""));
      const { fromMs, toMs } = lastDaysRange(n, now);
      const prevFromMs = warsawDayStartMs(shiftDay(dayKey(fromMs), -n));
      return { fromMs, toMs, prevFromMs, prevToMs: fromMs };
    }
  }
}

// ---------------------------------------------------------------------------
// Sprzedaz
// ---------------------------------------------------------------------------

interface PaidOrderLite { id: string; amount: number; currency: string; ms: number; country: string | null }

// Eksport: tez ekran glowny aplikacji admina (api/admin/mobile/summary).
export async function paidOrdersBetween(fromMs: number, toMs: number): Promise<PaidOrderLite[]> {
  const from = new Date(fromMs);
  const to = new Date(toMs);
  const orders = await prisma.order.findMany({
    where: {
      status: "paid",
      NOT: { fulfillmentStatus: "cancelled" },
      OR: [{ paidAt: { gte: from, lt: to } }, { paidAt: null, createdAt: { gte: from, lt: to } }],
    },
    select: { id: true, amount: true, currency: true, paidAt: true, createdAt: true, customerCountry: true },
  });
  return orders.map((o) => ({
    id: o.id, amount: o.amount, currency: (o.currency || "pln").toLowerCase(),
    ms: (o.paidAt ?? o.createdAt).getTime(), country: o.customerCountry ?? null,
  }));
}

async function quantities(ids: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    const rows = await prisma.$queryRaw<{ id: string; quantity: number | bigint | null }[]>`
      SELECT "id", "quantity" FROM "Order" WHERE "id" IN (${Prisma.join(chunk)})`.catch(() => []);
    for (const r of rows) out.set(r.id, Math.max(1, Number(r.quantity ?? 1)));
  }
  return out;
}

async function orderCoupons(ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!ids.length) return out;
  try {
    for (let i = 0; i < ids.length; i += 500) {
      const rows = await prisma.$queryRaw<{ orderId: string; code: string }[]>`
        SELECT "orderId", "code" FROM "OrderCoupon" WHERE "orderId" IN (${Prisma.join(ids.slice(i, i + 500))})`;
      for (const r of rows) out.set(r.orderId, r.code);
    }
  } catch { /* tabela OrderCoupon powstaje przy pierwszym kuponie */ }
  return out;
}

function summarizeOrders(orders: PaidOrderLite[], qty: Map<string, number>) {
  const byCurrency: Record<string, { orders: number; revenue: number; avgOrder: number }> = {};
  let units = 0;
  for (const o of orders) {
    const c = (byCurrency[o.currency] ??= { orders: 0, revenue: 0, avgOrder: 0 });
    c.orders++;
    c.revenue += o.amount;
    units += qty.get(o.id) ?? 1;
  }
  for (const c of Object.values(byCurrency)) {
    c.avgOrder = money(c.orders ? c.revenue / c.orders : 0);
    c.revenue = money(c.revenue);
  }
  return { orders: orders.length, units, byCurrency };
}

export async function salesStats(period: SalesPeriod, now = Date.now()) {
  const r = periodRange(period, now);
  const [cur, prev] = await Promise.all([paidOrdersBetween(r.fromMs, r.toMs), paidOrdersBetween(r.prevFromMs, r.prevToMs)]);
  const qty = await quantities([...cur, ...prev].map((o) => o.id));
  const coupons = await orderCoupons(cur.map((o) => o.id));
  const current = summarizeOrders(cur, qty);
  const previous = summarizeOrders(prev, qty);

  const countries = new Map<string, number>();
  for (const o of cur) countries.set(o.country || "?", (countries.get(o.country || "?") ?? 0) + 1);
  const couponUse = new Map<string, number>();
  for (const code of coupons.values()) couponUse.set(code, (couponUse.get(code) ?? 0) + 1);

  const days = Math.round((r.toMs - r.fromMs) / 86_400_000);
  let daily: { day: string; orders: number; revenuePln: number }[] | undefined;
  if (days <= 31) {
    const map = new Map<string, { orders: number; revenuePln: number }>();
    for (let t = r.fromMs; t < r.toMs; t += 86_400_000) map.set(dayKey(t), { orders: 0, revenuePln: 0 });
    for (const o of cur) {
      const d = map.get(dayKey(o.ms)) ?? { orders: 0, revenuePln: 0 };
      d.orders++;
      if (o.currency === "pln") d.revenuePln = money(d.revenuePln * 100 + o.amount);
      map.set(dayKey(o.ms), d);
    }
    daily = [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, v]) => ({ day, ...v }));
  }

  return {
    period,
    range: { from: dayKey(r.fromMs), to: dayKey(Math.max(r.fromMs, r.toMs - 1)) },
    current,
    previous: { range: { from: dayKey(r.prevFromMs), to: dayKey(Math.max(r.prevFromMs, r.prevToMs - 1)) }, ...previous },
    ordersChangePct: previous.orders > 0 ? Math.round(((current.orders - previous.orders) / previous.orders) * 1000) / 10 : null,
    byCountry: [...countries.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([country, orders]) => ({ country, orders })),
    couponsUsed: [...couponUse.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([code, orders]) => ({ code, orders })),
    ...(daily ? { daily } : {}),
    note: "Kwoty brutto zamówień (z wysyłką), bez anulowanych. PLN i EUR liczone osobno.",
  };
}

// ---------------------------------------------------------------------------
// Ruch i kampanie
// ---------------------------------------------------------------------------

async function trafficSources(days: number, now = Date.now()) {
  const { fromMs } = lastDaysRange(days, now);
  const [visits, orders] = await Promise.all([landingVisitsSince(fromMs), paidOrdersWithAttribution(fromMs)]);
  // Unikalni odwiedzajacy = unikalne ipHash na kanal/zrodlo (wizyty sa anonimowe).
  const chan = new Map<string, Set<string>>();
  const src = new Map<string, Set<string>>();
  for (const v of visits) {
    const c = v.channel || "direct";
    (chan.get(c) ?? chan.set(c, new Set()).get(c)!).add(v.ipHash);
    const s = `${c}:${v.source || "?"}`;
    (src.get(s) ?? src.set(s, new Set()).get(s)!).add(v.ipHash);
  }
  const ordChan = new Map<string, { orders: number; revenuePln: number; revenueEur: number }>();
  for (const o of orders) {
    const c = o.lastChannel || "unknown";
    const e = ordChan.get(c) ?? { orders: 0, revenuePln: 0, revenueEur: 0 };
    e.orders++;
    if ((o.currency || "").toLowerCase() === "eur") e.revenueEur += Number(o.amount);
    else e.revenuePln += Number(o.amount);
    ordChan.set(c, e);
  }
  const keys = new Set([...chan.keys(), ...ordChan.keys()]);
  const channels = [...keys].map((k) => {
    const visitors = chan.get(k)?.size ?? 0;
    const o = ordChan.get(k) ?? { orders: 0, revenuePln: 0, revenueEur: 0 };
    return {
      channel: k, label: CHANNEL_LABELS[k as Channel] ?? (k === "unknown" ? "Nieznane" : k), visitors,
      paidOrders: o.orders, revenuePln: money(o.revenuePln), revenueEur: money(o.revenueEur), conversionPct: pct(o.orders, visitors),
    };
  }).sort((a, b) => b.visitors - a.visitors || b.paidOrders - a.paidOrders);
  const topSources = [...src.entries()].map(([k, set]) => {
    const i = k.indexOf(":");
    const channel = k.slice(0, i);
    const source = k.slice(i + 1);
    return { channel, source, visitors: set.size };
  }).sort((a, b) => b.visitors - a.visitors).slice(0, 15);
  return { days, since: dayKey(fromMs), totalVisitors: new Set(visits.map((v) => v.ipHash)).size, channels, topSources,
    note: "Odwiedzający = unikalne (zanonimizowane) adresy na wejściu; zamówienia wg ostatniego źródła (last-touch)." };
}

async function campaignResults(days: number, now = Date.now()) {
  const { fromMs } = lastDaysRange(days, now);
  const [visits, orders, coupons, newsletters] = await Promise.all([
    landingVisitsSince(fromMs),
    paidOrdersWithAttribution(fromMs),
    getCouponStats().catch(() => ({} as Awaited<ReturnType<typeof getCouponStats>>)),
    listCampaigns().catch(() => []),
  ]);
  const map = new Map<string, { visitors: Set<string>; orders: number; revenuePln: number; revenueEur: number; channel: string | null; source: string | null }>();
  const get = (k: string) => map.get(k) ?? map.set(k, { visitors: new Set(), orders: 0, revenuePln: 0, revenueEur: 0, channel: null, source: null }).get(k)!;
  for (const v of visits) {
    if (!v.campaign) continue;
    const e = get(v.campaign);
    e.visitors.add(v.ipHash);
    e.channel ??= v.channel;
    e.source ??= v.source;
  }
  for (const o of orders) {
    if (!o.lastCampaign) continue;
    const e = get(o.lastCampaign);
    e.orders++;
    if ((o.currency || "").toLowerCase() === "eur") e.revenueEur += Number(o.amount);
    else e.revenuePln += Number(o.amount);
    e.channel ??= o.lastChannel;
    e.source ??= o.lastSource;
  }
  const utm = [...map.entries()].map(([campaign, e]) => ({
    campaign, channel: e.channel, source: e.source, visitors: e.visitors.size, paidOrders: e.orders,
    revenuePln: money(e.revenuePln), revenueEur: money(e.revenueEur), conversionPct: pct(e.orders, e.visitors.size),
  })).sort((a, b) => b.paidOrders - a.paidOrders || b.visitors - a.visitors).slice(0, 30);

  const couponRows = Object.entries(coupons).map(([code, s]) => ({
    code, paidOrders: s.paidOrders, unpaidOrders: s.unpaidOrders,
    revenuePln: money(s.byCurrency.pln?.revenueCents ?? 0), discountPln: money(s.byCurrency.pln?.discountCents ?? 0),
    lastUsed: s.lastUsedAt ? new Date(s.lastUsedAt).toISOString().slice(0, 10) : null,
  })).sort((a, b) => b.paidOrders - a.paidOrders).slice(0, 20);

  const nl = newsletters.filter((c) => new Date(c.createdAt).getTime() >= fromMs).map((c) => ({
    subject: c.subject, status: c.status, sent: c.sent, failed: c.failed, total: c.total, createdAt: c.createdAt.slice(0, 10),
  }));
  return { days, since: dayKey(fromMs), utmCampaigns: utm, couponsAllTime: couponRows, newsletters: nl,
    note: "UTM: odwiedzający z utm_campaign na wejściu i opłacone zamówienia z tą kampanią jako ostatnim źródłem. Newslettery dostają automatycznie utm_campaign = slug tematu." };
}

// ---------------------------------------------------------------------------
// Definicje narzedzi
// ---------------------------------------------------------------------------

const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

export const statsTools: McpTool[] = [
  defineTool({
    name: "get_sales_stats",
    title: "Statystyki sprzedaży",
    description:
      "Zagregowana sprzedaż sklepu KalkMate (opłacone, nieanulowane zamówienia) w wybranym okresie: liczba zamówień, sztuk, przychód i średnia wartość zamówienia osobno dla PLN i EUR, porównanie z poprzednim okresem tej samej długości, kraje, użyte kupony, a dla okresów ≤31 dni — seria dzienna. Okresy liczone w czasie polskim. Użyj przed planowaniem kampanii i do oceny jej efektu.",
    scope: "stats:read",
    inputSchema: {
      period: z.enum(SALES_PERIODS).default("30d").describe("today | yesterday | 7d | 30d | 90d | 365d | this_month | last_month"),
    },
    annotations: RO,
    async handler({ period }) {
      const s = await salesStats(period);
      const pln = s.current.byCurrency.pln;
      const eur = s.current.byCurrency.eur;
      const parts = [`${s.current.orders} zamówień (${s.current.units} szt.)`];
      if (pln) parts.push(fmtMoney(pln.revenue * 100, "pln"));
      if (eur) parts.push(fmtMoney(eur.revenue * 100, "eur"));
      const delta = s.ordersChangePct == null ? "" : `, ${s.ordersChangePct >= 0 ? "+" : ""}${s.ordersChangePct}% vs poprzedni okres`;
      return { summary: `Sprzedaż ${s.range.from} – ${s.range.to}: ${parts.join(", ")}${delta}.`, data: s };
    },
  }),
  defineTool({
    name: "get_conversion_funnel",
    title: "Lejek konwersji",
    description:
      "Lejek zakupowy strony z anonimowych zdarzeń: wejście na landing → sekcja zakupu → otwarte okno zamówienia → wysłany formularz → start płatności → opłacone. Zwraca liczby, % przejść między krokami, porównanie z poprzednim okresem, podział na urządzenia i źródła ruchu, najczęstsze błędy checkoutu i wyniki wpisywania kuponów. Dozwolone okresy: 7, 30 lub 90 dni.",
    scope: "stats:read",
    inputSchema: { days: z.union([z.literal(7), z.literal(30), z.literal(90)]).default(30).describe("7, 30 albo 90") },
    annotations: RO,
    async handler({ days }) {
      // funnelStats() zaklada tabele FunnelEvent, gdy jej jeszcze nie ma (swieza baza) —
      // conversionReport() sam tego nie robi. Zakres 1 ms = praktycznie zero pracy.
      await funnelStats(Date.now() - 1, Date.now()).catch(() => {});
      const r = await conversionReport(days);
      const data = {
        days: r.days, period: { from: r.period.from, to: r.period.to }, previous: { from: r.previous.from, to: r.previous.to },
        steps: r.steps.map((s) => ({ key: s.key, label: s.label, count: s.count, prev: s.prev, deltaPct: s.deltaPct, rateFromPrevPct: s.rateFromPrev })),
        overall: r.overall,
        byDevice: r.byDevice.map((d) => ({ device: d.key, landing: d.landing_view, formOpen: d.form_open, paymentStart: d.payment_start, rates: d.rates })),
        bySource: r.bySource.slice(0, 10).map((d) => ({ channel: d.key, landing: d.landing_view, formOpen: d.form_open, paid: d.paid, rates: d.rates })),
        checkoutErrors: r.checkoutErrors.slice(0, 8),
        coupon: r.coupon,
        timeToPay: r.timeToPay,
      };
      const landing = r.steps.find((s) => s.key === "landing_view")?.count ?? 0;
      const paid = r.steps.find((s) => s.key === "paid")?.count ?? 0;
      return { summary: `Lejek ${r.period.from} – ${r.period.to}: ${landing} wejść → ${paid} opłaconych (${r.overall.landingToPaid ?? "—"}%).`, data };
    },
  }),
  defineTool({
    name: "get_traffic_sources",
    title: "Źródła ruchu",
    description:
      "Skąd przychodzą odwiedzający (kanały: wyszukiwarka, reklama płatna, social media, e-mail, czat AI, polecenie, bezpośrednio) w ostatnich N dniach: unikalni odwiedzający, opłacone zamówienia i przychód na kanał (last-touch) oraz top źródła (np. google, tiktok, newsletter). Dane anonimowe.",
    scope: "stats:read",
    inputSchema: { days: z.number().int().min(1).max(180).default(30).describe("Liczba dni wstecz (1–180)") },
    annotations: RO,
    async handler({ days }) {
      const t = await trafficSources(days);
      const top = t.channels.slice(0, 3).map((c) => `${c.label} ${c.visitors}`).join(", ");
      return { summary: `Ruch od ${t.since}: ${t.totalVisitors} odwiedzających. Najwięcej: ${top || "brak danych"}.`, data: t };
    },
  }),
  defineTool({
    name: "list_campaign_results",
    title: "Wyniki kampanii",
    description:
      "Wyniki kampanii marketingowych w ostatnich N dniach: kampanie UTM (utm_campaign) z liczbą odwiedzających, opłaconych zamówień, przychodem i konwersją; statystyki kodów rabatowych (zamówienia, przychód, udzielony rabat); wysłane newslettery (wysłane/błędy). Użyj, by ocenić, która kampania lub kod działa najlepiej, zanim zaproponujesz nową.",
    scope: "stats:read",
    inputSchema: { days: z.number().int().min(1).max(180).default(90).describe("Liczba dni wstecz (1–180)") },
    annotations: RO,
    async handler({ days }) {
      const c = await campaignResults(days);
      const best = c.utmCampaigns[0];
      return {
        summary: `Kampanie od ${c.since}: ${c.utmCampaigns.length} kampanii UTM, ${c.newsletters.length} newsletterów.${best ? ` Najlepsza: „${best.campaign}” (${best.paidOrders} zamówień).` : ""}`,
        data: c,
      };
    },
  }),
];
