// Raport "Platnosci i odzyskiwanie" (lib/paymentRecovery.ts) + zdarzenie
// payment_return (lib/funnel.ts, /api/funnel) + podzial startow/oplaconych
// wg zrodla (lib/conversion.ts paymentsBySource).
import { beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma, uniq } from "./helpers/db";
import { ensureCouponTable } from "@/lib/coupons";

vi.mock("@/lib/admin-auth", () => ({ requireAdminAuth: async () => null }));
vi.mock("@/app/api/admin/_lib/stats", async (orig) => ({
  ...(await orig<typeof import("@/app/api/admin/_lib/stats")>()),
  cachedStats: (_k: string, fn: () => Promise<unknown>) => fn(),
}));

import { normDetail, recordFunnelEvent, classifySource } from "@/lib/funnel";
import { paymentRecoveryReport, reminderSentMs } from "@/lib/paymentRecovery";
import { paymentsBySource } from "@/lib/conversion";
import { classify } from "@/lib/attribution";

const H = 3_600_000;
const NOW = Date.now();

async function order(o: {
  provider: "p24" | "stripe"; status: string; amount: number; currency?: string;
  createdAt: number; paidAt?: number | null; notes?: string | null; fulfillment?: string;
}): Promise<string> {
  const id = uniq("ord");
  await prisma.order.create({
    data: {
      id, orderNumber: `KM-T-${id}`, status: o.status, customerName: "T", customerEmail: `${id}@example.test`,
      customerPhone: "1", amount: o.amount, currency: o.currency ?? "pln", paymentProvider: o.provider,
      p24SessionId: o.provider === "p24" ? `s-${id}` : null,
      createdAt: new Date(o.createdAt), updatedAt: new Date(), paidAt: o.paidAt ? new Date(o.paidAt) : null,
      adminNotes: o.notes ?? null, fulfillmentStatus: o.fulfillment ?? "unfulfilled",
    },
  });
  return id;
}

async function reminder(orderId: string, sentAt: string) {
  await prisma.$executeRaw`INSERT INTO "PaymentReminder" ("orderId", "sentAt") VALUES (${orderId}, ${sentAt})`;
}

beforeAll(async () => {
  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "PaymentReminder" ("orderId" TEXT PRIMARY KEY, "sentAt" TEXT NOT NULL)`);
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "AbandonedCheckout" (
      "id" TEXT PRIMARY KEY, "paymentIntentId" TEXT NOT NULL UNIQUE, "email" TEXT NOT NULL, "name" TEXT NOT NULL DEFAULT '',
      "lang" TEXT NOT NULL DEFAULT 'en', "country" TEXT NOT NULL DEFAULT '', "amount" INTEGER NOT NULL DEFAULT 0,
      "currency" TEXT NOT NULL DEFAULT 'eur', "summary" TEXT NOT NULL DEFAULT '', "createdAt" BIGINT NOT NULL,
      "remindedAt" BIGINT, "reminderCount" INTEGER NOT NULL DEFAULT 0, "completedAt" BIGINT, "closedReason" TEXT,
      "unsubscribed" INTEGER NOT NULL DEFAULT 0)`);

  const t0 = NOW - 48 * H;
  // P24: 1) oplacone od razu
  await order({ provider: "p24", status: "paid", amount: 99900, createdAt: t0, paidAt: t0 + 10 * 60_000 });
  // 2) przypomnienie, potem oplacone -> odzyskane
  const rec = await order({ provider: "p24", status: "paid", amount: 89900, createdAt: t0, paidAt: t0 + 5 * H });
  await reminder(rec, new Date(t0 + 3 * H).toISOString());
  // 3) przypomnienie, nieoplacone -> porzucone
  const lost = await order({ provider: "p24", status: "pending", amount: 99900, createdAt: t0 });
  await reminder(lost, new Date(t0 + 3 * H).toISOString());
  // 4) "skipped" — nie jest przypomnieniem; zamowienie porzucone
  const skipped = await order({ provider: "p24", status: "pending", amount: 99900, createdAt: t0, fulfillment: "cancelled" });
  await reminder(skipped, `skipped ${new Date(t0 + 3 * H).toISOString()}`);
  // 5) cron znalazl wplate w P24 (zgubiony webhook) — auto-domkniete, nie odzyskane
  const auto = await order({
    provider: "p24", status: "paid", amount: 99900, createdAt: t0, paidAt: t0 + 3 * H,
    notes: "[auto 2026-12-18] Platnosc P24 domknieta automatycznie (reminder) — webhook P24 nie dotarl, status sprawdzony w API P24.",
  });
  await reminder(auto, `p24-settled ${new Date(t0 + 3 * H).toISOString()}`);
  // 6) poza okresem (120 dni temu) — nie liczone
  await order({ provider: "p24", status: "paid", amount: 99900, createdAt: NOW - 120 * 24 * H, paidAt: NOW - 120 * 24 * H });

  // Stripe: 1 oplacone zamowienie + proby w AbandonedCheckout
  await order({ provider: "stripe", status: "paid", amount: 24900, currency: "eur", createdAt: t0 + 6 * H, paidAt: t0 + 6 * H });
  const ac = async (pi: string, f: { reminded?: number; completed?: number; reason?: string; amount?: number }) =>
    prisma.$executeRaw`INSERT INTO "AbandonedCheckout" ("id", "paymentIntentId", "email", "amount", "currency", "createdAt", "remindedAt", "completedAt", "closedReason")
      VALUES (${uniq("ac")}, ${pi}, 'x@example.test', ${f.amount ?? 24900}, 'eur', ${t0}, ${f.reminded ?? null}, ${f.completed ?? null}, ${f.reason ?? null})`;
  await ac("pi_1", { reminded: t0 + 3 * H, completed: t0 + 6 * H, reason: "paid" }); // odzyskane
  await ac("pi_2", { reminded: t0 + 3 * H });                                         // porzucone po przypomnieniu
  await ac("pi_3", { completed: t0 + H, reason: "superseded" });                      // nie liczone

  // Kody z przypomnien
  await ensureCouponTable();
  const cols = await prisma.$queryRawUnsafe<{ name: string }[]>(`PRAGMA table_info("Coupon")`);
  if (!cols.some((c) => c.name === "source")) await prisma.$executeRawUnsafe(`ALTER TABLE "Coupon" ADD COLUMN "source" TEXT`);
  const iso = new Date(t0).toISOString();
  await prisma.$executeRaw`INSERT INTO "Coupon" (id, code, type, value, active, maxUses, usedCount, createdAt, "source")
    VALUES ('c1', 'BACK5A', 'percent', 5, 1, 1, 1, ${iso}, 'abandoned-checkout-coupon'),
           ('c2', 'BACK5B', 'percent', 5, 1, 1, 0, ${iso}, 'abandoned-checkout-coupon')`;

  // Zdarzenia lejka
  for (let i = 0; i < 6; i++) await recordFunnelEvent({ event: "payment_start", provider: "p24" });
  for (let i = 0; i < 3; i++) await recordFunnelEvent({ event: "payment_start", provider: "stripe" });
  await recordFunnelEvent({ event: "payment_return", provider: "p24", detail: "paid" });
  await recordFunnelEvent({ event: "payment_return", provider: "p24", detail: "pending" });
  await recordFunnelEvent({ event: "payment_return", provider: "stripe", detail: "failed" });
  // odrzucone: zly detail, brak providera
  await recordFunnelEvent({ event: "payment_return", provider: "p24", detail: "hacked" });
  await recordFunnelEvent({ event: "payment_return", detail: "paid" });
});

describe("paymentRecoveryReport", () => {
  it("liczy odzysk per dostawca, pomija 'skipped' i 'p24-settled' jako przypomnienia", async () => {
    const r = await paymentRecoveryReport(30, Date.now() + 1000);
    const p24 = r.providers.find((p) => p.provider === "p24")!;
    expect(p24.ordersCreated).toBe(5);
    expect(p24.paid).toBe(3);
    expect(p24.abandoned).toBe(2);
    expect(p24.remindersSent).toBe(2);
    expect(p24.recovered).toBe(1);
    expect(p24.recoveredRevenue).toEqual({ pln: 89900, eur: 0 });
    expect(p24.paidWithoutReminder).toBe(2);
    expect(p24.autoSettled).toBe(1);
    expect(p24.paymentStarts).toBe(6);
    expect(p24.startToPaidPct).toBe(50);
    expect(p24.recoveryPct).toBe(50);
    expect(p24.abandonPct).toBe(40);
    // mediana z 10 min, 300 min, 180 min
    expect(r.p24MedianMinutesToPay).toBe(180);

    const st = r.providers.find((p) => p.provider === "stripe")!;
    expect(st.ordersCreated).toBe(2);
    expect(st.paid).toBe(1);
    expect(st.remindersSent).toBe(2);
    expect(st.recovered).toBe(1);
    expect(st.recoveredRevenue).toEqual({ pln: 0, eur: 24900 });
    expect(st.abandoned).toBe(1);
    expect(st.paidWithoutReminder).toBe(0);

    expect(r.total.recovered).toBe(2);
    expect(r.total.paymentStarts).toBe(9);
    expect(r.reminderCoupons).toEqual({ issued: 2, used: 1 });
  });

  it("rozklad powrotow z bramek — tylko poprawne detail z providerem", async () => {
    const r = await paymentRecoveryReport(30, Date.now() + 1000);
    expect(r.returns.find((x) => x.provider === "p24")).toMatchObject({ paid: 1, pending: 1, failed: 0, total: 2 });
    expect(r.returns.find((x) => x.provider === "stripe")).toMatchObject({ paid: 0, pending: 0, failed: 1, total: 1 });
  });

  it("GET /api/admin/conversion zwraca pole payments, /payments sam raport", async () => {
    const { GET } = await import("@/app/api/admin/conversion/route");
    const res = await GET(new NextRequest("http://localhost/api/admin/conversion?days=30"));
    const body = await res.json();
    expect(body.payments.total.recovered).toBe(2);
    expect(Array.isArray(body.paymentsBySource)).toBe(true);
    const { GET: GET2 } = await import("@/app/api/admin/conversion/payments/route");
    const res2 = await GET2(new NextRequest("http://localhost/api/admin/conversion/payments?days=7"));
    expect((await res2.json()).days).toBe(7);
  });
});

describe("payment_return i zrodla", () => {
  it("biala lista detail", () => {
    expect(normDetail("payment_return", "paid")).toBe("paid");
    expect(normDetail("payment_return", "failed")).toBe("failed");
    expect(normDetail("payment_return", "x")).toBeUndefined();
    expect(normDetail("payment_return", null)).toBeUndefined();
    expect(reminderSentMs("skipped 2026-12-01T00:00:00.000Z")).toBeNull();
    expect(reminderSentMs("p24-settled 2026-12-01T00:00:00.000Z")).toBeNull();
    expect(reminderSentMs("2026-12-01T00:00:00.000Z")).toBe(Date.parse("2026-12-01T00:00:00.000Z"));
  });

  it("/api/funnel przyjmuje payment_return tylko z providerem", async () => {
    const { POST } = await import("@/app/api/funnel/route");
    const before = await prisma.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*) AS n FROM "FunnelEvent" WHERE "event" = 'payment_return'`;
    const send = (b: object) => POST(new NextRequest("http://localhost/api/funnel", {
      method: "POST", body: JSON.stringify(b), headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0)", "x-real-ip": "10.1.2.3" },
    }));
    await send({ event: "payment_return", provider: "stripe", detail: "paid" });
    await send({ event: "payment_return", detail: "paid" });
    await send({ event: "payment_return", provider: "paypal", detail: "paid" });
    await send({ event: "payment_start" });
    const after = await prisma.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*) AS n FROM "FunnelEvent" WHERE "event" = 'payment_return'`;
    expect(Number(after[0].n) - Number(before[0].n)).toBe(1);
  });

  it("flow mailowe: kanal e-mail + medium 'flow' -> osobny wiersz", () => {
    expect(classify("utm_source=email&utm_medium=flow&utm_campaign=welcome", "")?.channel).toBe("email");
    expect(classifySource("utm_source=email&utm_medium=flow&utm_campaign=welcome", "")).toEqual({ channel: "email", campaign: "welcome", medium: "flow" });
    const rows = paymentsBySource(
      [
        { channel: "email", campaign: "welcome", medium: "flow", provider: "p24", n: 4 },
        { channel: "paid", campaign: "matura", medium: "cpc", provider: "stripe", n: 2 },
        { channel: "direct", campaign: null, medium: null, provider: "p24", n: 5 },
      ],
      [
        { ms: 1, createdMs: 1, channel: "email", campaign: "welcome", medium: "flow", amount: 99900, currency: "pln" },
        { ms: 1, createdMs: 1, channel: "direct", campaign: null, medium: null, amount: 24900, currency: "eur" },
      ],
    );
    const flow = rows.find((r) => r.kind === "flow")!;
    expect(flow).toMatchObject({ key: "welcome", paymentStart: 4, paymentStartP24: 4, paid: 1, revenuePln: 99900, startToPaid: 25 });
    expect(rows.find((r) => r.kind === "campaign")).toMatchObject({ key: "matura", paymentStart: 2, paid: 0 });
    expect(rows.find((r) => r.kind === "channel")).toMatchObject({ key: "direct", paid: 1, revenueEur: 24900 });
  });
});
