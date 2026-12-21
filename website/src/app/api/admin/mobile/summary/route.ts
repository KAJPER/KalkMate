import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAdminAuth } from "@/lib/admin-auth";
import { ORDER_VIEWS } from "@/lib/adminOrderViews";
import { paymentRecoveryReport } from "@/lib/paymentRecovery";
import { paidOrdersBetween, periodRange } from "@/lib/mcp/tools/stats";
import { lastDaysRange } from "@/lib/funnel";
import { cachedStats, warsawDay } from "@/app/api/admin/_lib/stats";
import { apnsConfigured } from "@/lib/apns";

// GET /api/admin/mobile/summary — lekki pakiet dla ekranu glownego aplikacji
// admina na iPhone (ios/). Kwoty w groszach/centach (jak w /api/admin/orders),
// PLN i EUR osobno. Bez danych osobowych poza numerami zamowien.
//
// {
//   generatedAt, push: { configured },
//   sales: { today|days7|days30: { orders, revenue: { pln, eur } } },   // oplacone, bez anulowanych
//   toShip: { total, byStatus: { unfulfilled, in_progress, packing }, oldestDays,
//             oldest: [{ id, orderNumber, waitingDays, fulfillmentStatus }] }  // max 5, od najstarszego
//   unpaid,                                    // nieoplacone, nieanulowane (zakladka "unpaid")
//   conversion7d: { paymentStarts, paid, startToPaidPct },
//   recovered30d: { orders, revenue: { pln, eur }, remindersSent, recoveryPct }
// }
//
// Szczegoly zamowien: /api/admin/orders?view=to_ship&sort=oldest i /api/admin/orders/{id}.

const DAY = 86_400_000;
const TO_SHIP_STATUSES = ["unfulfilled", "in_progress", "packing"] as const;

interface Bucket { orders: number; revenue: { pln: number; eur: number } }
const bucket = (): Bucket => ({ orders: 0, revenue: { pln: 0, eur: 0 } });

async function sales(now: number) {
  const { fromMs } = lastDaysRange(30, now);
  const todayFrom = periodRange("today", now).fromMs;
  const from7 = lastDaysRange(7, now).fromMs;
  const orders = await paidOrdersBetween(fromMs, now);
  const out = { today: bucket(), days7: bucket(), days30: bucket() };
  for (const o of orders) {
    const targets = [out.days30];
    if (o.ms >= from7) targets.push(out.days7);
    if (o.ms >= todayFrom) targets.push(out.today);
    for (const b of targets) {
      b.orders++;
      if (o.currency === "eur") b.revenue.eur += o.amount;
      else b.revenue.pln += o.amount;
    }
  }
  return out;
}

async function toShip(now: number) {
  const rows = await prisma.order.findMany({
    where: ORDER_VIEWS.to_ship,
    select: { id: true, orderNumber: true, paidAt: true, createdAt: true, fulfillmentStatus: true },
  });
  const byStatus: Record<(typeof TO_SHIP_STATUSES)[number], number> = { unfulfilled: 0, in_progress: 0, packing: 0 };
  for (const r of rows) {
    if ((TO_SHIP_STATUSES as readonly string[]).includes(r.fulfillmentStatus)) byStatus[r.fulfillmentStatus as keyof typeof byStatus]++;
  }
  const since = (r: (typeof rows)[number]) => (r.paidAt ?? r.createdAt).getTime();
  rows.sort((a, b) => since(a) - since(b));
  const oldest = rows.slice(0, 5).map((r) => ({
    id: r.id,
    orderNumber: r.orderNumber,
    waitingDays: Math.max(0, Math.floor((now - since(r)) / DAY)),
    fulfillmentStatus: r.fulfillmentStatus,
  }));
  return { total: rows.length, byStatus, oldestDays: oldest[0]?.waitingDays ?? null, oldest };
}

export async function GET(request: NextRequest) {
  const authErr = await requireAdminAuth(request);
  if (authErr) return authErr;
  const now = Date.now();
  try {
    // Raporty platnosci sa ciezsze (lejek + kohorty) — cache 60 s, wspolny z panelem.
    const [salesData, toShipData, unpaid, rec7, rec30] = await Promise.all([
      sales(now),
      toShip(now),
      prisma.order.count({ where: ORDER_VIEWS.unpaid }),
      cachedStats(`mobile:recovery:7:${warsawDay(now)}`, () => paymentRecoveryReport(7, now)),
      cachedStats(`mobile:recovery:30:${warsawDay(now)}`, () => paymentRecoveryReport(30, now)),
    ]);
    return NextResponse.json({
      generatedAt: new Date(now).toISOString(),
      push: { configured: apnsConfigured() },
      sales: salesData,
      toShip: toShipData,
      unpaid,
      conversion7d: {
        paymentStarts: rec7.total.paymentStarts,
        paid: rec7.total.paid,
        startToPaidPct: rec7.total.startToPaidPct,
      },
      recovered30d: {
        orders: rec30.total.recovered,
        revenue: rec30.total.recoveredRevenue,
        remindersSent: rec30.total.remindersSent,
        recoveryPct: rec30.total.recoveryPct,
      },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[admin/mobile/summary]", e);
    return NextResponse.json({ error: "Nie udało się policzyć podsumowania" }, { status: 500 });
  }
}
