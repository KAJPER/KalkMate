// Agregacje przeniesione do SQL (perf 2026-12) musza dawac DOKLADNIE to samo co
// dawne liczenie w JS. Kazdy test liczy wynik starym algorytmem (skopiowanym
// tutaj 1:1 z wersji sprzed zmiany) i porownuje z nowym kodem na tych samych
// danych — z przelomami czasu letniego/zimowego, walutami EUR/USD (zaokraglenie
// toPln per zamowienie), wypozyczeniami "KW-", paidAt = NULL i anulowanymi.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma, seedOrder, uniq } from "./helpers/db";

vi.mock("@/lib/admin-auth", () => ({ requireAdminAuth: async () => null }));
vi.mock("@/app/api/admin/_lib/stats", async (orig) => ({
  ...(await orig<typeof import("@/app/api/admin/_lib/stats")>()),
  cachedStats: (_k: string, fn: () => Promise<unknown>) => fn(), // bez cache 60 s
}));

import {
  lastWarsawDays, warsawDay, warsawDayKeyFromNumber, warsawDayNumberSql, warsawDayStartMs,
} from "@/app/api/admin/_lib/stats";
import { funnelStats, FUNNEL_KEYS, type FunnelKey } from "@/lib/funnel";
import { ORDER_VIEWS, orderViewCounts } from "@/lib/adminOrderViews";

const H = 3_600_000;
const D = 24 * H;
// "Teraz" tuz po zmianie czasu (CET -> CEST 2026-03-29 01:00 UTC); okno 30 dni
// i 90 dni obejmuje tez zmiane CEST -> CET (2025-10-26 01:00 UTC).
const NOW = Date.UTC(2026, 3, 10, 12, 0, 0);

// Deterministyczny PRNG (mulberry32).
function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- stary algorytm /api/admin/analytics (przed 2026-12), 1:1 ---------------
const EUR_PLN_RATE = Number(process.env.EUR_PLN_RATE) || 4.3;
const USD_PLN_RATE = Number(process.env.USD_PLN_RATE) || 3.9;
function toPln(amountMinor: number, currency: string): number {
  const c = currency.toLowerCase();
  if (c === "pln") return amountMinor;
  if (c === "eur") return Math.round(amountMinor * EUR_PLN_RATE);
  if (c === "usd") return Math.round(amountMinor * USD_PLN_RATE);
  return amountMinor;
}
const SHIPPED = new Set(["shipped", "fulfilled"]);
const NOT_RENTAL = { NOT: { orderNumber: { startsWith: "KW-" } } };
async function oldAnalytics(now: number) {
  const staleBefore = new Date(now - D);
  const [groups, stalePending] = await Promise.all([
    prisma.order.groupBy({ by: ["status", "fulfillmentStatus", "currency"], where: NOT_RENTAL, _count: { _all: true }, _sum: { amount: true } }),
    prisma.order.groupBy({ by: ["currency"], where: { status: "pending", createdAt: { lt: staleBefore } }, _count: { _all: true }, _sum: { amount: true } }),
  ]);
  let totalOrders = 0, soldOrders = 0, totalRevenue = 0, refundedOrders = 0, totalRefunded = 0, pendingAll = 0;
  let cancelledUnpaid = 0, cancelledUnpaidAmount = 0, failedOrders = 0, fulfilled = 0;
  for (const g of groups) {
    const n = g._count._all;
    const pln = toPln(g._sum.amount ?? 0, g.currency);
    totalOrders += n;
    if (g.status === "paid") {
      if (g.fulfillmentStatus === "cancelled") { refundedOrders += n; totalRefunded += pln; }
      else { soldOrders += n; totalRevenue += pln; if (SHIPPED.has(g.fulfillmentStatus)) fulfilled += n; }
    } else if (g.status === "pending") pendingAll += n;
    else if (g.status === "cancelled") { cancelledUnpaid += n; cancelledUnpaidAmount += pln; }
    else if (g.status === "failed") failedOrders += n;
  }
  const stalePendingCount = stalePending.reduce((s, g) => s + g._count._all, 0);
  const stalePendingAmount = stalePending.reduce((s, g) => s + toPln(g._sum.amount ?? 0, g.currency), 0);
  const abandonedOrders = cancelledUnpaid + stalePendingCount;
  const abandonedAmount = cancelledUnpaidAmount + stalePendingAmount;
  const pendingOrders = pendingAll - stalePendingCount;
  const days = lastWarsawDays(30, now);
  const dailyOrders: Record<string, { count: number; revenue: number }> = {};
  for (const d of days) dailyOrders[d] = { count: 0, revenue: 0 };
  const since = new Date(warsawDayStartMs(days[0]));
  const recent = await prisma.order.findMany({
    where: {
      status: "paid",
      AND: [{ NOT: { fulfillmentStatus: "cancelled" } }, NOT_RENTAL],
      OR: [{ paidAt: { gte: since } }, { paidAt: null, createdAt: { gte: since } }],
    },
    select: { amount: true, currency: true, paidAt: true, createdAt: true },
  });
  for (const o of recent) {
    const key = warsawDay(o.paidAt ?? o.createdAt);
    if (dailyOrders[key]) { dailyOrders[key].count++; dailyOrders[key].revenue += toPln(o.amount, o.currency); }
  }
  return {
    totalRevenue, totalRefunded, refundedOrders, totalOrders, succeededOrders: soldOrders, pendingOrders,
    canceledOrders: refundedOrders + abandonedOrders + failedOrders, fulfilledOrders: fulfilled,
    unfulfilledOrders: soldOrders - fulfilled,
    dailyOrders: Object.entries(dailyOrders).map(([date, data]) => ({ date, ...data })).sort((a, b) => a.date.localeCompare(b.date)),
    abandonedOrders, abandonedAmount, failedOrders, timezone: "Europe/Warsaw",
  };
}

// --- stary algorytm funnelStats (grupy godzinowe + findMany oplaconych) -----
async function oldFunnel(fromMs: number, toMs: number) {
  const zero = (): Record<FunnelKey, number> => ({ view_buy: 0, sticky_click: 0, form_open: 0, form_submit: 0, payment_start: 0, paid: 0 });
  const daily: Record<string, Record<FunnelKey, number>> = {};
  const totals = zero();
  const byDevice: Record<string, Record<FunnelKey, number>> = { mobile: zero(), desktop: zero(), unknown: zero() };
  const byLang: Record<string, Record<FunnelKey, number>> = {};
  const rows = await prisma.$queryRaw<{ event: string; device: string | null; lang: string | null; h: bigint | number; n: bigint | number }[]>`
    SELECT "event", "device", "lang", ("createdAt" / 3600000) AS h, COUNT(*) AS n
    FROM "FunnelEvent" WHERE "createdAt" >= ${fromMs} AND "createdAt" < ${toMs}
    GROUP BY "event", "device", "lang", h`;
  return { rows, daily, totals, byDevice, byLang, zero };
}

let seeded = false;
async function seed() {
  if (seeded) return;
  seeded = true;
  const r = rng(7);
  const statuses = ["paid", "paid", "paid", "pending", "cancelled", "failed"];
  const fss = ["unfulfilled", "in_progress", "shipped", "fulfilled", "cancelled"];
  const currencies = ["pln", "pln", "pln", "eur", "usd"];
  const amounts = [29900, 34900, 18900, 20433, 4999, 33333]; // nieparzyste kwoty = zaokraglenia przy EUR/USD
  for (let i = 0; i < 600; i++) {
    // Skupienie wokol przelomow czasu (+/- 3 h) i polnocy Warszawy, reszta losowo w 120 dniach.
    const anchors = [Date.UTC(2026, 2, 29, 1), Date.UTC(2025, 9, 26, 1), Date.UTC(2026, 3, 9, 22), Date.UTC(2026, 3, 9, 23)];
    const createdAt = r() < 0.4
      ? anchors[Math.floor(r() * anchors.length)] + Math.floor((r() - 0.5) * 6 * H)
      : NOW - Math.floor(r() * 120 * D);
    const status = statuses[Math.floor(r() * statuses.length)];
    const id = await seedOrder({
      orderNumber: r() < 0.08 ? `KW-${uniq("r")}` : `KM-AGG-${uniq("o")}`,
      status,
      amount: amounts[Math.floor(r() * amounts.length)],
      currency: currencies[Math.floor(r() * currencies.length)],
      createdAt: new Date(createdAt),
      fulfillmentStatus: status === "paid" ? fss[Math.floor(r() * fss.length)] : status === "cancelled" ? "cancelled" : "unfulfilled",
      email: `agg${i}@example.test`,
    });
    if (status === "paid" && r() < 0.85) {
      await prisma.order.update({ where: { id }, data: { paidAt: new Date(createdAt + Math.floor(r() * 5 * H)) } });
    }
  }
  // Kilka identycznych zamowien EUR/USD tego samego dnia: suma zaokraglen per
  // zamowienie != zaokraglenie sumy (2 x round(4999 * 4.3) = 42992, a
  // round(9998 * 4.3) = 42991) — wykrywa agregacje, ktora zaokragla grupe.
  for (const [cur, k] of [["eur", 3], ["usd", 2]] as const) {
    for (let j = 0; j < k; j++) {
      const t = NOW - 2 * D + j * H;
      const id = await seedOrder({ orderNumber: `KM-RND-${uniq("o")}`, status: "paid", amount: 4999, currency: cur, createdAt: new Date(t), fulfillmentStatus: "unfulfilled" });
      await prisma.order.update({ where: { id }, data: { paidAt: new Date(t + 60_000) } });
    }
  }
  await funnelStats(0, 1); // tworzy tabele FunnelEvent (ensureFunnelTable)
  const events = ["view_buy", "sticky_click", "form_open", "form_submit", "payment_start", "landing_view", "scroll_depth"];
  const values: Prisma.Sql[] = [];
  for (let i = 0; i < 3000; i++) {
    const t = r() < 0.3
      ? Date.UTC(2026, 2, 29, 1) + Math.floor((r() - 0.5) * 6 * H)
      : NOW - Math.floor(r() * 100 * D);
    values.push(Prisma.sql`(${uniq("fe")}, ${events[Math.floor(r() * events.length)]}, ${["pl", "en", null][Math.floor(r() * 3)]},
      ${["mobile", "desktop", null][Math.floor(r() * 3)]}, ${t})`);
  }
  for (let i = 0; i < values.length; i += 500) {
    await prisma.$executeRaw`INSERT INTO "FunnelEvent" ("id", "event", "lang", "device", "createdAt") VALUES ${Prisma.join(values.slice(i, i + 500))}`;
  }
}

beforeAll(seed, 120_000);
let nowSpy: { mockRestore: () => void } | null = null;
afterEach(() => { nowSpy?.mockRestore(); nowSpy = null; });

describe("warsawDayNumberSql (dzien warszawski w SQL)", () => {
  it("daje ten sam dzien co warsawDay() co 15 min przez oba przelomy czasu", async () => {
    const from = Date.UTC(2025, 9, 20);
    const to = Date.UTC(2026, 3, 5);
    const pts: number[] = [];
    for (let t = from; t < to; t += 15 * 60_000) pts.push(t);
    // Dokladnie na przelomach i 1 ms przed nimi.
    for (const t of [Date.UTC(2025, 9, 26, 1), Date.UTC(2026, 2, 29, 1)]) pts.push(t - 1, t, t + 1);
    const expr = Prisma.raw(warsawDayNumberSql(`v`, from, to));
    const got = new Map<number, string>();
    for (let i = 0; i < pts.length; i += 400) {
      const chunk = pts.slice(i, i + 400);
      const rows = await prisma.$queryRaw<{ v: bigint | number; d: bigint | number }[]>`
        SELECT v, ${expr} AS d FROM (${Prisma.join(chunk.map((p) => Prisma.sql`SELECT ${p} AS v`), " UNION ALL ")})`;
      for (const row of rows) got.set(Number(row.v), warsawDayKeyFromNumber(row.d));
    }
    const bad = pts.filter((p) => got.get(p) !== warsawDay(p));
    expect(bad).toEqual([]);
  });
});

describe("GET /api/admin/analytics — SQL vs stary algorytm", () => {
  it("identyczny wynik (sumy, zwroty, porzucone, dzienny przychod w PLN)", async () => {
    nowSpy = vi.spyOn(Date, "now").mockReturnValue(NOW);
    const { GET } = await import("@/app/api/admin/analytics/route");
    const res = await GET(new NextRequest("http://x/api/admin/analytics"));
    const body = await res.json();
    delete body.cachedAt;
    const expected = await oldAnalytics(NOW);
    expect(body).toEqual(expected);
    // Sanity: dane faktycznie cos testuja.
    expect(expected.dailyOrders.some((d) => d.count > 0)).toBe(true);
    expect(expected.totalRevenue).toBeGreaterThan(0);
  });
});

describe("funnelStats — dzienne grupy w SQL vs grupy godzinowe", () => {
  it("identyczne daily/totals/byDevice/byLang dla 30 i 90 dni", async () => {
    for (const days of [30, 90]) {
      const fromMs = warsawDayStartMs(lastWarsawDays(days, NOW)[0]);
      const toMs = NOW;
      const got = await funnelStats(fromMs, toMs);
      // Stary algorytm:
      const { rows, daily, totals, byDevice, byLang, zero } = await oldFunnel(fromMs, toMs);
      for (const d of got.days) daily[d] = zero();
      for (const row of rows) {
        if (!(FUNNEL_KEYS as string[]).includes(row.event)) continue;
        const k = row.event as FunnelKey;
        const n = Number(row.n);
        const day = warsawDay(Number(row.h) * H);
        if (daily[day]) daily[day][k] += n;
        totals[k] += n;
        byDevice[row.device === "mobile" || row.device === "desktop" ? row.device : "unknown"][k] += n;
        (byLang[row.lang || "?"] ??= zero())[k] += n;
      }
      const paid = await prisma.order.findMany({
        where: {
          status: "paid", NOT: { fulfillmentStatus: "cancelled" },
          OR: [{ paidAt: { gte: new Date(fromMs), lt: new Date(toMs) } }, { paidAt: null, createdAt: { gte: new Date(fromMs), lt: new Date(toMs) } }],
        },
        select: { paidAt: true, createdAt: true },
      });
      for (const o of paid) {
        const day = warsawDay(o.paidAt ?? o.createdAt);
        if (daily[day]) daily[day].paid++;
        totals.paid++;
      }
      expect(got.daily).toEqual(daily);
      expect(got.totals).toEqual(totals);
      expect(got.byDevice).toEqual(byDevice);
      expect(got.byLang).toEqual(byLang);
      expect(totals.paid).toBeGreaterThan(0);
    }
  });
});

describe("liczniki zakladek listy zamowien", () => {
  it("jedno groupBy = count() per zakladka (bez i z wyszukiwaniem)", async () => {
    const searches: Prisma.OrderWhereInput[] = [{}, { customerEmail: { contains: "agg1" } }, { orderNumber: { contains: "KW-" } }];
    for (const search of searches) {
      const got = await orderViewCounts(search);
      const expected: Record<string, number> = {};
      for (const [k, w] of Object.entries(ORDER_VIEWS)) expected[k] = await prisma.order.count({ where: { AND: [w, search] } });
      expect(got).toEqual(expected);
    }
  });
});

describe("GET /api/admin/devices — statystyki w SQL", () => {
  it("statystyki = dawne liczenie w JS na calej tabeli; lista stronicowana", async () => {
    const now = Date.now();
    for (let i = 0; i < 30; i++) {
      await prisma.device.create({
        data: {
          id: uniq("dev"), deviceId: `AA:BB:CC:00:00:${String(i).padStart(2, "0")}`,
          userId: null, lastSeen: new Date(now - i * 7 * 60_000), firstSeen: new Date(now - 10 * D),
          requestCount: i * 3, deviceToken: i % 3 === 0 ? uniq("tok") : null,
        },
      });
    }
    await prisma.$executeRaw`UPDATE "Device" SET "rentalLocked" = 1 WHERE "deviceId" = 'AA:BB:CC:00:00:05'`;
    const { GET } = await import("@/app/api/admin/devices/route");
    const all = await (await GET(new NextRequest("http://x/api/admin/devices"))).json();
    const rows = await prisma.device.findMany({ select: { lastSeen: true, requestCount: true, userId: true, deviceToken: true } });
    expect(all.stats).toMatchObject({
      totalDevices: rows.length,
      totalRequests: rows.reduce((s, d) => s + d.requestCount, 0),
      activeNow: rows.filter((d) => Date.now() - d.lastSeen.getTime() < 5 * 60_000).length,
      pairedCount: rows.filter((d) => d.userId).length,
      withTokenCount: rows.filter((d) => d.deviceToken).length,
      rentalCount: 1,
    });
    expect(all.devices.map((d: { deviceId: string }) => d.deviceId)).toEqual(
      Array.from({ length: 30 }, (_, i) => `AA:BB:CC:00:00:${String(i).padStart(2, "0")}`),
    );
    expect(all.devices[0]).not.toHaveProperty("deviceToken");
    expect(all.devices[3].hasToken).toBe(true);
    const page = await (await GET(new NextRequest("http://x/api/admin/devices?limit=10&offset=10"))).json();
    expect(page.devices.map((d: { deviceId: string }) => d.deviceId)).toEqual(all.devices.slice(10, 20).map((d: { deviceId: string }) => d.deviceId));
    expect(page).toMatchObject({ total: 30, limit: 10, offset: 10, hasMore: true });
    const q = await (await GET(new NextRequest("http://x/api/admin/devices?q=aabbcc00000"))).json();
    expect(q.total).toBe(10); // :00..:09
    expect(q.stats.totalDevices).toBe(30); // statystyki zawsze dla calej bazy
  });
});
