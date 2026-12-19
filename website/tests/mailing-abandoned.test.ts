import { beforeEach, describe, expect, it, vi } from "vitest";

// Stripe: kazdy PaymentIntent "porzucony" (bez sieci).
vi.mock("@/lib/stripe", () => ({
  stripe: { paymentIntents: { retrieve: vi.fn(async () => ({ status: "requires_payment_method" })) } },
}));

import { sendMail } from "@/lib/mailer";
import { recordCheckoutStart, sendAbandonedCheckoutReminders, sendAbandonedCouponLastCalls } from "@/lib/abandonedCheckouts";
import { checkCouponForCheckout, computeDiscount, getCoupon, type CouponRow } from "@/lib/coupons";
import { quoteCheckout } from "@/lib/checkoutPricing";
import { giveConsent } from "@/lib/newsletter";
import { setFlowEnabled } from "@/lib/mailing/core";
import {
  ABANDONED_COUPON_FLOW_ID, abandonedCouponFor, recentAbandonedCoupon,
} from "@/lib/mailing/flows/abandoned";
import { prisma, uniq } from "./helpers/db";

const mail = vi.mocked(sendMail);
const HOUR = 3600_000;
const DAY = 24 * HOUR;

function addr(prefix: string): string {
  return `${uniq(prefix).toLowerCase()}@example.test`;
}

// Porzucona proba sprzed `hoursAgo` godzin.
async function abandon(email: string, hoursAgo = 3): Promise<string> {
  const pi = `pi_${uniq("t").replace(/[^a-z0-9]/gi, "")}`;
  await recordCheckoutStart({
    paymentIntentId: pi, email, name: "Anna Test", lang: "en", country: "DE", amount: 18900, currency: "eur", quantity: 1,
  });
  await prisma.$executeRaw`UPDATE "AbandonedCheckout" SET "createdAt" = ${Date.now() - hoursAgo * HOUR} WHERE "paymentIntentId" = ${pi}`;
  return pi;
}

async function couponsFor(email: string) {
  return prisma.$queryRaw<{ code: string; value: number; maxUses: number; expiresAt: string; email: string; source: string }[]>`
    SELECT code, value, maxUses, expiresAt, "email", "source" FROM Coupon WHERE "email" = ${email}`;
}

beforeEach(async () => {
  mail.mockClear();
  // Kazdy test zaczyna z czysta lista porzuconych (limit "1 na adres na 7 dni" jest per adres).
  await prisma.$executeRawUnsafe(`DELETE FROM "AbandonedCheckout"`).catch(() => {});
});

describe("porzucona platnosc: kod tylko dla zgody marketingowej", () => {
  it("bez zgody: zwykle przypomnienie, bez kodu", async () => {
    const email = addr("nocons");
    const pi = await abandon(email);
    const r = await sendAbandonedCheckoutReminders();
    expect(r.sent).toContain(pi);
    expect(r.sentWithCoupon).not.toContain(pi);
    expect(await couponsFor(email)).toHaveLength(0);
    const call = mail.mock.calls.find((c) => c[0].to === email)!;
    expect(call[0].html).not.toMatch(/WROC-/);
    expect(call[0].subject).not.toMatch(/%/);
  });

  it("ze zgoda: kod −5%, jednorazowy, max 4 dni, przypiety do adresu, data w tresci", async () => {
    const email = addr("cons");
    await giveConsent(email, "order");
    const pi = await abandon(email);
    const before = Date.now();
    const r = await sendAbandonedCheckoutReminders();
    expect(r.sentWithCoupon).toContain(pi);
    const rows = await couponsFor(email);
    expect(rows).toHaveLength(1);
    const c = rows[0];
    expect(Number(c.value)).toBe(5);
    expect(Number(c.maxUses)).toBe(1);
    expect(c.source).toBe(ABANDONED_COUPON_FLOW_ID);
    expect(c.code).toMatch(/^WROC-[A-Z0-9]{6}$/);
    const exp = Date.parse(c.expiresAt);
    expect(exp - before).toBeLessThanOrEqual(4 * DAY + 60_000);
    expect(exp - before).toBeGreaterThan(4 * DAY - 60_000);
    const call = mail.mock.calls.find((x) => x[0].to === email)!;
    expect(call[0].html).toContain(c.code);
    expect(call[0].html).toContain(email); // "only for <adres>"
    expect(call[0].html).toMatch(/Valid until/);
    expect(call[0].headers?.["List-Unsubscribe"]).toBeTruthy();
  });

  it("flow z kodem wylaczony w panelu -> osoba ze zgoda dostaje zwykle przypomnienie", async () => {
    const email = addr("off");
    await giveConsent(email, "order");
    await setFlowEnabled(ABANDONED_COUPON_FLOW_ID, false);
    try {
      const pi = await abandon(email);
      const r = await sendAbandonedCheckoutReminders();
      expect(r.sent).toContain(pi);
      expect(r.sentWithCoupon).not.toContain(pi);
      expect(await couponsFor(email)).toHaveLength(0);
    } finally {
      await setFlowEnabled(ABANDONED_COUPON_FLOW_ID, true);
    }
  });
});

describe("kod przypiety do e-maila", () => {
  it("inny adres / brak adresu -> reason email; ten sam (inna wielkosc liter) -> ok", async () => {
    const email = addr("lock");
    const c = await abandonedCouponFor(email);
    expect(c).toBeTruthy();
    const other = await checkCouponForCheckout(c!.code, 16900, "eur", null, "someone.else@example.test");
    expect(other).toMatchObject({ ok: false, reasonCode: "email" });
    const none = await checkCouponForCheckout(c!.code, 16900, "eur", null, null);
    expect(none).toMatchObject({ ok: false, reasonCode: "email" });
    expect(none.reason).toMatch(/wpisz go najpierw/);
    const same = await checkCouponForCheckout(c!.code, 16900, "eur", null, `  ${email.toUpperCase()} `);
    expect(same.ok).toBe(true);
    expect(same.discountCents).toBe(Math.floor(16900 * 0.05));

    // Ostateczna walidacja serwera (create-payment-intent / p24) — quoteCheckout.
    const q1 = await quoteCheckout({ country: "DE", couponCode: c!.code, email: "x@example.test" });
    expect(q1).toMatchObject({ ok: false, reason: "email" });
    const q2 = await quoteCheckout({ country: "DE", couponCode: c!.code, email });
    expect(q2.ok).toBe(true);
  });

  it("kupony bez emaila dzialaja jak dotad; pelny timestamp ISO w expiresAt", async () => {
    const row = (o: Partial<CouponRow>): CouponRow => ({
      id: "x", code: "X", type: "percent", value: 5, active: 1, maxUses: 1, usedCount: 0, expiresAt: null, createdAt: "", ...o,
    });
    expect(computeDiscount(row({}), 10000, "pln").ok).toBe(true);
    expect(computeDiscount(row({ expiresAt: new Date(Date.now() - 60_000).toISOString() }), 10000, "pln"))
      .toMatchObject({ ok: false, reasonCode: "invalid" });
    expect(computeDiscount(row({ expiresAt: new Date(Date.now() + 60_000).toISOString(), email: "a@b.cd" }), 10000, "pln", 0, "A@B.CD").ok)
      .toBe(true);
    // Wygasly kod przypiety: "invalid" (nie zdradzamy przypisania).
    expect(computeDiscount(row({ expiresAt: new Date(Date.now() - 60_000).toISOString(), email: "a@b.cd" }), 10000, "pln", 0, "x@y.zz"))
      .toMatchObject({ reasonCode: "invalid" });
  });
});

describe("jeden kod na adres na 30 dni", () => {
  it("ponowne porzucenie nie tworzy drugiego kodu", async () => {
    const email = addr("once");
    const first = await abandonedCouponFor(email);
    // Swiezy i nieuzyty -> ten sam kod.
    const again = await abandonedCouponFor(email);
    expect(again?.code).toBe(first!.code);
    // Po 8 dniach (kod wygasl, ale < 30 dni) -> brak kodu (zwykle przypomnienie).
    expect(await abandonedCouponFor(email, Date.now() + 8 * DAY)).toBeNull();
    // Uzyty -> tez brak.
    await prisma.$executeRaw`UPDATE Coupon SET usedCount = 1 WHERE code = ${first!.code}`;
    expect(await abandonedCouponFor(email)).toBeNull();
    expect(await couponsFor(email)).toHaveLength(1);
    // Po 30 dniach wolno wygenerowac nowy.
    expect(await recentAbandonedCoupon(email, Date.now() + 31 * DAY)).toBeNull();
  });

  it("cron: drugie porzucenie (po 8 dniach) nie generuje nowego kodu", async () => {
    const email = addr("cron2");
    await giveConsent(email, "order");
    await abandon(email);
    await sendAbandonedCheckoutReminders();
    expect(await couponsFor(email)).toHaveLength(1);
    // Cofamy w czasie pierwsze przypomnienie i kod (8 dni temu), nowa proba teraz.
    const old = Date.now() - 8 * DAY;
    await prisma.$executeRaw`UPDATE "AbandonedCheckout" SET "remindedAt" = ${old}, "createdAt" = ${old} WHERE "email" = ${email}`;
    await prisma.$executeRaw`UPDATE Coupon SET createdAt = ${new Date(old).toISOString()}, expiresAt = ${new Date(old + 4 * DAY).toISOString()} WHERE "email" = ${email}`;
    const pi2 = await abandon(email);
    mail.mockClear();
    const r = await sendAbandonedCheckoutReminders();
    expect(r.sent).toContain(pi2);
    expect(r.sentWithCoupon).not.toContain(pi2);
    expect(await couponsFor(email)).toHaveLength(1);
  });
});

describe("ostatnie przypomnienie (kod wygasa)", () => {
  it("max 1, tylko dla niewykorzystanego kodu po 48 h", async () => {
    const email = addr("last");
    await giveConsent(email, "order");
    await abandon(email);
    await sendAbandonedCheckoutReminders();
    const [c] = await couponsFor(email);
    // Za wczesnie (kod swiezy).
    expect(await sendAbandonedCouponLastCalls()).toHaveLength(0);
    // Kod sprzed 50 h, wygasa za 46 h.
    await prisma.$executeRaw`UPDATE Coupon SET createdAt = ${new Date(Date.now() - 50 * HOUR).toISOString()},
      expiresAt = ${new Date(Date.now() + 46 * HOUR).toISOString()} WHERE code = ${c.code}`;
    mail.mockClear();
    expect(await sendAbandonedCouponLastCalls()).toHaveLength(1);
    const call = mail.mock.calls.find((x) => x[0].to === email)!;
    expect(call[0].html).toContain(c.code);
    expect(await sendAbandonedCouponLastCalls()).toHaveLength(0);
    // Uzyty kod: zadnych przypomnien (nowy kod innej osoby — tez nie dla tej).
    await prisma.$executeRaw`UPDATE Coupon SET usedCount = 1 WHERE code = ${c.code}`;
    expect((await getCoupon(c.code))?.usedCount).toBe(1);
  });
});
