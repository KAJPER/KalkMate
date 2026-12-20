// Raport "Platnosci i odzyskiwanie" (czesc GET /api/admin/conversion, pole
// "payments"). Co sie dzieje miedzy startem platnosci a oplaceniem i ile
// odzyskuja przypomnienia — per dostawca (P24 / Stripe) i lacznie.
//
// Zrodla (bez nowych danych osobowych — wszystko agregowane):
//   - FunnelEvent (lib/funnel.ts): anonimowe payment_start i payment_return
//     (powrot z bramki: paid / pending / failed) z kolumna provider.
//   - Order + PaymentReminder (lib/paymentReminders.ts): kohorta zamowien P24
//     UTWORZONYCH w okresie. PaymentReminder.sentAt: sam ISO = wyslane
//     przypomnienie; "skipped ..." = pominiete (klient zaplacil inne / zlozyl
//     nowsze); "p24-<wynik> ..." = cron znalazl wplate w P24 (zgubiony webhook).
//   - AbandonedCheckout (lib/abandonedCheckouts.ts): proby Stripe (PaymentIntent)
//     z okresu — zamowienie Stripe powstaje dopiero po wplacie. Wiersze sa
//     kasowane po 30 dniach, wiec dla 90 dni liczby Stripe sa niepelne.
//   - Coupon.source = 'abandoned-checkout-coupon' — kody −5% z przypomnien.
//
// Definicje:
//   odzyskane po przypomnieniu = oplacone, a paidAt (P24) / completedAt (Stripe)
//     pozniej niz wyslanie przypomnienia;
//   porzucone = P24: zamowienie nieoplacone (pending/cancelled); Stripe: proba
//     bez wplaty (bez prob zastapionych nowsza proba tego samego adresu);
//   domkniete automatycznie = P24 oplacone przez cron po odpytaniu API P24
//     (notatka "domknieta automatycznie" albo PaymentReminder "p24-settled").

import { prisma } from "@/lib/db";
import { warsawDay } from "@/app/api/admin/_lib/stats";
import { ensureFunnelTable, lastDaysRange, PAYMENT_RETURN_RESULTS, type PaymentReturnResult } from "@/lib/funnel";
import { CONVERSION_PERIODS } from "@/lib/conversion";

export const REMINDER_COUPON_SOURCE = "abandoned-checkout-coupon";
const STRIPE_RETENTION_DAYS = 30;
// Notatka z settleP24OrderPayment (lib/paymentReminders.ts) — bez polskich znakow.
const AUTO_SETTLED_NOTE = "domknieta automatycznie";

export interface Money { pln: number; eur: number } // grosze / centy

export interface ProviderPayments {
  provider: "p24" | "stripe" | "all";
  label: string;
  paymentStarts: number;       // zdarzenia payment_start
  ordersCreated: number;       // P24: utworzone zamowienia; Stripe: proby (PaymentIntent)
  paid: number;
  paidWithoutReminder: number;
  abandoned: number;
  remindersSent: number;
  recovered: number;
  recoveredRevenue: Money;
  autoSettled: number;
  startToPaidPct: number | null;   // paid / paymentStarts
  abandonPct: number | null;       // abandoned / ordersCreated
  recoveryPct: number | null;      // recovered / remindersSent
}

export interface ReturnRow { provider: "p24" | "stripe"; paid: number; pending: number; failed: number; total: number }

export interface PaymentRecoveryReport {
  days: number;
  period: { fromMs: number; toMs: number; from: string; to: string };
  providers: ProviderPayments[];   // [p24, stripe]
  total: ProviderPayments;
  returns: ReturnRow[];
  reminderCoupons: { issued: number; used: number };
  p24MedianMinutesToPay: number | null;
  stripeRetentionDays: number;
}

const pct = (a: number, b: number): number | null => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
const num = (v: unknown) => Number(v ?? 0);

// createdAt/paidAt w "Order" bywaja INTEGER (ms), TEXT ISO albo Date.
function msOf(v: unknown): number {
  if (v === null || v === undefined) return NaN;
  if (v instanceof Date) return v.getTime();
  if (typeof v === "number" || typeof v === "bigint") return Number(v);
  const s = String(v);
  return /^\d+$/.test(s) ? Number(s) : Date.parse(s);
}

/** sentAt z PaymentReminder -> ms wyslanego przypomnienia albo null (pominiete / domkniete / smieci). */
export function reminderSentMs(sentAt: string | null | undefined): number | null {
  if (!sentAt || !/^\d{4}-\d{2}-\d{2}T/.test(sentAt)) return null;
  const ms = Date.parse(sentAt);
  return Number.isFinite(ms) ? ms : null;
}

async function tableExists(name: string): Promise<boolean> {
  const r = await prisma.$queryRaw<{ n: number | bigint }[]>`
    SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ${name}`;
  return num(r[0]?.n) > 0;
}

function emptyRow(provider: ProviderPayments["provider"], label: string): ProviderPayments {
  return {
    provider, label, paymentStarts: 0, ordersCreated: 0, paid: 0, paidWithoutReminder: 0, abandoned: 0,
    remindersSent: 0, recovered: 0, recoveredRevenue: { pln: 0, eur: 0 }, autoSettled: 0,
    startToPaidPct: null, abandonPct: null, recoveryPct: null,
  };
}

function withRates(r: ProviderPayments): ProviderPayments {
  return {
    ...r,
    startToPaidPct: pct(r.paid, r.paymentStarts),
    abandonPct: pct(r.abandoned, r.ordersCreated),
    recoveryPct: pct(r.recovered, r.remindersSent),
  };
}

function addMoney(m: Money, amount: number, currency: string | null | undefined) {
  if ((currency || "pln").toLowerCase() === "eur") m.eur += Number(amount) || 0;
  else m.pln += Number(amount) || 0;
}

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

interface P24Row {
  id: string; status: string; fulfillmentStatus: string | null; amount: number | bigint; currency: string | null;
  createdAt: unknown; paidAt: unknown; autoNote: number | bigint | null; sentAt: string | null;
}

async function p24Cohort(fromMs: number, toMs: number) {
  const row = emptyRow("p24", "Przelewy24 (BLIK / przelew)");
  const minutes: number[] = [];
  const hasReminders = await tableExists("PaymentReminder");
  const reminderJoin = hasReminders
    ? `LEFT JOIN "PaymentReminder" r ON r."orderId" = o.id`
    : "";
  const sentCol = hasReminders ? `r."sentAt"` : "NULL";
  // createdAt INTEGER (ms) albo TEXT ISO — jak w paymentReminders.ts.
  const rows = await prisma.$queryRawUnsafe<P24Row[]>(`
    SELECT o.id, o.status, o."fulfillmentStatus", o.amount, o.currency, o."createdAt", o."paidAt",
           (CASE WHEN o."adminNotes" LIKE '%${AUTO_SETTLED_NOTE}%' THEN 1 ELSE 0 END) AS "autoNote",
           ${sentCol} AS "sentAt"
    FROM "Order" o ${reminderJoin}
    WHERE o."paymentProvider" = 'p24' AND (
      (typeof(o."createdAt") IN ('integer', 'real') AND o."createdAt" >= ?1 AND o."createdAt" < ?2)
      OR (typeof(o."createdAt") = 'text' AND o."createdAt" >= ?3 AND o."createdAt" < ?4))`,
    fromMs, toMs, new Date(fromMs).toISOString(), new Date(toMs).toISOString());
  for (const o of rows) {
    row.ordersCreated++;
    const isPaid = o.status === "paid";
    const sent = reminderSentMs(o.sentAt);
    if (sent !== null) row.remindersSent++;
    if (num(o.autoNote) > 0 || (o.sentAt ?? "").startsWith("p24-settled")) row.autoSettled += isPaid ? 1 : 0;
    if (!isPaid) {
      row.abandoned++;
      continue;
    }
    // Oplacone, ale pozniej zwrocone/anulowane — jak w lejku: nie liczymy jako sprzedaz.
    if (o.fulfillmentStatus === "cancelled") continue;
    row.paid++;
    const created = msOf(o.createdAt);
    const paidAt = msOf(o.paidAt);
    if (Number.isFinite(created) && Number.isFinite(paidAt) && paidAt >= created) minutes.push((paidAt - created) / 60_000);
    if (sent !== null && Number.isFinite(paidAt) && paidAt > sent) {
      row.recovered++;
      addMoney(row.recoveredRevenue, Number(o.amount), o.currency);
    } else {
      row.paidWithoutReminder++;
    }
  }
  const med = median(minutes);
  return { row, medianMinutes: med === null ? null : Math.round(med * 10) / 10 };
}

async function stripeCohort(fromMs: number, toMs: number): Promise<ProviderPayments> {
  const row = emptyRow("stripe", "Stripe (karta / zagranica)");
  // Oplacone: zamowienie Stripe powstaje w webhooku po wplacie (createdAt ≈ oplacenie).
  const paid = await prisma.$queryRawUnsafe<{ n: number | bigint }[]>(`
    SELECT COUNT(*) AS n FROM "Order"
    WHERE "paymentProvider" = 'stripe' AND status = 'paid' AND COALESCE("fulfillmentStatus", '') <> 'cancelled' AND (
      (typeof("createdAt") IN ('integer', 'real') AND "createdAt" >= ?1 AND "createdAt" < ?2)
      OR (typeof("createdAt") = 'text' AND "createdAt" >= ?3 AND "createdAt" < ?4))`,
    fromMs, toMs, new Date(fromMs).toISOString(), new Date(toMs).toISOString());
  row.paid = num(paid[0]?.n);

  if (await tableExists("AbandonedCheckout")) {
    const rows = await prisma.$queryRaw<{
      amount: number | bigint; currency: string; remindedAt: number | bigint | null;
      completedAt: number | bigint | null; closedReason: string | null;
    }[]>`
      SELECT "amount", "currency", "remindedAt", "completedAt", "closedReason" FROM "AbandonedCheckout"
      WHERE "createdAt" >= ${fromMs} AND "createdAt" < ${toMs}
        AND COALESCE("closedReason", '') <> 'superseded'`;
    let recoveredPaid = 0;
    for (const r of rows) {
      row.ordersCreated++;
      const reason = r.closedReason ?? "";
      const paidAttempt = reason === "paid" || reason === "paid_other" || reason === "order_paid" || reason.startsWith("pi_");
      const reminded = r.remindedAt !== null && r.remindedAt !== undefined;
      if (reminded) row.remindersSent++;
      if (!paidAttempt) {
        row.abandoned++;
        continue;
      }
      if (reminded && r.completedAt !== null && Number(r.completedAt) > Number(r.remindedAt)) {
        row.recovered++;
        recoveredPaid++;
        addMoney(row.recoveredRevenue, Number(r.amount), r.currency);
      }
    }
    row.paidWithoutReminder = Math.max(0, row.paid - recoveredPaid);
  } else {
    row.paidWithoutReminder = row.paid;
  }
  return row;
}

export async function paymentRecoveryReport(daysRaw: number, now: number = Date.now()): Promise<PaymentRecoveryReport> {
  const days = (CONVERSION_PERIODS as readonly number[]).includes(daysRaw) ? daysRaw : 30;
  const { fromMs, toMs } = lastDaysRange(days, now);
  await ensureFunnelTable();

  const [events, p24, stripe] = await Promise.all([
    prisma.$queryRaw<{ event: string; provider: string | null; detail: string | null; n: number | bigint }[]>`
      SELECT "event", "provider", "detail", COUNT(*) AS n FROM "FunnelEvent"
      WHERE "createdAt" >= ${fromMs} AND "createdAt" < ${toMs} AND "event" IN ('payment_start', 'payment_return')
      GROUP BY "event", "provider", "detail"`,
    p24Cohort(fromMs, toMs),
    stripeCohort(fromMs, toMs),
  ]);

  const returns: Record<"p24" | "stripe", ReturnRow> = {
    p24: { provider: "p24", paid: 0, pending: 0, failed: 0, total: 0 },
    stripe: { provider: "stripe", paid: 0, pending: 0, failed: 0, total: 0 },
  };
  let startsUnknown = 0;
  for (const e of events) {
    const n = num(e.n);
    const prov = e.provider === "p24" || e.provider === "stripe" ? e.provider : null;
    if (e.event === "payment_start") {
      if (prov === "p24") p24.row.paymentStarts += n;
      else if (prov === "stripe") stripe.paymentStarts += n;
      else startsUnknown += n;
    } else if (prov && (PAYMENT_RETURN_RESULTS as readonly string[]).includes(e.detail ?? "")) {
      returns[prov][e.detail as PaymentReturnResult] += n;
      returns[prov].total += n;
    }
  }

  // Kody z przypomnien (wydane w okresie / z nich uzyte).
  let reminderCoupons = { issued: 0, used: 0 };
  try {
    const cols = await prisma.$queryRawUnsafe<{ name: string }[]>(`PRAGMA table_info("Coupon")`);
    if (cols.some((c) => c.name === "source")) {
      const r = await prisma.$queryRaw<{ issued: number | bigint; used: number | bigint | null }[]>`
        SELECT COUNT(*) AS issued, SUM(CASE WHEN "usedCount" > 0 THEN 1 ELSE 0 END) AS used
        FROM "Coupon" WHERE "source" = ${REMINDER_COUPON_SOURCE}
          AND "createdAt" >= ${new Date(fromMs).toISOString()} AND "createdAt" < ${new Date(toMs).toISOString()}`;
      reminderCoupons = { issued: num(r[0]?.issued), used: num(r[0]?.used) };
    }
  } catch (e) {
    console.error("[paymentRecovery] coupons read failed:", e);
  }

  const providers = [withRates(p24.row), withRates(stripe)];
  const total = emptyRow("all", "Łącznie");
  for (const r of providers) {
    for (const k of ["paymentStarts", "ordersCreated", "paid", "paidWithoutReminder", "abandoned", "remindersSent", "recovered", "autoSettled"] as const) {
      total[k] += r[k];
    }
    total.recoveredRevenue.pln += r.recoveredRevenue.pln;
    total.recoveredRevenue.eur += r.recoveredRevenue.eur;
  }
  total.paymentStarts += startsUnknown; // stare zdarzenia bez providera

  return {
    days,
    period: { fromMs, toMs, from: warsawDay(fromMs), to: warsawDay(Math.max(fromMs, toMs - 1)) },
    providers,
    total: withRates(total),
    returns: [returns.p24, returns.stripe],
    reminderCoupons,
    p24MedianMinutesToPay: p24.medianMinutes,
    stripeRetentionDays: STRIPE_RETENTION_DAYS,
  };
}
