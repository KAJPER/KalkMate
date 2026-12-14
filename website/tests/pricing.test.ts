import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  EU_COUNTRIES, MAX_ORDER_QUANTITY, PRODUCT_CENTS, currencyForCountry, expectedPaidAmount,
  normalizeCountry, parseOrderQuantity, quoteCheckout, shippingCentsForCountry,
} from "@/lib/checkoutPricing";
import { BLACK_FRIDAY } from "@/lib/content/promo";
import { prisma, seedCoupon, seedOrder } from "./helpers/db";

// Cena regularna: pinujemy zegar poza oknem Black Friday (Date only — Prisma
// potrzebuje prawdziwych timerow).
const OUTSIDE_PROMO = new Date("2026-10-01T12:00:00Z");
const INSIDE_PROMO = new Date("2026-11-28T12:00:00+01:00");

beforeAll(async () => {
  await seedCoupon({ code: "TEN", type: "percent", value: 10 });
  await seedCoupon({ code: "FIFTYZL", type: "fixed", value: 5000 });
  await seedCoupon({ code: "HUGEFIXED", type: "fixed", value: 99999 });
  await seedCoupon({ code: "FULL", type: "percent", value: 100 });
  await seedCoupon({ code: "OFF", type: "percent", value: 10, active: 0 });
  await seedCoupon({ code: "OLD", type: "percent", value: 10, expiresAt: "2020-01-01" });
  await seedCoupon({ code: "FUTURE", type: "percent", value: 10, expiresAt: "2099-01-01" });
  await seedCoupon({ code: "USEDUP", type: "percent", value: 10, maxUses: 1, usedCount: 1 });
  await seedCoupon({ code: "ZERO", type: "fixed", value: 0 });
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(OUTSIDE_PROMO);
});
afterAll(() => { vi.useRealTimers(); });

async function quote(country: unknown, quantity?: number, couponCode?: unknown) {
  const r = await quoteCheckout({ country, quantity, couponCode });
  if (!r.ok) throw new Error(`quote refused: ${r.reason}`);
  return r.quote;
}

describe("country -> currency / shipping", () => {
  it("normalizeCountry: trims, upper-cases, empty/null/undefined default to PL", () => {
    expect(normalizeCountry(" de ")).toBe("DE");
    expect(normalizeCountry("")).toBe("PL");
    expect(normalizeCountry(null)).toBe("PL");
    expect(normalizeCountry(undefined)).toBe("PL");
    expect(normalizeCountry("   ")).toBe("PL");
  });

  it("PL -> PLN, any other country -> EUR (client-supplied currency is not an input at all)", () => {
    expect(currencyForCountry("PL")).toBe("pln");
    expect(currencyForCountry("pl")).toBe("pln");
    expect(currencyForCountry("DE")).toBe("eur");
    expect(currencyForCountry("US")).toBe("eur");
    expect(currencyForCountry("HU")).toBe("eur"); // HU uses HUF but is billed in EUR
  });

  it("shipping: PL 0, EU 2000, rest of world 3500", () => {
    expect(shippingCentsForCountry("PL")).toBe(0);
    for (const c of EU_COUNTRIES) expect(shippingCentsForCountry(c), c).toBe(2000);
    for (const c of ["US", "GB", "CH", "NO", "UA", "JP", "XX"]) expect(shippingCentsForCountry(c), c).toBe(3500);
  });

  it("EU_COUNTRIES has 26 members: all EU states except PL", () => {
    expect(EU_COUNTRIES.size).toBe(26);
    expect(EU_COUNTRIES.has("PL")).toBe(false);
  });

  it("lowercase / padded / empty country codes are normalised consistently", () => {
    expect(shippingCentsForCountry("de")).toBe(2000);
    expect(shippingCentsForCountry(" pl ")).toBe(0);
    expect(shippingCentsForCountry("")).toBe(0);
  });
});

describe("parseOrderQuantity", () => {
  it("missing value means 1", () => {
    for (const v of [undefined, null, ""]) expect(parseOrderQuantity(v)).toEqual({ ok: true, quantity: 1 });
  });
  it("accepts integers and digit strings in 1..MAX", () => {
    for (let q = 1; q <= MAX_ORDER_QUANTITY; q++) {
      expect(parseOrderQuantity(q)).toEqual({ ok: true, quantity: q });
      expect(parseOrderQuantity(String(q))).toEqual({ ok: true, quantity: q });
    }
  });
  it("rejects 0, MAX+1, negatives, non-integers, junk", () => {
    for (const v of [0, MAX_ORDER_QUANTITY + 1, -1, 1.5, NaN, Infinity, "0", "6", "-2", "1.5", "abc", "1e1", true, {}, [], [2]]) {
      expect(parseOrderQuantity(v).ok, JSON.stringify(v)).toBe(false);
    }
  });
});

describe("quoteCheckout: amounts", () => {
  it("PL, qty 1: 699.00 PLN, free shipping", async () => {
    const q = await quote("PL");
    expect(q).toMatchObject({
      country: "PL", currency: "pln", quantity: 1, unitCents: 69900, subtotalCents: 69900,
      shippingCents: 0, discountCents: 0, amount: 69900, couponCode: "", affiliate: false, promo: false,
    });
  });
  it("EU (DE), qty 1: 169 EUR + 20 EUR shipping", async () => {
    const q = await quote("DE");
    expect(q).toMatchObject({ currency: "eur", unitCents: 16900, shippingCents: 2000, amount: 18900 });
  });
  it("rest of world (US), qty 1: 169 EUR + 35 EUR shipping", async () => {
    const q = await quote("US");
    expect(q).toMatchObject({ currency: "eur", shippingCents: 3500, amount: 20400 });
  });
  it("omitted country defaults to PL/PLN", async () => {
    expect((await quote(undefined)).currency).toBe("pln");
  });
  it("quantity 1..MAX scales the product; shipping is flat per order", async () => {
    for (let n = 1; n <= MAX_ORDER_QUANTITY; n++) {
      const pl = await quote("PL", n);
      expect(pl.subtotalCents).toBe(69900 * n);
      expect(pl.amount).toBe(69900 * n);
      const de = await quote("DE", n);
      expect(de.amount).toBe(16900 * n + 2000);
      const us = await quote("US", n);
      expect(us.amount).toBe(16900 * n + 3500);
    }
  });
  it("quantity undefined/null == 1", async () => {
    expect((await quote("PL", undefined)).quantity).toBe(1);
    const r = await quoteCheckout({ country: "PL", quantity: null as unknown as undefined });
    expect(r.ok && r.quote.quantity).toBe(1);
  });
  it.each([0, MAX_ORDER_QUANTITY + 1, -1, 1.5, NaN, Infinity])("rejects quantity %s with RangeError", async (q) => {
    await expect(quoteCheckout({ country: "PL", quantity: q })).rejects.toBeInstanceOf(RangeError);
  });
  it("PRODUCT_CENTS constants", () => {
    expect(PRODUCT_CENTS).toEqual({ pln: 69900, eur: 16900 });
  });
});

describe("quoteCheckout: coupons", () => {
  it("percent coupon is floor(subtotal * pct / 100) of the subtotal only (not shipping)", async () => {
    const pl = await quote("PL", 1, "TEN");
    expect(pl).toMatchObject({ discountCents: 6990, amount: 62910, couponCode: "TEN" });
    const de2 = await quote("DE", 2, "TEN");
    expect(de2.discountCents).toBe(3380);
    expect(de2.amount).toBe(33800 - 3380 + 2000);
  });
  it("coupon code is normalised (case/whitespace)", async () => {
    const q = await quote("PL", 1, "  t e n ");
    expect(q.couponCode).toBe("TEN");
    expect(q.discountCents).toBe(6990);
  });
  it("fixed coupon is PLN only, applied once per order (not per unit)", async () => {
    const q = await quote("PL", 3, "FIFTYZL");
    expect(q.discountCents).toBe(5000);
    expect(q.amount).toBe(69900 * 3 - 5000);
  });
  it("fixed coupon on an EUR order is refused with reason 'currency'", async () => {
    const r = await quoteCheckout({ country: "DE", couponCode: "FIFTYZL" });
    expect(r).toMatchObject({ ok: false, reason: "currency" });
  });
  it("discount never takes the product below the 2.00 minimum charge", async () => {
    const fixed = await quote("PL", 1, "HUGEFIXED");
    expect(fixed.discountCents).toBe(69900 - 200);
    expect(fixed.amount).toBe(200);
    const full = await quote("DE", 1, "FULL");
    expect(full.discountCents).toBe(16900 - 200);
    expect(full.amount).toBe(200 + 2000); // shipping on top
  });
  it("unknown / inactive / expired coupons are 'invalid' (single message, no enumeration)", async () => {
    const msgs = new Set<string>();
    for (const code of ["NOPE", "OFF", "OLD"]) {
      const r = await quoteCheckout({ country: "PL", couponCode: code });
      expect(r, code).toMatchObject({ ok: false, reason: "invalid" });
      if (!r.ok) msgs.add(r.error);
    }
    expect(msgs.size).toBe(1);
  });
  it("coupon with a future expiry works; limit-exhausted coupon is 'used_up'", async () => {
    expect((await quote("PL", 1, "FUTURE")).discountCents).toBe(6990);
    expect(await quoteCheckout({ country: "PL", couponCode: "USEDUP" })).toMatchObject({ ok: false, reason: "used_up" });
  });
  it("zero-value coupon is refused as 'no_effect'", async () => {
    expect(await quoteCheckout({ country: "PL", couponCode: "ZERO" })).toMatchObject({ ok: false, reason: "no_effect" });
  });
  it("blank coupon string is treated as no coupon", async () => {
    const q = await quote("PL", 1, "   ");
    expect(q.couponCode).toBe("");
    expect(q.amount).toBe(69900);
  });
});

describe("Black Friday promo", () => {
  beforeEach(() => { vi.setSystemTime(INSIDE_PROMO); });

  it("inside the window: PLN 549 / EUR 129 per unit, shipping unchanged", async () => {
    const pl = await quote("PL", 2);
    expect(pl).toMatchObject({ promo: true, unitCents: BLACK_FRIDAY.productPln, amount: 54900 * 2 });
    const de = await quote("DE", 1);
    expect(de).toMatchObject({ promo: true, unitCents: BLACK_FRIDAY.productEur, amount: 12900 + 2000 });
  });

  it("coupons do not combine with the promo price", async () => {
    const r = await quoteCheckout({ country: "PL", couponCode: "TEN" });
    expect(r).toMatchObject({ ok: false, reason: "invalid" });
  });

  it("whole quantity must fit in the remaining promo pool, otherwise regular price", async () => {
    const id = await seedOrder({
      status: "paid", amount: 54900 * 49, currency: "pln", quantity: BLACK_FRIDAY.unitLimit - 1,
      createdAt: new Date(BLACK_FRIDAY.startsAt + 3600_000),
    });
    try {
      expect((await quote("PL", 1)).promo).toBe(true);
      const two = await quote("PL", 2);
      expect(two.promo).toBe(false);
      expect(two.unitCents).toBe(69900);
    } finally {
      await prisma.order.delete({ where: { id } });
    }
  });

  it("quote == expectedPaidAmount(promo=true) for the same inputs", async () => {
    const q = await quote("DE", 3);
    const e = await expectedPaidAmount("DE", null, 3, true);
    expect(e.amount).toBe(q.amount);
    expect(e.currency).toBe(q.currency);
  });
});

describe("expectedPaidAmount", () => {
  it("equals quoteCheckout().amount for the full country x quantity x coupon matrix", async () => {
    for (const country of ["PL", "pl", "", "DE", "fr", "US", "GB", "UA"]) {
      for (let qty = 1; qty <= MAX_ORDER_QUANTITY; qty++) {
        for (const code of [null, "TEN", "FULL", "FIFTYZL", "HUGEFIXED"]) {
          const r = await quoteCheckout({ country, quantity: qty, couponCode: code });
          const e = await expectedPaidAmount(country, code, qty);
          const label = `${country}/${qty}/${code}`;
          if (!r.ok) {
            // fixed coupon + EUR: quote refuses, expected ignores the coupon (null discount)
            expect(r.reason, label).toBe("currency");
            expect(e.discountCents, label).toBe(0);
            continue;
          }
          expect(e.amount, label).toBe(r.quote.amount);
          expect(e.currency, label).toBe(r.quote.currency);
          expect(e.discountCents, label).toBe(r.quote.discountCents);
          expect(e.couponMissing, label).toBe(false);
        }
      }
    }
  });

  it("still honours a coupon that expired / was disabled / used up after the payment was created", async () => {
    expect((await expectedPaidAmount("PL", "OLD")).discountCents).toBe(6990);
    expect((await expectedPaidAmount("PL", "OFF")).discountCents).toBe(6990);
    expect((await expectedPaidAmount("PL", "USEDUP")).discountCents).toBe(6990);
  });

  it("coupon absent from the DB: couponMissing=true and no discount", async () => {
    const e = await expectedPaidAmount("PL", "GHOSTCODE");
    expect(e).toMatchObject({ couponMissing: true, discountCents: 0, amount: 69900 });
  });

  it("affiliate code gives the fixed buyer discount (7%)", async () => {
    const { ensureAffiliateTables, BUYER_DISCOUNT_PCT } = await import("@/lib/affiliates");
    await ensureAffiliateTables();
    await prisma.$executeRaw`INSERT INTO "AffiliateCode" ("code","userId","active","createdAt") VALUES ('PARTNER7','u-aff',1,${Date.now()})`;
    const e = await expectedPaidAmount("PL", "partner7");
    expect(e.couponMissing).toBe(false);
    expect(e.discountCents).toBe(Math.floor((69900 * BUYER_DISCOUNT_PCT) / 100));
    const q = await quote("PL", 1, "PARTNER7");
    expect(q.affiliate).toBe(true);
    expect(q.amount).toBe(e.amount);
  });

  it("rejects invalid quantities", async () => {
    await expect(expectedPaidAmount("PL", null, 0)).rejects.toBeInstanceOf(RangeError);
    await expect(expectedPaidAmount("PL", null, MAX_ORDER_QUANTITY + 1)).rejects.toBeInstanceOf(RangeError);
    await expect(expectedPaidAmount("PL", null, 1.5)).rejects.toBeInstanceOf(RangeError);
  });

  it("promo flag outside the promo window prices at the promo unit only when asked (paid intent was promo)", async () => {
    // webhook semantic: price frozen at PI creation, not at webhook time
    const e = await expectedPaidAmount("PL", null, 1, true);
    expect(e.amount).toBe(BLACK_FRIDAY.productPln);
  });
});
