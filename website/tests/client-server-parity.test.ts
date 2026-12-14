import { describe, expect, it } from "vitest";
import * as server from "@/lib/checkoutPricing";
import * as client from "@/lib/content/shop";

// shop.ts (przegladarka, tylko wyswietlanie) trzyma wlasna kopie cennika.
// Te testy pilnuja, zeby kopie sie nie rozjechaly.

describe("client shop.ts vs server checkoutPricing.ts", () => {
  it("default product prices agree (client keys are upper-case)", () => {
    expect(client.DEFAULT_PRODUCT_CENTS.PLN).toBe(server.DEFAULT_PRODUCT_CENTS.pln);
    expect(client.DEFAULT_PRODUCT_CENTS.EUR).toBe(server.DEFAULT_PRODUCT_CENTS.eur);
  });

  it("MAX_ORDER_QUANTITY agrees", () => {
    expect(client.MAX_ORDER_QUANTITY).toBe(server.MAX_ORDER_QUANTITY);
  });

  it("EU country sets are identical", () => {
    expect([...client.EU_COUNTRIES].sort()).toEqual([...server.EU_COUNTRIES].sort());
  });

  it("clampQuantity result is always accepted by the server's parseOrderQuantity", () => {
    for (const raw of [undefined, null, "", "abc", -5, 0, 1, 2.9, 5, 6, 99, "3", NaN, Infinity]) {
      const q = client.clampQuantity(raw);
      expect(server.parseOrderQuantity(q), String(raw)).toEqual({ ok: true, quantity: q });
    }
  });

  const canonical = ["PL", "DE", "FR", "ES", "SE", "HU", "CZ", "US", "GB", "CH", "UA", "JP"];

  it("shipping and currency agree for canonical upper-case country codes", () => {
    for (const c of canonical) {
      expect(client.shippingCentsFor(c), c).toBe(server.shippingCentsForCountry(c));
      expect(client.currencyForCountry(c).toLowerCase(), c).toBe(server.currencyForCountry(c));
    }
  });

  // Naprawione 2026-12-14: klient normalizuje kraj tak samo jak serwer
  // (wczesniej "pl"/""/" PL " dawaly w formularzu EUR + wysylke 35 EUR).
  it("client shippingCentsFor/currencyForCountry normalise like the server", () => {
    for (const c of ["pl", " PL ", "", "de", " de "]) {
      expect(client.shippingCentsFor(c), `shipping ${JSON.stringify(c)}`).toBe(server.shippingCentsForCountry(c));
      expect(client.currencyForCountry(c).toLowerCase(), `currency ${JSON.stringify(c)}`).toBe(server.currencyForCountry(c));
    }
  });
});
