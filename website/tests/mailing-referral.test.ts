import { describe, expect, it, vi } from "vitest";
import { sendMail } from "@/lib/mailer";
import {
  REFERRAL_DISCOUNT_PCT, REFERRAL_HOLD_DAYS, REFERRAL_REWARD_TOKENS,
  accrueAffiliateCommission, affiliateCodePct, affiliateDiscountFor, ensureReferralCode,
  grantDueReferralRewards, referralStats, reverseAffiliateCommission,
} from "@/lib/affiliates";
import { checkCouponForCheckout } from "@/lib/coupons";
import { giveConsent } from "@/lib/newsletter";
import { getFlow } from "@/lib/mailing/core";
import { runReferralInvites, runReferralRewards, REFERRAL_INVITE_FLOW, REFERRAL_REWARD_FLOW } from "@/lib/mailing/flows/referral";
import { prisma, seedOrder, uniq } from "./helpers/db";

const DAY = 86_400_000;

async function makeUser(prefix: string) {
  const email = `${uniq(prefix)}@example.test`.toLowerCase();
  const u = await prisma.user.create({ data: { email } });
  return { id: u.id, email };
}

async function paidOrder(user: { id: string | null; email: string }, opts: { createdAt?: Date } = {}) {
  const id = await seedOrder({ amount: 69900, status: "paid", email: user.email, createdAt: opts.createdAt });
  if (user.id) await prisma.order.update({ where: { id }, data: { userId: user.id } });
  return id;
}

async function balance(userId: string): Promise<number> {
  const r = await prisma.$queryRaw<{ b: number | bigint | null }[]>`SELECT "tokenBalance" AS b FROM "User" WHERE "id" = ${userId}`;
  return Number(r[0]?.b ?? 0);
}

async function referrerWithCode() {
  const ref = await makeUser("ref");
  await paidOrder(ref);
  const code = (await ensureReferralCode(ref.id))!;
  return { ...ref, code };
}

describe("kod polecajacy klienta", () => {
  it("powstaje tylko dla konta z oplaconym zamowieniem, raz, w formacie ?ref=", async () => {
    const fresh = await makeUser("nobuy");
    expect(await ensureReferralCode(fresh.id)).toBeNull();

    const ref = await referrerWithCode();
    expect(ref.code).toMatch(/^POLEC[A-Z0-9]{5}$/);
    expect(ref.code).toMatch(/^[A-Z0-9]{4,16}$/); // to samo co normalizeRefCode (?ref=)
    expect(await ensureReferralCode(ref.id)).toBe(ref.code);
    expect(await affiliateCodePct(ref.code)).toBe(REFERRAL_DISCOUNT_PCT);
  });
});

describe("rabat dla znajomego", () => {
  it("nowy kupujacy (konto i gosc) dostaje -5% w polu kuponu", async () => {
    const ref = await referrerWithCode();
    const friend = await makeUser("friend");
    expect(await affiliateDiscountFor(ref.code.toLowerCase(), friend.id)).toEqual({ ok: true, code: ref.code, pct: REFERRAL_DISCOUNT_PCT });
    expect(await affiliateDiscountFor(ref.code, "guest:nowy@example.test")).toMatchObject({ ok: true });

    const d = await checkCouponForCheckout(ref.code, 69900, "pln", friend.id);
    expect(d.ok).toBe(true);
    expect(d.affiliate).toBe(true);
    expect(d.discountCents).toBe(Math.floor((69900 * REFERRAL_DISCOUNT_PCT) / 100));
  });

  it("odmowa: wlasny kod (konto i e-mail goscia) oraz ktos, kto juz kupowal", async () => {
    const ref = await referrerWithCode();
    expect(await affiliateDiscountFor(ref.code, ref.id)).toEqual({ ok: false, self: true });
    expect(await affiliateDiscountFor(ref.code, `guest:${ref.email}`)).toEqual({ ok: false, self: true });
    expect((await checkCouponForCheckout(ref.code, 69900, "pln", ref.id)).ok).toBe(false);

    const old = await makeUser("old");
    await paidOrder(old);
    expect(await affiliateDiscountFor(ref.code, old.id)).toEqual({ ok: false, self: false });
    expect(await affiliateDiscountFor(ref.code, `guest:${old.email}`)).toEqual({ ok: false, self: false });
  });

  it("samopolecenie przy oplaceniu = brak nagrody", async () => {
    const ref = await referrerWithCode();
    const orderId = await seedOrder({ amount: 66405, status: "paid", email: ref.email });
    await accrueAffiliateCommission({ orderId, code: ref.code, units: 1, productNetCents: 66405, currency: "pln", buyerEmail: ref.email });
    const row = await prisma.$queryRaw<{ status: string }[]>`SELECT "status" FROM "ReferralReward" WHERE "orderId" = ${orderId}`;
    expect(row[0]?.status).toBe("rejected");
    expect((await referralStats(ref.id)).friends).toBe(0);
  });
});

describe("nagroda w tokenach", () => {
  it("dopiero po 14 dniach, tylko raz, z mailem serwisowym", async () => {
    const ref = await referrerWithCode();
    const friend = await makeUser("friend");
    const orderId = await paidOrder(friend);
    await accrueAffiliateCommission({ orderId, orderNumber: "KM-1", code: ref.code, units: 1, productNetCents: 66405, currency: "pln", buyerUserId: friend.id, buyerEmail: friend.email });
    // drugi webhook — idempotentnie
    await accrueAffiliateCommission({ orderId, orderNumber: "KM-1", code: ref.code, units: 1, productNetCents: 66405, currency: "pln", buyerUserId: friend.id, buyerEmail: friend.email });

    const before = await balance(ref.id);
    const s = await referralStats(ref.id);
    expect(s).toMatchObject({ friends: 1, pending: 1, tokensPending: REFERRAL_REWARD_TOKENS, tokensEarned: 0 });

    const now = Date.now();
    expect(await grantDueReferralRewards({ now: now + (REFERRAL_HOLD_DAYS - 1) * DAY, referrerId: ref.id })).toHaveLength(0);
    expect(await balance(ref.id)).toBe(before);

    vi.mocked(sendMail).mockClear();
    const sent = await runReferralRewards(now + (REFERRAL_HOLD_DAYS + 1) * DAY);
    expect(sent).toBeGreaterThanOrEqual(1);
    expect(await balance(ref.id)).toBe(before + REFERRAL_REWARD_TOKENS);
    expect(vi.mocked(sendMail).mock.calls.some(([m]) => m.to === ref.email)).toBe(true);

    // ponowny przebieg nic nie dodaje
    await runReferralRewards(now + (REFERRAL_HOLD_DAYS + 2) * DAY);
    expect(await grantDueReferralRewards({ now: now + 30 * DAY, referrerId: ref.id })).toHaveLength(0);
    expect(await balance(ref.id)).toBe(before + REFERRAL_REWARD_TOKENS);
    expect(await referralStats(ref.id)).toMatchObject({ granted: 1, pending: 0, tokensEarned: REFERRAL_REWARD_TOKENS });

    // znajomy nie moze juz uzyc kodu drugi raz
    expect(await affiliateDiscountFor(ref.code, friend.id)).toEqual({ ok: false, self: false });
  });

  it("zwrot/anulowanie przed terminem = brak nagrody", async () => {
    const ref = await referrerWithCode();
    const friend = await makeUser("friend");
    const orderId = await paidOrder(friend);
    await accrueAffiliateCommission({ orderId, code: ref.code, units: 1, productNetCents: 66405, currency: "pln", buyerUserId: friend.id, buyerEmail: friend.email });
    expect(await reverseAffiliateCommission(orderId, "Stripe: zwrot calkowity")).toBe(true);
    const before = await balance(ref.id);
    expect(await grantDueReferralRewards({ now: Date.now() + 20 * DAY, referrerId: ref.id })).toHaveLength(0);
    expect(await balance(ref.id)).toBe(before);
  });

  it("anulowane zamowienie wykryte przy przyznawaniu = brak nagrody", async () => {
    const ref = await referrerWithCode();
    const friend = await makeUser("friend");
    const orderId = await paidOrder(friend);
    await accrueAffiliateCommission({ orderId, code: ref.code, units: 1, productNetCents: 66405, currency: "pln", buyerUserId: friend.id, buyerEmail: friend.email });
    await prisma.order.update({ where: { id: orderId }, data: { fulfillmentStatus: "cancelled" } });
    expect(await grantDueReferralRewards({ now: Date.now() + 20 * DAY, referrerId: ref.id })).toHaveLength(0);
  });
});

describe("flow maili", () => {
  it("zaproszenie: tylko ze zgoda marketingowa, raz na konto, z kodem", async () => {
    const withConsent = await makeUser("inv");
    const noConsent = await makeUser("inv2");
    const placed = new Date(Date.now() - 12 * DAY);
    await paidOrder(withConsent, { createdAt: placed });
    await paidOrder(noConsent, { createdAt: placed });
    await giveConsent(withConsent.email, "order", null);

    vi.mocked(sendMail).mockClear();
    await runReferralInvites();
    const calls = vi.mocked(sendMail).mock.calls.map(([m]) => m);
    const mine = calls.filter((m) => m.to === withConsent.email);
    expect(mine).toHaveLength(1);
    const code = await ensureReferralCode(withConsent.id);
    expect(mine[0].html).toContain(code!);
    expect(mine[0].headers?.["List-Unsubscribe"]).toBeTruthy();
    expect(calls.some((m) => m.to === noConsent.email)).toBe(false);

    vi.mocked(sendMail).mockClear();
    await runReferralInvites();
    expect(vi.mocked(sendMail).mock.calls.some(([m]) => m.to === withConsent.email)).toBe(false);
  });

  it("podglady PL/EN/DE", async () => {
    for (const id of [REFERRAL_INVITE_FLOW, REFERRAL_REWARD_FLOW]) {
      const f = getFlow(id)!;
      expect(f).toBeTruthy();
      const pl = await f.preview("pl");
      const en = await f.preview("en");
      const de = await f.preview("de");
      expect(pl.subject).not.toBe(en.subject);
      expect(de.subject).not.toBe(en.subject);
      expect(pl.html).toContain("<");
    }
    expect(getFlow(REFERRAL_INVITE_FLOW)!.category).toBe("marketing");
    expect(getFlow(REFERRAL_REWARD_FLOW)!.category).toBe("transactional");
  });
});
