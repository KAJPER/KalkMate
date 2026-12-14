import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  checkCouponForCheckout, computeDiscount, consumeCouponUsage, countActiveReservations, discountForCoupon,
  getCoupon, incrementCouponUsage, normalizeCode, releaseCouponReservation, reserveCoupon,
  setCouponReservationRef, type CouponRow,
} from "@/lib/coupons";
import { couponRow, seedCoupon, uniq } from "./helpers/db";

const HOUR = 3600_000;
const TTL = 24 * HOUR;

afterEach(() => { vi.useRealTimers(); });

function code(prefix = "C"): string {
  return uniq(prefix).toUpperCase().replace(/[^A-Z0-9]/g, "");
}

const row = (o: Partial<CouponRow>): CouponRow => ({
  id: "x", code: "X", type: "percent", value: 10, active: 1, maxUses: null, usedCount: 0, expiresAt: null, createdAt: "", ...o,
});

describe("normalizeCode / getCoupon", () => {
  it("upper-cases and strips all whitespace", () => {
    expect(normalizeCode(" ab c\td\n")).toBe("ABCD");
    expect(normalizeCode("")).toBe("");
  });
  it("lookup is case/whitespace-insensitive; unknown and empty return null", async () => {
    const c = code();
    await seedCoupon({ code: c });
    expect((await getCoupon(c.toLowerCase()))?.code).toBe(c);
    expect((await getCoupon(` ${c.slice(0, 2)} ${c.slice(2)} `))?.code).toBe(c);
    expect(await getCoupon("NOSUCHCODE")).toBeNull();
    expect(await getCoupon("   ")).toBeNull();
  });
});

describe("discountForCoupon / computeDiscount (pure)", () => {
  it("percent: floored, clamped to 0..100", () => {
    expect(discountForCoupon({ type: "percent", value: 33 }, 1001, "pln")).toBe(330);
    expect(discountForCoupon({ type: "percent", value: -5 }, 10000, "pln")).toBe(0);
    expect(discountForCoupon({ type: "percent", value: 250 }, 10000, "pln")).toBe(9800); // 100% capped by min charge
  });
  it("fixed: PLN only (null for EUR), negative treated as 0", () => {
    expect(discountForCoupon({ type: "fixed", value: 5000 }, 69900, "pln")).toBe(5000);
    expect(discountForCoupon({ type: "fixed", value: 5000 }, 16900, "eur")).toBeNull();
    expect(discountForCoupon({ type: "fixed", value: -100 }, 69900, "PLN")).toBe(0);
  });
  it("never discounts below the 200-cent minimum charge, and product < 200 gives 0", () => {
    expect(discountForCoupon({ type: "fixed", value: 70000 }, 69900, "pln")).toBe(69700);
    expect(discountForCoupon({ type: "percent", value: 50 }, 150, "pln")).toBe(0);
  });
  it("null / inactive coupon -> invalid", () => {
    expect(computeDiscount(null, 100, "pln")).toMatchObject({ ok: false, reasonCode: "invalid" });
    expect(computeDiscount(row({ active: 0 }), 69900, "pln")).toMatchObject({ ok: false, reasonCode: "invalid" });
  });
  it("expiry: date-only value is valid through the end of that day", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-15T23:00:00"));
    expect(computeDiscount(row({ expiresAt: "2026-06-15" }), 69900, "pln").ok).toBe(true);
    expect(computeDiscount(row({ expiresAt: "2026-06-14" }), 69900, "pln")).toMatchObject({ ok: false, reasonCode: "invalid" });
    vi.setSystemTime(new Date("2026-06-16T00:00:01"));
    expect(computeDiscount(row({ expiresAt: "2026-06-15" }), 69900, "pln").ok).toBe(false);
  });
  it("limit: usedCount + reservedCount >= maxUses -> used_up", () => {
    expect(computeDiscount(row({ maxUses: 2, usedCount: 1 }), 69900, "pln").ok).toBe(true);
    expect(computeDiscount(row({ maxUses: 2, usedCount: 1 }), 69900, "pln", 1)).toMatchObject({ ok: false, reasonCode: "used_up" });
    expect(computeDiscount(row({ maxUses: 2, usedCount: 2 }), 69900, "pln")).toMatchObject({ ok: false, reasonCode: "used_up" });
  });
  it("fixed coupon in EUR -> currency; result carries discount and final", () => {
    expect(computeDiscount(row({ type: "fixed", value: 1000 }), 16900, "eur")).toMatchObject({ ok: false, reasonCode: "currency" });
    expect(computeDiscount(row({ value: 20 }), 10000, "pln")).toMatchObject({ ok: true, discountCents: 2000, finalCents: 8000 });
  });
});

describe("reservation lifecycle", () => {
  it("reserve -> second reserve of a single-use coupon fails -> release -> reusable", async () => {
    const c = code();
    await seedCoupon({ code: c, maxUses: 1 });
    const a = await reserveCoupon({ code: c, ref: "pi_a", ttlMs: TTL });
    expect(a).toBeTruthy();
    expect(await reserveCoupon({ code: c, ref: "pi_b", ttlMs: TTL })).toBeNull();
    expect(await countActiveReservations(c)).toBe(1);

    await releaseCouponReservation({ id: a! });
    expect(await countActiveReservations(c)).toBe(0);
    const b = await reserveCoupon({ code: c, ref: "pi_b", ttlMs: TTL });
    expect(b).toBeTruthy();
    expect(b).not.toBe(a);
  });

  it("release by ref works the same as by id; releasing twice is harmless", async () => {
    const c = code();
    await seedCoupon({ code: c, maxUses: 1 });
    await reserveCoupon({ code: c, ref: "order-77", ttlMs: TTL });
    await releaseCouponReservation({ ref: "order-77" });
    await releaseCouponReservation({ ref: "order-77" });
    expect(await reserveCoupon({ code: c, ref: "order-78", ttlMs: TTL })).toBeTruthy();
    await releaseCouponReservation({}); // no-op, must not throw nor release everything
    expect(await countActiveReservations(c)).toBe(1);
  });

  it("concurrency: Promise.all of two reservations on a single-use coupon -> exactly one wins", async () => {
    for (let round = 0; round < 5; round++) {
      const c = code("RACE");
      await seedCoupon({ code: c, maxUses: 1 });
      const [x, y] = await Promise.all([
        reserveCoupon({ code: c, ref: "r1", ttlMs: TTL }),
        reserveCoupon({ code: c, ref: "r2", ttlMs: TTL }),
      ]);
      expect([x, y].filter(Boolean)).toHaveLength(1);
      expect(await countActiveReservations(c)).toBe(1);
    }
  });

  it("concurrency: 12 parallel reservations with maxUses=3 -> exactly 3 succeed", async () => {
    const c = code("RACE");
    await seedCoupon({ code: c, maxUses: 3 });
    const results = await Promise.all(Array.from({ length: 12 }, (_, i) => reserveCoupon({ code: c, ref: `r${i}`, ttlMs: TTL })));
    expect(results.filter(Boolean)).toHaveLength(3);
    expect(await countActiveReservations(c)).toBe(3);
  });

  it("limit accounts for already used uses: maxUses 2, usedCount 1 -> only one more reservation", async () => {
    const c = code();
    await seedCoupon({ code: c, maxUses: 2, usedCount: 1 });
    expect(await reserveCoupon({ code: c, ref: "a", ttlMs: TTL })).toBeTruthy();
    expect(await reserveCoupon({ code: c, ref: "b", ttlMs: TTL })).toBeNull();
  });

  it("unlimited coupon (maxUses NULL) can be reserved any number of times", async () => {
    const c = code();
    await seedCoupon({ code: c, maxUses: null });
    const rs = await Promise.all(Array.from({ length: 6 }, (_, i) => reserveCoupon({ code: c, ref: `r${i}`, ttlMs: TTL })));
    expect(rs.every(Boolean)).toBe(true);
  });

  it("inactive / unknown / blank codes cannot be reserved", async () => {
    const c = code();
    await seedCoupon({ code: c, active: 0 });
    expect(await reserveCoupon({ code: c, ref: "x", ttlMs: TTL })).toBeNull();
    expect(await reserveCoupon({ code: "NOPE", ref: "x", ttlMs: TTL })).toBeNull();
    expect(await reserveCoupon({ code: "  ", ref: "x", ttlMs: TTL })).toBeNull();
  });

  it("reservation expires with its TTL and frees the slot", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-05-01T10:00:00Z"));
    const c = code();
    await seedCoupon({ code: c, maxUses: 1 });
    expect(await reserveCoupon({ code: c, ref: "pi_1", ttlMs: HOUR })).toBeTruthy();
    expect(await reserveCoupon({ code: c, ref: "pi_2", ttlMs: HOUR })).toBeNull();
    vi.setSystemTime(new Date("2026-05-01T11:00:01Z"));
    expect(await countActiveReservations(c)).toBe(0);
    expect(await reserveCoupon({ code: c, ref: "pi_2", ttlMs: HOUR })).toBeTruthy();
  });

  it("same user retrying checkout releases their own earlier reservation; other users stay blocked", async () => {
    const c = code();
    await seedCoupon({ code: c, maxUses: 1 });
    expect(await reserveCoupon({ code: c, ref: "try1", userId: "user-A", ttlMs: TTL })).toBeTruthy();
    expect(await reserveCoupon({ code: c, ref: "user-B-try", userId: "user-B", ttlMs: TTL })).toBeNull();
    expect(await reserveCoupon({ code: c, ref: "try2", userId: "user-A", ttlMs: TTL })).toBeTruthy();
    expect(await countActiveReservations(c)).toBe(1); // old one released, not stacked
  });

  it("setCouponReservationRef re-points the reservation so release-by-ref (PaymentIntent id) works", async () => {
    const c = code();
    await seedCoupon({ code: c, maxUses: 1 });
    const id = (await reserveCoupon({ code: c, ref: "pending", ttlMs: TTL }))!;
    await setCouponReservationRef(id, "pi_real");
    await releaseCouponReservation({ ref: "pi_real" });
    expect(await countActiveReservations(c)).toBe(0);
  });
});

describe("consumeCouponUsage", () => {
  it("consumes the reservation and bumps usedCount exactly once, even when called repeatedly", async () => {
    const c = code();
    await seedCoupon({ code: c, maxUses: 2 });
    const id = (await reserveCoupon({ code: c, ref: "pi_9", ttlMs: TTL }))!;
    await consumeCouponUsage({ code: c, reservationId: id, ref: "pi_9" });
    await consumeCouponUsage({ code: c, reservationId: id, ref: "pi_9" });
    await consumeCouponUsage({ code: c, ref: "pi_9" });
    expect((await couponRow(c))!.usedCount).toBe(1);
    expect(await countActiveReservations(c)).toBe(0); // consumed, so no longer a pending hold
  });

  it("concurrent consumes of the same reservation count once", async () => {
    const c = code();
    await seedCoupon({ code: c, maxUses: 5 });
    const id = (await reserveCoupon({ code: c, ref: "pi_c", ttlMs: TTL }))!;
    await Promise.all(Array.from({ length: 4 }, () => consumeCouponUsage({ code: c, reservationId: id, ref: "pi_c" })));
    expect((await couponRow(c))!.usedCount).toBe(1);
  });

  it("an expired or released reservation is still consumed: the payment already happened", async () => {
    const c = code();
    await seedCoupon({ code: c, maxUses: 5 });
    const id = (await reserveCoupon({ code: c, ref: "pi_late", ttlMs: TTL }))!;
    await releaseCouponReservation({ id });
    await consumeCouponUsage({ code: c, reservationId: id, ref: "pi_late" });
    expect((await couponRow(c))!.usedCount).toBe(1);
  });

  it("no reservation at all (legacy payment) counts +1", async () => {
    const c = code();
    await seedCoupon({ code: c });
    await consumeCouponUsage({ code: c, ref: "legacy" });
    expect((await couponRow(c))!.usedCount).toBe(1);
  });

  it("after the last use is consumed the coupon cannot be reserved or checked out again", async () => {
    const c = code();
    await seedCoupon({ code: c, maxUses: 1 });
    const id = (await reserveCoupon({ code: c, ref: "pi_last", ttlMs: TTL }))!;
    await consumeCouponUsage({ code: c, reservationId: id, ref: "pi_last" });
    expect(await reserveCoupon({ code: c, ref: "pi_next", ttlMs: TTL })).toBeNull();
    expect(await checkCouponForCheckout(c, 69900, "pln")).toMatchObject({ ok: false, reasonCode: "used_up" });
  });

  it("blank code is a no-op", async () => {
    await expect(consumeCouponUsage({ code: " ", ref: "x" })).resolves.toBeUndefined();
  });
});

describe("checkCouponForCheckout and incrementCouponUsage", () => {
  it("other customers' active reservations count towards the limit; the owner's own do not", async () => {
    const c = code();
    await seedCoupon({ code: c, maxUses: 1 });
    await reserveCoupon({ code: c, ref: "pi_a", userId: "user-A", ttlMs: TTL });
    expect(await checkCouponForCheckout(c, 69900, "pln", "user-B")).toMatchObject({ ok: false, reasonCode: "used_up" });
    expect((await checkCouponForCheckout(c, 69900, "pln", "user-A")).ok).toBe(true);
  });

  it("valid coupon returns the discount; unknown returns invalid", async () => {
    const c = code();
    await seedCoupon({ code: c, value: 15 });
    expect(await checkCouponForCheckout(c.toLowerCase(), 20000, "pln")).toMatchObject({ ok: true, discountCents: 3000, finalCents: 17000 });
    expect(await checkCouponForCheckout("NOPE123", 20000, "pln")).toMatchObject({ ok: false, reasonCode: "invalid" });
  });

  it("incrementCouponUsage (legacy path) never exceeds maxUses", async () => {
    const c = code();
    await seedCoupon({ code: c, maxUses: 2 });
    await Promise.all([incrementCouponUsage(c), incrementCouponUsage(c), incrementCouponUsage(c), incrementCouponUsage(c)]);
    expect((await couponRow(c))!.usedCount).toBe(2);
  });
});
