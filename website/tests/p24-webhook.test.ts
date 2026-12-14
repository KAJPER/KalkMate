import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendMail } from "@/lib/mailer";
import { POST } from "@/app/api/webhooks/p24/route";
import { setOrderCoupon, reserveCoupon, COUPON_RESERVATION_TTL_P24_MS } from "@/lib/coupons";
import { couponRow, getOrder, prisma, seedCoupon, seedOrder, uniq } from "./helpers/db";

const mail = vi.mocked(sendMail);
const CRC = "test-crc-key"; // == P24_CRC in setupEnv.ts
const MERCHANT = 12345;

// Niezalezna implementacja podpisu z dokumentacji P24 (sha384 z JSON-a o
// ustalonej kolejnosci pol) — NIE importujemy lib/przelewy24.
function p24Sign(n: Record<string, unknown>): string {
  const obj = {
    merchantId: n.merchantId, posId: n.posId, sessionId: n.sessionId, amount: n.amount,
    originAmount: n.originAmount, currency: n.currency, orderId: n.orderId, methodId: n.methodId,
    statement: n.statement, crc: CRC,
  };
  return createHash("sha384").update(JSON.stringify(obj)).digest("hex");
}

function notification(over: Record<string, unknown> = {}) {
  const base: Record<string, unknown> = {
    merchantId: MERCHANT, posId: MERCHANT, sessionId: uniq("sess"), amount: 69900, originAmount: 69900,
    currency: "PLN", orderId: 987654321, methodId: 181, statement: "P24-TEST-STATEMENT", ...over,
  };
  if (!("sign" in over)) base.sign = p24Sign(base);
  return base;
}

function req(body: unknown, raw?: string) {
  return new NextRequest("http://localhost/api/webhooks/p24", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: raw ?? JSON.stringify(body),
  });
}

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  mail.mockClear();
  fetchMock = vi.fn(async () => new Response(JSON.stringify({ data: { status: "success" } }), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { vi.unstubAllGlobals(); });

const alertMails = () => mail.mock.calls.filter(([m]) => String(m.subject).startsWith("[KalkMate ALERT]"));
const customerMails = () => mail.mock.calls.filter(([m]) => !String(m.subject).startsWith("[KalkMate ALERT]"));

async function pendingOrder(over: Parameters<typeof seedOrder>[0] extends infer T ? Partial<T> : never = {}) {
  const sessionId = uniq("sess");
  const id = await seedOrder({ amount: 69900, currency: "pln", p24SessionId: sessionId, ...over } as Parameters<typeof seedOrder>[0]);
  return { id, sessionId };
}

describe("P24 webhook: request validation and signature", () => {
  it("invalid JSON -> 400", async () => {
    const res = await POST(req(null, "{not json"));
    expect(res.status).toBe(400);
  });

  it("missing required fields -> 400", async () => {
    const n = notification();
    delete n.sessionId;
    expect((await POST(req(n))).status).toBe(400);
    expect((await POST(req(notification({ sign: undefined })))).status).toBe(400);
  });

  it("wrong signature -> 400; order untouched; P24 verify never called", async () => {
    const { id, sessionId } = await pendingOrder();
    const res = await POST(req(notification({ sessionId, sign: "0".repeat(96) })));
    expect(res.status).toBe(400);
    expect((await getOrder(id))!.status).toBe("pending");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mail).not.toHaveBeenCalled();
  });

  it("signature made with another CRC -> 400", async () => {
    const { id, sessionId } = await pendingOrder();
    const n = notification({ sessionId, sign: undefined });
    delete n.sign;
    const forged = createHash("sha384").update(JSON.stringify({
      merchantId: n.merchantId, posId: n.posId, sessionId, amount: n.amount, originAmount: n.originAmount,
      currency: n.currency, orderId: n.orderId, methodId: n.methodId, statement: n.statement, crc: "attacker-crc",
    })).digest("hex");
    expect((await POST(req({ ...n, sign: forged }))).status).toBe(400);
    expect((await getOrder(id))!.status).toBe("pending");
  });

  it("body tampered after signing (amount lowered to 1.00) -> 400", async () => {
    const { id, sessionId } = await pendingOrder();
    const n = notification({ sessionId });
    expect((await POST(req({ ...n, amount: 100 }))).status).toBe(400);
    expect((await getOrder(id))!.status).toBe("pending");
  });

  it("tampered currency / orderId -> 400", async () => {
    const { sessionId } = await pendingOrder();
    const n = notification({ sessionId });
    expect((await POST(req({ ...n, currency: "EUR" }))).status).toBe(400);
    expect((await POST(req({ ...n, orderId: 1 }))).status).toBe(400);
  });
});

describe("P24 webhook: order settlement", () => {
  it("valid notification verifies with P24 (PUT /transaction/verify), marks paid, mails the customer", async () => {
    const { id, sessionId } = await pendingOrder();
    const res = await POST(req(notification({ sessionId })));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://sandbox.przelewy24.pl/api/v1/transaction/verify");
    expect(init.method).toBe("PUT");
    const sent = JSON.parse(String(init.body));
    expect(sent).toMatchObject({ merchantId: MERCHANT, sessionId, amount: 69900, currency: "PLN", orderId: 987654321 });
    const expectedVerifySign = createHash("sha384").update(JSON.stringify({
      sessionId, orderId: 987654321, amount: 69900, currency: "PLN", crc: CRC,
    })).digest("hex");
    expect(sent.sign).toBe(expectedVerifySign);
    expect(String((init.headers as Record<string, string>).Authorization)).toMatch(/^Basic /);

    const order = await getOrder(id);
    expect(order!.status).toBe("paid");
    expect(order!.paidAt).toBeTruthy();
    expect(order!.fulfillmentStatus).toBe("unfulfilled");
    expect(customerMails()).toHaveLength(1);
    expect(customerMails()[0][0].to).toBe("jan@example.test");
    expect(alertMails()).toHaveLength(0);
  });

  it("idempotent: a repeated notification does not re-verify, re-mail or re-count", async () => {
    await seedCoupon({ code: "P24ONCE", type: "percent", value: 10, maxUses: 3 });
    const { id, sessionId } = await pendingOrder({ amount: 62910 });
    await setOrderCoupon(id, "P24ONCE", 6990);
    const n = notification({ sessionId, amount: 62910, originAmount: 62910 });

    expect((await POST(req(n))).status).toBe(200);
    expect((await POST(req(n))).status).toBe(200);
    expect((await POST(req(n))).status).toBe(200);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(customerMails()).toHaveLength(1);
    expect((await couponRow("P24ONCE"))!.usedCount).toBe(1);
    expect((await getOrder(id))!.status).toBe("paid");
  });

  it("consumes the coupon reservation made at checkout (reservation is consumed, not double counted)", async () => {
    await seedCoupon({ code: "P24RES", type: "percent", value: 10, maxUses: 1 });
    const { id, sessionId } = await pendingOrder({ amount: 62910 });
    const rid = await reserveCoupon({ code: "P24RES", ref: id, ttlMs: COUPON_RESERVATION_TTL_P24_MS });
    expect(rid).toBeTruthy();
    await setOrderCoupon(id, "P24RES", 6990);
    await POST(req(notification({ sessionId, amount: 62910, originAmount: 62910 })));
    expect((await couponRow("P24RES"))!.usedCount).toBe(1);
    const res = await prisma.$queryRaw<{ consumed: number | bigint }[]>`
      SELECT (consumedAt IS NOT NULL) AS consumed FROM CouponReservation WHERE id = ${rid}`;
    expect(Number(res[0].consumed)).toBe(1);
  });

  it("concurrent duplicate notifications: order settled once, one customer mail", async () => {
    const { id, sessionId } = await pendingOrder();
    const n = notification({ sessionId });
    const rs = await Promise.all([POST(req(n)), POST(req(n)), POST(req(n))]);
    expect(rs.map((r) => r.status)).toEqual([200, 200, 200]);
    expect((await getOrder(id))!.status).toBe("paid");
    expect(customerMails()).toHaveLength(1);
  });

  it("amount mismatch (validly signed 1.00 PLN for a 699.00 order): NOT verified, NOT paid, flagged + alert", async () => {
    const { id, sessionId } = await pendingOrder();
    const res = await POST(req(notification({ sessionId, amount: 100, originAmount: 100 })));
    expect(res.status).toBe(200); // ack so P24 stops retrying; P24 refunds unverified payments
    expect(fetchMock).not.toHaveBeenCalled();
    const order = await getOrder(id);
    expect(order!.status).toBe("pending");
    expect(order!.adminNotes).toContain("DO SPRAWDZENIA");
    expect(alertMails()).toHaveLength(1);
    expect(customerMails()).toHaveLength(0);
    // repeat delivery does not alert twice
    await POST(req(notification({ sessionId, amount: 100, originAmount: 100 })));
    expect(alertMails()).toHaveLength(1);
  });

  it("currency mismatch (EUR notification for a PLN order, same number) -> not paid", async () => {
    const { id, sessionId } = await pendingOrder();
    await POST(req(notification({ sessionId, currency: "EUR" })));
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await getOrder(id))!.status).toBe("pending");
    expect(alertMails()).toHaveLength(1);
  });

  it("EUR order paid in EUR settles (case-insensitive currency compare)", async () => {
    const { id, sessionId } = await pendingOrder({ amount: 18900, currency: "eur", country: "DE" });
    const res = await POST(req(notification({ sessionId, amount: 18900, originAmount: 18900, currency: "EUR" })));
    expect(res.status).toBe(200);
    expect((await getOrder(id))!.status).toBe("paid");
  });

  it("unknown sessionId -> 200 (no endless retries), nothing changes", async () => {
    const before = await prisma.order.count({ where: { status: "paid" } });
    const res = await POST(req(notification({ sessionId: uniq("ghost") })));
    expect(res.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await prisma.order.count({ where: { status: "paid" } })).toBe(before);
    expect(mail).not.toHaveBeenCalled();
  });

  it("P24 verify failure (HTTP 500) -> route returns 500 so P24 retries; order stays pending", async () => {
    fetchMock.mockResolvedValueOnce(new Response("boom", { status: 500 }));
    const { id, sessionId } = await pendingOrder();
    const res = await POST(req(notification({ sessionId })));
    expect(res.status).toBe(500);
    expect((await getOrder(id))!.status).toBe("pending");
    expect(customerMails()).toHaveLength(0);
    // retry after P24 recovers succeeds
    const retry = await POST(req(notification({ sessionId })));
    expect(retry.status).toBe(200);
    expect((await getOrder(id))!.status).toBe("paid");
  });

  it("P24 verify network error -> 500, order stays pending", async () => {
    fetchMock.mockRejectedValueOnce(new Error("ECONNRESET"));
    const { id, sessionId } = await pendingOrder();
    expect((await POST(req(notification({ sessionId })))).status).toBe(500);
    expect((await getOrder(id))!.status).toBe("pending");
  });

  it("payment for an already cancelled order: recorded as paid, but flagged for the owner, no confirmation mail", async () => {
    const { id, sessionId } = await pendingOrder({ fulfillmentStatus: "cancelled" });
    const res = await POST(req(notification({ sessionId })));
    expect(res.status).toBe(200);
    const order = await getOrder(id);
    expect(order!.status).toBe("paid");
    expect(order!.fulfillmentStatus).toBe("cancelled"); // not silently revived
    expect(order!.adminNotes).toContain("WPŁATA PO ANULOWANIU");
    expect(alertMails()).toHaveLength(1);
    expect(customerMails()).toHaveLength(0);
  });
});

describe("P24 webhook: price changed in the admin while the transfer was pending", () => {
  it("order created at the old price (69900), owner changes the price, webhook pays 69900 -> paid, no mismatch alert", async () => {
    const { setProductCents, invalidateProductPriceCache } = await import("@/lib/shopPrice");
    const { id, sessionId } = await pendingOrder({ amount: 69900 });
    await setProductCents({ pln: 59900, eur: 14900 }, { actor: "test" });
    try {
      const res = await POST(req(notification({ sessionId, amount: 69900, originAmount: 69900 })));
      expect(res.status).toBe(200);
      const o = await getOrder(id);
      expect(o!.status).toBe("paid");
      expect(o!.adminNotes ?? "").not.toMatch(/DO SPRAWDZENIA/);
      expect(alertMails().filter(([m]) => /niezgodn/i.test(String(m.subject)))).toHaveLength(0);
    } finally {
      await prisma.$executeRawUnsafe(`DELETE FROM "AppSetting" WHERE "key" = 'productCents'`);
      invalidateProductPriceCache();
    }
  });
});
