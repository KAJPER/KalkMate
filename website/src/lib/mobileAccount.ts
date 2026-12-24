// Dane konta KalkMate dla aplikacji mobilnej (/api/mobile/**). Te same zrodla
// i te same pola co panel www (/panel, /api/user/**) — bez danych wewnetrznych
// (notatki admina, ID platnosci, sekrety urzadzen, kody AI).

import { prisma } from "@/lib/db";
import { parseOrderUnitsRow } from "@/lib/orderPersonalization";
import { resolveCarrier } from "@/lib/carriers";
import { listNotes } from "@/lib/notes";
import { capturesForSolves } from "@/lib/captures";
import { figuresForSolves } from "@/lib/solveFigures";
import { listTokenPurchasesByUser } from "@/lib/tokenPurchases";
import { readLicenseTokensGrantedAt } from "@/lib/licenseTokens";
import { LICENSE_TOKENS, MIN_TOKENS_FOR_AI } from "@/lib/tokenGrants";
import { consentStatus } from "@/lib/newsletter";
import { getAffiliateMailPrefs } from "@/lib/mailing/affiliateMailPrefs";
import {
  REFERRAL_DISCOUNT_PCT,
  REFERRAL_HOLD_DAYS,
  REFERRAL_REWARD_TOKENS,
  ensureReferralCode,
  getAffiliateForUser,
  grantDueReferralRewards,
  listPayouts,
  referralStats,
} from "@/lib/affiliates";

async function readTokenBalance(userId: string): Promise<number> {
  const rows = await prisma.$queryRaw<{ tokenBalance: bigint | number | null }[]>`
    SELECT "tokenBalance" FROM "User" WHERE "id" = ${userId} LIMIT 1`.catch(() => []);
  return Number(rows[0]?.tokenBalance ?? 0);
}

// ---------------------------------------------------------------------------
// Profil
// ---------------------------------------------------------------------------
export async function mobileProfile(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, name: true, emailVerified: true, createdAt: true, password: true },
  });
  if (!user) return null;
  const accounts = await prisma.account.findMany({ where: { userId }, select: { provider: true } });
  const providers = [...new Set(accounts.map((a) => a.provider))];
  const aff = await getAffiliateForUser(userId).catch(() => null);
  const deviceCount = await prisma.device.count({ where: { userId } });
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    emailVerified: !!user.emailVerified,
    createdAt: user.createdAt,
    hasPassword: !!user.password,
    providers,
    privateRelayEmail: user.email.endsWith("@privaterelay.appleid.com"),
    tokenBalance: await readTokenBalance(userId),
    isAffiliate: !!aff,
    deviceCount,
  };
}

export const NAME_MAX = 100;

export async function updateProfileName(userId: string, raw: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  if (raw !== null && typeof raw !== "string") return { ok: false, error: "Nieprawidłowe imię" };
  const name = (raw ?? "").trim();
  if (name.length > NAME_MAX) return { ok: false, error: `Imię może mieć maksymalnie ${NAME_MAX} znaków` };
  await prisma.user.update({ where: { id: userId }, data: { name: name || null } });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Zamowienia + os czasu realizacji
// ---------------------------------------------------------------------------
const ORDER_SELECT = {
  id: true,
  orderNumber: true,
  status: true,
  fulfillmentStatus: true,
  customerName: true,
  pickupPoint: true,
  pickupPointAddress: true,
  customerAddressStreet: true,
  customerAddressPostcode: true,
  customerAddressCity: true,
  customerCountry: true,
  amount: true,
  currency: true,
  trackingNumber: true,
  createdAt: true,
  paidAt: true,
  shippedAt: true,
  deliveredAt: true,
  invoiceSentAt: true,
} as const;

export type OrderStage = "placed" | "paid" | "packing" | "shipped" | "delivered" | "cancelled";

export function orderTimeline(o: {
  status: string;
  fulfillmentStatus: string | null;
  createdAt: Date;
  paidAt: Date | null;
  shippedAt: Date | null;
  deliveredAt: Date | null;
}): { stage: OrderStage; steps: { key: Exclude<OrderStage, "cancelled">; done: boolean; at: string | null }[] } {
  const f = o.fulfillmentStatus || "unfulfilled";
  const paid = o.status === "paid" || !!o.paidAt;
  const cancelled = f === "cancelled" || (!paid && (o.status === "cancelled" || o.status === "failed" || o.status === "expired"));
  const delivered = !!o.deliveredAt || f === "delivered";
  const shipped = delivered || !!o.shippedAt || f === "shipped" || f === "fulfilled";
  const packing = shipped || f === "packing";
  const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);
  const steps = [
    { key: "placed" as const, done: true, at: iso(o.createdAt) },
    { key: "paid" as const, done: paid, at: iso(o.paidAt) },
    { key: "packing" as const, done: packing, at: null },
    { key: "shipped" as const, done: shipped, at: iso(o.shippedAt) },
    { key: "delivered" as const, done: delivered, at: iso(o.deliveredAt) },
  ];
  const stage: OrderStage = cancelled
    ? "cancelled"
    : delivered
      ? "delivered"
      : shipped
        ? "shipped"
        : packing
          ? "packing"
          : paid
            ? "paid"
            : "placed";
  return { stage, steps };
}

export async function mobileOrders(user: { id: string; email: string }) {
  const orders = await prisma.order.findMany({
    where: { OR: [{ userId: user.id }, { customerEmail: user.email }] },
    orderBy: { createdAt: "desc" },
    select: ORDER_SELECT,
    take: 100,
  });
  // Liczba sztuk, imiona na etykiety i przewoznik — kolumny raw SQL poza Prisma
  // (SELECT * dziala tez na starej bazie bez tych kolumn).
  const extra = new Map<string, { quantity: number; names: string[]; carrier: string | null }>();
  if (orders.length) {
    try {
      const placeholders = orders.map(() => "?").join(",");
      const rows = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
        `SELECT * FROM "Order" WHERE id IN (${placeholders})`,
        ...orders.map((o) => o.id),
      );
      for (const r of rows) {
        const u = parseOrderUnitsRow(r as Parameters<typeof parseOrderUnitsRow>[0]);
        extra.set(String(r.id), {
          quantity: Math.max(1, Math.floor(Number(u.quantity) || 1)),
          names: (u.units ?? []).map((x) => x.name).filter(Boolean),
          carrier: typeof r.shippingCarrier === "string" ? r.shippingCarrier : null,
        });
      }
    } catch (e) {
      console.error("[mobile/orders] extra fetch failed:", e);
    }
  }
  return orders.map((o) => {
    const x = extra.get(o.id);
    const carrier = resolveCarrier({ carrier: x?.carrier, trackingNumber: o.trackingNumber, pickupPoint: o.pickupPoint });
    return {
      id: o.id,
      orderNumber: o.orderNumber,
      status: o.status,
      fulfillmentStatus: o.fulfillmentStatus,
      amount: o.amount,
      currency: (o.currency || "pln").toLowerCase(),
      quantity: x?.quantity ?? 1,
      personalizedNames: x?.names ?? [],
      createdAt: o.createdAt,
      paidAt: o.paidAt,
      shippedAt: o.shippedAt,
      deliveredAt: o.deliveredAt,
      invoiceSent: !!o.invoiceSentAt,
      delivery: {
        name: o.customerName,
        pickupPoint: o.pickupPoint,
        pickupPointAddress: o.pickupPointAddress,
        street: o.customerAddressStreet,
        postcode: o.customerAddressPostcode,
        city: o.customerAddressCity,
        country: o.customerCountry,
      },
      tracking: o.trackingNumber
        ? { number: o.trackingNumber, carrier: carrier.name, url: carrier.trackUrl }
        : null,
      ...orderTimeline(o),
    };
  });
}

// ---------------------------------------------------------------------------
// Tokeny AI: saldo, doladowania, zuzycie (liczba rozwiazan dziennie)
// ---------------------------------------------------------------------------
const USAGE_DAYS = 30;

export async function mobileTokens(userId: string) {
  const balance = await readTokenBalance(userId);
  const credits: { kind: "license" | "topup" | "affiliate"; tokens: number; at: string | null }[] = [];

  const license =
    (await prisma.license.findFirst({ where: { claimedByUserId: userId } })) ??
    (await prisma.license.findFirst({ where: { usedBy: userId } }));
  if (license) {
    const at = await readLicenseTokensGrantedAt(license.id).catch(() => null);
    if (at) credits.push({ kind: "license", tokens: LICENSE_TOKENS, at });
  }
  for (const p of await listTokenPurchasesByUser(userId).catch(() => [])) {
    credits.push({ kind: "topup", tokens: Number(p.tokens), at: p.paidAt ?? p.createdAt });
  }
  for (const p of await listPayouts(userId).catch(() => [])) {
    if (p.kind === "tokens" && p.tokens) {
      credits.push({ kind: "affiliate", tokens: Number(p.tokens), at: new Date(p.createdAt).toISOString() });
    }
  }
  credits.sort((a, b) => String(b.at ?? "").localeCompare(String(a.at ?? "")));

  const since = new Date(Date.now() - USAGE_DAYS * 24 * 60 * 60_000);
  const solves = await prisma.deviceSolve.findMany({
    where: { userId, createdAt: { gte: since } },
    select: { createdAt: true },
  });
  const byDay = new Map<string, number>();
  for (const s of solves) {
    const day = new Date(s.createdAt).toISOString().slice(0, 10);
    byDay.set(day, (byDay.get(day) ?? 0) + 1);
  }
  const usage = [...byDay.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([day, count]) => ({ day, solves: count }));
  const ref = await referralStats(userId).catch(() => null);

  return {
    balance,
    minForAi: MIN_TOKENS_FOR_AI,
    // Typowe zadanie maturalne ~800 tokenow * mnoznik modelu (panel www: ~4x).
    estimatedTasks: Math.floor(balance / 3200),
    credits,
    referralTokens: ref?.tokensEarned ?? 0,
    usage,
    usageDays: USAGE_DAYS,
    solvesInPeriod: solves.length,
  };
}

// ---------------------------------------------------------------------------
// Historia rozwiazan z kalkulatora, notatki, sprawdziany
// ---------------------------------------------------------------------------
export async function mobileSolves(userId: string, limitRaw: string | null, beforeRaw: string | null) {
  const limit = Math.min(100, Math.max(1, parseInt(limitRaw || "30", 10) || 30));
  const before = beforeRaw ? new Date(beforeRaw) : null;
  const items = await prisma.deviceSolve.findMany({
    where: { userId, ...(before && !isNaN(before.getTime()) ? { createdAt: { lt: before } } : {}) },
    orderBy: { createdAt: "desc" },
    take: limit + 1,
    select: { id: true, deviceId: true, mode: true, question: true, answer: true, createdAt: true },
  });
  const more = items.length > limit;
  const page = items.slice(0, limit);
  // Zdjecie zadania: nazwa pliku dla GET /api/mobile/captures/<plik>; null = zadanie
  // z tekstu albo zdjecie juz skasowane (retencja). Blad nie blokuje historii.
  const photos = await capturesForSolves(userId, items.filter((s) => s.mode !== "text")).catch((e) => {
    console.error("[mobile/solves] captures failed:", e);
    return new Map<string, string>();
  });
  // Rysunki w miejsce podpisow "[Rysunek]" w `answer` (n-ty podpis = n-ty element).
  const figures = await figuresForSolves(page.map((s) => s.id)).catch((e) => {
    console.error("[mobile/solves] figures failed:", e);
    return new Map<string, string[]>();
  });
  const withExtras = page.map((s) => ({ ...s, photo: photos.get(s.id) ?? null, figures: figures.get(s.id) ?? [] }));
  return { items: withExtras, nextBefore: more ? page[page.length - 1].createdAt.toISOString() : null };
}

export async function mobileNotes(userId: string) {
  return (await listNotes(userId)).map((n) => ({
    id: n.id,
    title: n.title,
    content: n.content,
    position: n.position,
    updatedAt: n.updatedAt,
  }));
}

export async function mobileTests(userId: string) {
  const tests = await prisma.test.findMany({
    where: { userId },
    orderBy: [{ position: "asc" }, { updatedAt: "desc" }],
    select: { id: true, title: true, content: true, position: true, updatedAt: true },
  });
  return tests;
}

// ---------------------------------------------------------------------------
// Polec znajomemu
// ---------------------------------------------------------------------------
export async function mobileReferral(userId: string) {
  await grantDueReferralRewards({ referrerId: userId }).catch((e) => console.error("[mobile/referral] grant failed:", e));
  const code = await ensureReferralCode(userId);
  const stats = await referralStats(userId);
  return {
    code,
    eligible: !!code,
    shareUrl: code ? `https://kalkmate.pl/?ref=${code}` : null,
    stats: {
      friends: stats.friends,
      pending: stats.pending,
      granted: stats.granted,
      tokensEarned: stats.tokensEarned,
      tokensPending: stats.tokensPending,
      nextRewardAt: stats.nextRewardAt,
    },
    config: { discountPct: REFERRAL_DISCOUNT_PCT, holdDays: REFERRAL_HOLD_DAYS, rewardTokens: REFERRAL_REWARD_TOKENS },
  };
}

// ---------------------------------------------------------------------------
// Powiadomienia e-mail / zgoda marketingowa
// ---------------------------------------------------------------------------
export async function mobileNotifications(user: { id: string; email: string }) {
  const consent = await consentStatus(user.email);
  const aff = await getAffiliateForUser(user.id).catch(() => null);
  return {
    marketing: consent.consent,
    marketingConsentedAt: consent.consentedAt,
    affiliateSummaries: aff ? (await getAffiliateMailPrefs(user.id)).summaries : null,
  };
}
