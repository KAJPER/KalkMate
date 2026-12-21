// Program partnerski widziany przez klienta — wspolne dla panelu www
// (/api/user/affiliate, /api/user/affiliate/redeem) i aplikacji mobilnej
// (/api/mobile/affiliate). Kwoty zawsze w groszach PLN.

import { prisma } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { getProductCents } from "@/lib/shopPrice";
import { alertAdmin } from "@/lib/checkoutPricing";
import {
  AFFILIATE_TIERS,
  BUYER_DISCOUNT_PCT,
  HOLD_DAYS,
  MIN_CASH_PAYOUT_CENTS,
  MIN_TOKEN_REDEEM_CENTS,
  TOKENS_PER_GROSZ,
  affiliateBalance,
  getAffiliateForUser,
  listCommissions,
  listPayouts,
  nextTier,
  normalizeIban,
  redeemAffiliate,
  tierForUnits,
} from "@/lib/affiliates";

// IBAN w odpowiedzi tylko z ostatnimi 4 cyframi.
function maskIban(iban: string | null): string | null {
  if (!iban) return null;
  return `•••• ${iban.slice(-4)}`;
}

// GET: kod, poziom, saldo, historia prowizji i wyplat.
export async function affiliateSummary(userId: string) {
  const aff = await getAffiliateForUser(userId);
  const [balance, commissions, payouts] = await Promise.all([
    affiliateBalance(userId),
    aff ? listCommissions(userId) : Promise.resolve([]),
    aff ? listPayouts(userId) : Promise.resolve([]),
  ]);
  const now = Date.now();
  const units = balance.units;
  return {
    code: aff?.code ?? null,
    active: aff ? !!Number(aff.active) : false,
    tiers: AFFILIATE_TIERS,
    tier: tierForUnits(units),
    next: nextTier(units),
    units,
    balance,
    commissions: commissions.map((c) => ({
      orderNumber: c.orderNumber,
      units: c.units,
      pct: c.pct,
      amountCents: c.amountCents,
      status: c.status === "reversed" ? "reversed" : c.availableAt > now ? "pending" : "available",
      createdAt: c.createdAt,
      availableAt: c.availableAt,
    })),
    payouts: payouts.map((p) => ({
      kind: p.kind,
      amountCents: p.amountCents,
      tokens: p.tokens,
      status: p.status,
      createdAt: p.createdAt,
      processedAt: p.processedAt,
      ...(p.kind === "cash" ? { iban: maskIban(p.iban) } : {}),
    })),
    config: {
      buyerDiscountPct: BUYER_DISCOUNT_PCT,
      holdDays: HOLD_DAYS,
      minCashCents: MIN_CASH_PAYOUT_CENTS,
      minTokenCents: MIN_TOKEN_REDEEM_CENTS,
      tokensPerGrosz: TOKENS_PER_GROSZ,
      productCents: (await getProductCents()).pln,
    },
    shareUrl: aff ? `https://kalkmate.pl/?ref=${aff.code}` : null,
  };
}

type RedeemBody = { kind?: unknown; amountCents?: unknown; iban?: unknown; holder?: unknown; adult?: unknown } | null;

// Odbior prowizji: tokeny od razu na konto, wyplata na konto bankowe =
// zlecenie dla admina (/admin/partnerzy, przelew reczny).
export async function requestAffiliateRedeem(
  user: { id: string; email: string; emailVerified: Date | null },
  body: RedeemBody,
) {
  if (!user.emailVerified) {
    return { ok: false as const, status: 403, error: "Najpierw potwierdz adres e-mail." };
  }
  const rl = rateLimit(`affiliate-redeem:${user.id}`, 10, 10 * 60_000);
  if (!rl.ok) {
    return { ok: false as const, status: 429, error: `Za duzo prob. Sprobuj za ${Math.ceil(rl.resetMs / 1000)}s.` };
  }
  const kind = body?.kind === "cash" ? "cash" : body?.kind === "tokens" ? "tokens" : null;
  if (!kind) return { ok: false as const, status: 400, error: "Nieprawidlowy rodzaj wyplaty." };

  // Bez kodu nie ma prowizji — nie ma czego wyplacac.
  if (!(await getAffiliateForUser(user.id))) {
    return { ok: false as const, status: 400, error: "Nie masz kodu partnerskiego." };
  }

  const res = await redeemAffiliate(user.id, {
    kind,
    amountCents: Number(body?.amountCents),
    iban: body?.iban,
    holder: body?.holder,
    adult: body?.adult,
  });
  if (!res.ok) return { ok: false as const, status: 400, reason: res.reason, error: res.error };

  if (kind === "cash") {
    const amount = Math.floor(Number(body?.amountCents));
    const zl = (amount / 100).toFixed(2);
    const holder = typeof body?.holder === "string" ? body.holder.trim().slice(0, 120) : "";
    await alertAdmin(`Program partnerski: wyplata ${zl} zl`, [
      `Uzytkownik: ${user.email}`,
      `Kwota: ${zl} zl`,
      `Wlasciciel konta: ${holder}`,
      `IBAN: ${normalizeIban(body?.iban) ?? ""}`,
      `ID zlecenia: ${res.payoutId}`,
      "",
      "https://kalkmate.pl/admin/partnerzy",
    ]);
  }

  let tokenBalance: number | null = null;
  if (res.tokens) {
    // tokenBalance to kolumna raw (poza schema Prisma)
    const rows = await prisma.$queryRaw<{ tokenBalance: bigint | number | null }[]>`
      SELECT "tokenBalance" FROM "User" WHERE "id" = ${user.id} LIMIT 1`.catch(() => []);
    tokenBalance = rows[0]?.tokenBalance != null ? Number(rows[0].tokenBalance) : null;
  }

  return {
    ok: true as const,
    kind,
    payoutId: res.payoutId,
    tokens: res.tokens ?? null,
    tokenBalance,
    balance: await affiliateBalance(user.id),
  };
}
