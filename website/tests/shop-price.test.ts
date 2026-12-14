import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sendMail } from "@/lib/mailer";
import { expectedPaidAmount, quoteCheckout, MAX_ORDER_QUANTITY } from "@/lib/checkoutPricing";
import {
  allowedFrozenUnitCents, applyPriceToText, getLowestPrice30d, getPriceHistory, getProductCents,
  invalidateProductPriceCache, setProductCents, withCurrentPrice,
} from "@/lib/shopPrice";
import * as client from "@/lib/content/shop";
import { POST as stripeWebhook } from "@/app/api/webhooks/stripe/route";
import { POST as couponsValidate } from "@/app/api/coupons/validate/route";
import { GET as priceGet, PUT as pricePut } from "@/app/api/admin/shop/price/route";
import { createAdminSession, COOKIE_NAME } from "@/lib/admin-auth";
import { createModerator } from "@/lib/admin-moderators";
import { prisma, seedCoupon, uniq } from "./helpers/db";
import { paymentIntentEvent, signedRequest } from "./helpers/stripeEvents";

const mail = vi.mocked(sendMail);
const DAY = 24 * 60 * 60_000;

async function setPrice(pln: number, eur: number, at?: number) {
  await setProductCents({ pln, eur }, { actor: "test", reason: "test", now: at });
}

function meta(over: Record<string, string> = {}): Record<string, string> {
  return {
    customer_email: "buyer@example.test",
    customer_name: "Jan Kowalski",
    customer_phone: "500100200",
    customer_country: "PL",
    pickup_point: "WAW01M",
    quantity: "1",
    personalized_code: "1234",
    personalized_name: "Jan",
    ...over,
  };
}

async function orderFor(piId: string) {
  const o = await prisma.order.findUnique({ where: { stripePaymentIntentId: piId } });
  if (!o) return null;
  const r = await prisma.$queryRaw<{ unitCents: bigint | number | null }[]>`SELECT "unitCents" FROM "Order" WHERE id = ${o.id}`;
  return { ...o, unitCents: r[0]?.unitCents == null ? null : Number(r[0].unitCents) };
}

const alertMails = () => mail.mock.calls.filter(([m]) => String(m.subject).startsWith("[KalkMate ALERT]"));

beforeAll(async () => {
  await seedCoupon({ code: "TEN", type: "percent", value: 10 });
  await seedCoupon({ code: "FIFTYZL", type: "fixed", value: 5000 });
});

beforeEach(async () => {
  mail.mockClear();
  // Kazdy test zaczyna od ceny domyslnej i pustej historii.
  await getProductCents();
  await prisma.$executeRawUnsafe(`DELETE FROM "AppSetting" WHERE "key" = 'productCents'`);
  await prisma.$executeRawUnsafe(`DELETE FROM "ShopPriceHistory"`);
  invalidateProductPriceCache();
});
afterAll(() => { vi.useRealTimers(); });

describe("price store", () => {
  it("unset = defaults 69900/16900", async () => {
    expect(await getProductCents()).toEqual({ pln: 69900, eur: 16900 });
  });

  it("setProductCents changes the price, writes history (who/old/new/reason), cache invalidated", async () => {
    await setPrice(64900, 14900);
    expect(await getProductCents()).toEqual({ pln: 64900, eur: 14900 });
    const h = await getPriceHistory();
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ old: { pln: 69900, eur: 16900 }, new: { pln: 64900, eur: 14900 }, actor: "test", reason: "test" });
  });

  it("same price again = no history row", async () => {
    await setPrice(64900, 14900);
    expect(await setProductCents({ pln: 64900, eur: 14900 }, { actor: "x" })).toBeNull();
    expect(await getPriceHistory()).toHaveLength(1);
  });

  it("rejects out-of-range / non-integer prices", async () => {
    for (const [pln, eur] of [[99, 16900], [69900, 1_000_001], [699.5, 16900], [NaN, 16900]]) {
      await expect(setProductCents({ pln, eur }, { actor: "x" })).rejects.toBeInstanceOf(RangeError);
    }
    expect(await getProductCents()).toEqual({ pln: 69900, eur: 16900 });
  });

  it("lowest price in 30 days (Omnibus) includes prices from the history window", async () => {
    await setPrice(59900, 14900, Date.now() - 10 * DAY);
    await setPrice(74900, 17900);
    expect(await getLowestPrice30d()).toEqual({ pln: 59900, eur: 14900 });
    // starsza niz 30 dni zmiana sie nie liczy
    await prisma.$executeRawUnsafe(`UPDATE "ShopPriceHistory" SET "changedAt" = "changedAt" - ${40 * DAY}`);
    expect(await getLowestPrice30d()).toEqual({ pln: 74900, eur: 17900 });
  });

  it("price text in copy (meta description) follows the current price", async () => {
    await setPrice(64950, 15900);
    const cents = await getProductCents();
    expect(applyPriceToText("Polska produkcja, 699 zł z 2 mln tokenów AI.", cents)).toBe("Polska produkcja, 649,50 zł z 2 mln tokenów AI.");
    expect(applyPriceToText("169 EUR with 2M AI tokens", cents)).toBe("159 EUR with 2M AI tokens");
    const meta = await withCurrentPrice({ description: "Tylko 699 zł", openGraph: { description: "169 EUR" }, metadataBase: new URL("https://kalkmate.pl") });
    expect(meta.description).toBe("Tylko 649,50 zł");
    expect(meta.openGraph.description).toBe("159 EUR");
    expect(meta.metadataBase).toBeInstanceOf(URL);
  });
});

describe("checkout with a custom price", () => {
  it("quoteCheckout uses the current price; coupon math on the new subtotal", async () => {
    await setPrice(59900, 14900);
    const pl = await quoteCheckout({ country: "PL", quantity: 2, couponCode: "TEN" });
    expect(pl.ok && pl.quote).toMatchObject({ unitCents: 59900, subtotalCents: 119800, discountCents: 11980, amount: 107820 });
    const fixed = await quoteCheckout({ country: "PL", quantity: 1, couponCode: "FIFTYZL" });
    expect(fixed.ok && fixed.quote).toMatchObject({ unitCents: 59900, discountCents: 5000, amount: 54900 });
    const de = await quoteCheckout({ country: "DE", quantity: 3 });
    expect(de.ok && de.quote).toMatchObject({ unitCents: 14900, amount: 14900 * 3 + 2000 });
  });

  it("coupons/validate uses the current price (same numbers as the quote)", async () => {
    await setPrice(59900, 14900);
    const res = await couponsValidate(new NextRequest("http://localhost/api/coupons/validate", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "10.9.9.9" },
      body: JSON.stringify({ code: "TEN", country: "PL", quantity: 2 }),
    }));
    const j = await res.json();
    expect(j).toMatchObject({ ok: true, unitCents: 59900, subtotalCents: 119800, discountCents: 11980, finalCents: 107820 });
  });

  it("client display math (ShopPriceProvider value + shop.ts) == server quote for a custom price", async () => {
    await setPrice(61234, 15555);
    const server = await getProductCents();
    // Root layout podaje { pln, eur } -> ShopPriceProvider mapuje na { PLN, EUR }.
    const clientCents: Record<client.ShopCurrency, number> = { PLN: server.pln, EUR: server.eur };
    for (const country of ["PL", "DE", "US", "GB", "FR"]) {
      for (let qty = 1; qty <= MAX_ORDER_QUANTITY; qty++) {
        const cur = client.currencyForCountry(country);
        const clientTotal = clientCents[cur] * qty + client.shippingCentsFor(country);
        const r = await quoteCheckout({ country, quantity: qty });
        expect(r.ok && r.quote.amount, `${country}/${qty}`).toBe(clientTotal);
      }
    }
  });
});

describe("price change while a payment is in flight (Stripe)", () => {
  it("PI created at the old price, price changed, webhook later -> accepted, not flagged, old unit price frozen on the order", async () => {
    const createdSec = Math.floor(Date.now() / 1000) - 3600; // PI sprzed godziny (stara cena 699)
    await setPrice(59900, 14900);                              // zmiana ceny 10 min temu? teraz
    const piId = uniq("pi");
    const ev = paymentIntentEvent({
      piId, amount: 69900, created: createdSec,
      metadata: meta({ unit_cents: "69900" }),
    });
    const res = await stripeWebhook(signedRequest(ev));
    expect(res.status).toBe(200);
    const o = await orderFor(piId);
    expect(o).not.toBeNull();
    expect(o!.adminNotes ?? "").not.toMatch(/DO SPRAWDZENIA/);
    expect(o!.unitCents).toBe(69900);
    expect(alertMails()).toHaveLength(0);
  });

  it("PI created at the new price after the change -> accepted at the new price", async () => {
    await setPrice(59900, 14900, Date.now() - 3600_000);
    const piId = uniq("pi");
    const res = await stripeWebhook(signedRequest(paymentIntentEvent({
      piId, amount: 59900, metadata: meta({ unit_cents: "59900" }),
    })));
    expect(res.status).toBe(200);
    const o = await orderFor(piId);
    expect(o!.adminNotes ?? "").not.toMatch(/DO SPRAWDZENIA/);
    expect(o!.unitCents).toBe(59900);
  });

  it("forged unit price in metadata (not current, not in history) -> order flagged + admin alert", async () => {
    const piId = uniq("pi");
    const res = await stripeWebhook(signedRequest(paymentIntentEvent({
      piId, amount: 100, metadata: meta({ unit_cents: "100" }),
    })));
    expect(res.status).toBe(200);
    const o = await orderFor(piId);
    expect(o!.adminNotes).toMatch(/DO SPRAWDZENIA/);
    expect(o!.adminNotes).toMatch(/spoza cennika\/historii/);
    expect(alertMails().length).toBeGreaterThan(0);
  });

  it("old price used for a PI created long AFTER the change (outside the margin) -> flagged", async () => {
    await setPrice(59900, 14900, Date.now() - 2 * 3600_000);
    const piId = uniq("pi");
    await stripeWebhook(signedRequest(paymentIntentEvent({
      piId, amount: 69900, metadata: meta({ unit_cents: "69900" }), // created = teraz
    })));
    expect((await orderFor(piId))!.adminNotes).toMatch(/DO SPRAWDZENIA/);
  });

  it("garbage unit_cents -> flagged; missing unit_cents (old PI) -> current price", async () => {
    const a = uniq("pi");
    await stripeWebhook(signedRequest(paymentIntentEvent({ piId: a, amount: 69900, metadata: meta({ unit_cents: "abc" }) })));
    expect((await orderFor(a))!.adminNotes).toMatch(/DO SPRAWDZENIA/);
    const b = uniq("pi");
    await stripeWebhook(signedRequest(paymentIntentEvent({ piId: b, amount: 69900, metadata: meta() })));
    expect((await orderFor(b))!.adminNotes ?? "").not.toMatch(/DO SPRAWDZENIA/);
  });

  it("legacy promo=bf2026 metadata gets no special path (priced like any other PI)", async () => {
    const piId = uniq("pi");
    await stripeWebhook(signedRequest(paymentIntentEvent({ piId, amount: 54900, metadata: meta({ promo: "bf2026" }) })));
    expect((await orderFor(piId))!.adminNotes).toMatch(/DO SPRAWDZENIA/);
  });

  it("allowedFrozenUnitCents: bounded window (FROZEN_PRICE_MAX_AGE) — very old PI only gets the current price", async () => {
    await setPrice(59900, 14900, Date.now() - 1000);
    const recent = await allowedFrozenUnitCents("pln", Date.now() - 3600_000);
    expect([...recent].sort()).toEqual([59900, 69900]);
    const ancient = await allowedFrozenUnitCents("pln", Date.now() - 60 * DAY);
    expect([...ancient]).toEqual([59900]);
  });

  it("expectedPaidAmount with frozen price + coupon: discount from the frozen subtotal", async () => {
    const created = Date.now() - 600_000;
    await setPrice(59900, 14900);
    const e = await expectedPaidAmount("PL", "TEN", 2, { unitCents: "69900", createdAtMs: created });
    expect(e).toMatchObject({ unitCents: 69900, discountCents: 13980, amount: 139800 - 13980, unitCentsRejected: false });
  });
});

describe("admin API /api/admin/shop/price (owner only)", () => {
  async function req(method: "GET" | "PUT", cookie: string | null, body?: unknown) {
    return new NextRequest("http://localhost/api/admin/shop/price", {
      method,
      headers: { "content-type": "application/json", ...(cookie ? { cookie: `${COOKIE_NAME}=${cookie}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  it("401 without session, 403 for a moderator (even with all sections)", async () => {
    expect((await priceGet(await req("GET", null))).status).toBe(401);
    const { moderator } = await createModerator(uniq("mod"), ["orders", "coupons", "inventory", "dashboard"]);
    const { cookie } = await createAdminSession(null, null, moderator.id);
    expect((await priceGet(await req("GET", cookie))).status).toBe(403);
    expect((await pricePut(await req("PUT", cookie, { pln: 100, eur: 100 }))).status).toBe(403);
  });

  it("owner: validates, saves, returns history", async () => {
    const { cookie } = await createAdminSession(null, null);
    for (const bad of [{ pln: 69900 }, { pln: "69900", eur: 16900 }, { pln: 50, eur: 16900 }, { pln: 69900, eur: 2_000_000 }, { pln: 699.99, eur: 16900 }]) {
      expect((await pricePut(await req("PUT", cookie, bad))).status, JSON.stringify(bad)).toBe(400);
    }
    const ok = await pricePut(await req("PUT", cookie, { pln: 64900, eur: 15900, reason: "Święta" }));
    expect(ok.status).toBe(200);
    const j = await ok.json();
    expect(j.cents).toEqual({ pln: 64900, eur: 15900 });
    expect(j.changed).toBe(true);
    expect(j.history[0]).toMatchObject({ old: { pln: 69900, eur: 16900 }, new: { pln: 64900, eur: 15900 }, reason: "Święta" });
    expect(j.history[0].actor).toMatch(/właściciel/);
    const g = await (await priceGet(await req("GET", cookie))).json();
    expect(g.cents).toEqual({ pln: 64900, eur: 15900 });
  });
});
