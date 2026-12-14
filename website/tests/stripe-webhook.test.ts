import { beforeEach, describe, expect, it, vi } from "vitest";
import { sendMail } from "@/lib/mailer";
import { POST } from "@/app/api/webhooks/stripe/route";
import { couponRow, prisma, seedCoupon, uniq } from "./helpers/db";
import { eventId, paymentIntentEvent, signedRequest } from "./helpers/stripeEvents";

const mail = vi.mocked(sendMail);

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

async function post(event: unknown, opts?: Parameters<typeof signedRequest>[1]) {
  return POST(signedRequest(event, opts));
}

async function orderFor(piId: string) {
  return prisma.order.findUnique({ where: { stripePaymentIntentId: piId } });
}
async function allOrders() { return prisma.order.count(); }
async function processedEvents(): Promise<number> {
  try {
    const r = await prisma.$queryRaw<{ n: number | bigint }[]>`SELECT COUNT(*) AS n FROM ProcessedStripeEvent`;
    return Number(r[0].n);
  } catch { return 0; }
}
const alertMails = () => mail.mock.calls.filter(([m]) => String(m.subject).startsWith("[KalkMate ALERT]"));
const customerMails = () => mail.mock.calls.filter(([m]) => !String(m.subject).startsWith("[KalkMate ALERT]"));

beforeEach(() => { mail.mockClear(); });

describe("Stripe webhook: signature verification", () => {
  it("missing stripe-signature header -> 400, nothing written", async () => {
    const ev = paymentIntentEvent({ piId: uniq("pi"), amount: 69900, metadata: meta() });
    const before = await allOrders();
    const res = await post(ev, { signature: null });
    expect(res.status).toBe(400);
    expect(await allOrders()).toBe(before);
    expect(await processedEvents()).toBe(0);
  });

  it("garbage signature -> 400, no order, no mail, event not marked processed", async () => {
    const piId = uniq("pi");
    const res = await post(paymentIntentEvent({ piId, amount: 69900, metadata: meta() }), { signature: "t=1,v1=deadbeef" });
    expect(res.status).toBe(400);
    expect(await orderFor(piId)).toBeNull();
    expect(mail).not.toHaveBeenCalled();
    expect(await processedEvents()).toBe(0);
  });

  it("signed with the wrong secret -> 400", async () => {
    const piId = uniq("pi");
    const res = await post(paymentIntentEvent({ piId, amount: 69900, metadata: meta() }), { secret: "whsec_attacker" });
    expect(res.status).toBe(400);
    expect(await orderFor(piId)).toBeNull();
  });

  it("body tampered after signing (amount lowered) -> 400", async () => {
    const piId = uniq("pi");
    const ev = paymentIntentEvent({ piId, amount: 69900, metadata: meta() });
    const signedBody = JSON.stringify(ev);
    const tampered = signedBody.replace("69900", "100");
    // sign the original, send the tampered body
    const good = signedRequest(ev, { body: signedBody });
    const sig = good.headers.get("stripe-signature")!;
    const res = await post(ev, { body: tampered, signature: sig });
    expect(res.status).toBe(400);
    expect(await orderFor(piId)).toBeNull();
  });

  it("replayed old signature (timestamp outside 5 min tolerance) -> 400", async () => {
    const piId = uniq("pi");
    const old = Math.floor(Date.now() / 1000) - 3600;
    const res = await post(paymentIntentEvent({ piId, amount: 69900, metadata: meta() }), { timestamp: old });
    expect(res.status).toBe(400);
    expect(await orderFor(piId)).toBeNull();
  });
});

describe("Stripe webhook: payment_intent.succeeded", () => {
  it("creates one paid order with server-side fields and sends the customer confirmation", async () => {
    const piId = uniq("pi");
    const res = await post(paymentIntentEvent({ piId, amount: 69900, currency: "pln", metadata: meta() }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true });

    const order = await orderFor(piId);
    expect(order).toMatchObject({
      status: "paid", amount: 69900, currency: "pln", customerEmail: "buyer@example.test",
      customerName: "Jan Kowalski", customerCountry: "PL", fulfillmentStatus: "unfulfilled", adminNotes: null,
    });
    expect(order!.orderNumber).toMatch(/^KM-\d{8}-\d{4}$/);
    expect(order!.paidAt).toBeTruthy();
    // personalization saved
    const rows = await prisma.$queryRaw<{ quantity: number; personalizedCode: string; personalizedName: string }[]>`
      SELECT quantity, personalizedCode, personalizedName FROM "Order" WHERE id = ${order!.id}`;
    expect(rows[0]).toMatchObject({ quantity: 1, personalizedCode: "1234", personalizedName: "Jan" });

    expect(customerMails()).toHaveLength(1);
    expect(customerMails()[0][0].to).toBe("buyer@example.test");
    expect(alertMails()).toHaveLength(0);
  });

  it("EUR order for Germany: amount 169 + 20 shipping is accepted without flags", async () => {
    const piId = uniq("pi");
    await post(paymentIntentEvent({ piId, amount: 18900, currency: "eur", metadata: meta({ customer_country: "DE" }) }));
    const order = await orderFor(piId);
    expect(order).toMatchObject({ status: "paid", amount: 18900, currency: "eur", adminNotes: null });
    expect(alertMails()).toHaveLength(0);
  });

  it("multi-quantity order with coupon: amount = expected, coupon consumed exactly once", async () => {
    await seedCoupon({ code: "WEBHOOK10", type: "percent", value: 10, maxUses: 5 });
    const piId = uniq("pi");
    // 2 x 699.00 = 139800, 10% = 13980 -> 125820
    const units = JSON.stringify([{ code: "1111", name: "Ala" }, { code: "2222", name: "Ola" }]);
    const ev = paymentIntentEvent({
      piId, amount: 125820,
      metadata: meta({ quantity: "2", coupon_code: "WEBHOOK10", discount_amount: "13980", personalization: units }),
    });
    expect((await post(ev)).status).toBe(200);
    const order = await orderFor(piId);
    expect(order).toMatchObject({ status: "paid", amount: 125820, adminNotes: null });
    expect((await couponRow("WEBHOOK10"))!.usedCount).toBe(1);
    const q = await prisma.$queryRaw<{ quantity: number }[]>`SELECT quantity FROM "Order" WHERE id = ${order!.id}`;
    expect(q[0].quantity).toBe(2);

    // replay: same event id and a fresh event id for the same PI -> still 1 order, 1 use
    expect((await post(ev)).status).toBe(200);
    expect((await post({ ...ev, id: eventId() })).status).toBe(200);
    expect(await prisma.order.count({ where: { stripePaymentIntentId: piId } })).toBe(1);
    expect((await couponRow("WEBHOOK10"))!.usedCount).toBe(1);
  });

  it("replay of the same event is idempotent: duplicate flag, one order, one email", async () => {
    const piId = uniq("pi");
    const ev = paymentIntentEvent({ piId, amount: 69900, metadata: meta() });
    const first = await post(ev);
    expect(await first.json()).toEqual({ received: true });
    const second = await post(ev);
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual({ received: true, duplicate: true });
    expect(await prisma.order.count({ where: { stripePaymentIntentId: piId } })).toBe(1);
    expect(customerMails()).toHaveLength(1);
  });

  it("same PaymentIntent under a different event id creates no second order or email", async () => {
    const piId = uniq("pi");
    const ev = paymentIntentEvent({ piId, amount: 69900, metadata: meta() });
    await post(ev);
    mail.mockClear();
    const res = await post({ ...ev, id: eventId() });
    expect(res.status).toBe(200);
    expect(await prisma.order.count({ where: { stripePaymentIntentId: piId } })).toBe(1);
    expect(mail).not.toHaveBeenCalled();
  });

  it("concurrent delivery of the same PI creates exactly one order", async () => {
    const piId = uniq("pi");
    const mk = () => post(paymentIntentEvent({ piId, amount: 69900, metadata: meta() }));
    const rs = await Promise.all([mk(), mk(), mk()]);
    expect(rs.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(await prisma.order.count({ where: { stripePaymentIntentId: piId } })).toBe(1);
  });

  it("PaymentIntent without customer_email (not ours, e.g. subscription invoice) creates nothing", async () => {
    const piId = uniq("pi");
    const res = await post(paymentIntentEvent({ piId, amount: 1000, metadata: {} }));
    expect(res.status).toBe(200);
    expect(await orderFor(piId)).toBeNull();
  });

  it("unhandled event type is acknowledged with 200", async () => {
    const res = await post(paymentIntentEvent({ piId: uniq("pi"), amount: 1, type: "customer.created" }));
    expect(res.status).toBe(200);
  });
});

describe("Stripe webhook: amount / currency mismatch", () => {
  async function expectFlagged(piId: string) {
    const order = await orderFor(piId);
    expect(order, "paid money must never be dropped: an order is still recorded").not.toBeNull();
    expect(order!.adminNotes).toContain("DO SPRAWDZENIA");
    expect(order!.adminNotes).toContain(piId);
    // not auto-fulfilled
    expect(order!.fulfillmentStatus).toBe("unfulfilled");
    expect(order!.shippedAt).toBeNull();
    expect(order!.trackingNumber).toBeNull();
    // admin alerted, customer NOT sent an order confirmation
    expect(alertMails()).toHaveLength(1);
    expect(alertMails()[0][0].to).toBe("alerts@example.test");
    expect(String(alertMails()[0][0].subject)).toContain(order!.orderNumber);
    expect(customerMails()).toHaveLength(0);
    return order!;
  }

  it("underpayment (6.99 instead of 699.00 PLN) -> flagged, alert, no customer mail", async () => {
    const piId = uniq("pi");
    const res = await post(paymentIntentEvent({ piId, amount: 699, metadata: meta() }));
    expect(res.status).toBe(200);
    const o = await expectFlagged(piId);
    expect(o.amount).toBe(699); // records what was actually paid
    expect(o.adminNotes).toContain("699.00 PLN"); // expected
  });

  it("wrong currency (EUR amount for a Polish address) -> flagged", async () => {
    const piId = uniq("pi");
    await post(paymentIntentEvent({ piId, amount: 69900, currency: "eur", metadata: meta() }));
    await expectFlagged(piId);
  });

  it("client lies about country: PLN amount with a German address -> flagged", async () => {
    const piId = uniq("pi");
    await post(paymentIntentEvent({ piId, amount: 69900, currency: "pln", metadata: meta({ customer_country: "DE" }) }));
    await expectFlagged(piId);
  });

  it("coupon claimed in metadata but amount not discounted -> flagged", async () => {
    await seedCoupon({ code: "REALCOUPON", type: "percent", value: 50 });
    const piId = uniq("pi");
    // claims 50% off but paid a price that matches neither full nor discounted total
    await post(paymentIntentEvent({ piId, amount: 40000, metadata: meta({ coupon_code: "REALCOUPON", discount_amount: "34950" }) }));
    await expectFlagged(piId);
  });

  it("coupon code from metadata that does not exist in DB -> flagged (couponMissing)", async () => {
    const piId = uniq("pi");
    await post(paymentIntentEvent({ piId, amount: 62910, metadata: meta({ coupon_code: "GHOST", discount_amount: "6990" }) }));
    const o = await expectFlagged(piId);
    expect(o.adminNotes).toContain("brak w bazie");
  });

  it("invalid quantity in metadata -> flagged, treated as 1 for the expected price", async () => {
    const piId = uniq("pi");
    await post(paymentIntentEvent({ piId, amount: 69900, metadata: meta({ quantity: "99" }) }));
    const o = await expectFlagged(piId);
    expect(o.adminNotes).toContain("NIEPRAWIDLOWA");
  });

  it("a flagged order is not auto-enqueued for a fiscal receipt (a correct one is)", async () => {
    const fiscal = await import("@/lib/fiscal");
    const spy = vi.spyOn(fiscal, "autoEnqueueOrderReceipt");
    spy.mockClear();
    await post(paymentIntentEvent({ piId: uniq("pi"), amount: 100, metadata: meta() }));
    expect(spy).not.toHaveBeenCalled();
    // positive control: a correct order does enqueue (proves the spy intercepts)
    await post(paymentIntentEvent({ piId: uniq("pi"), amount: 69900, metadata: meta() }));
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it("amount mismatch replay does not alert twice", async () => {
    const piId = uniq("pi");
    const ev = paymentIntentEvent({ piId, amount: 123, metadata: meta() });
    await post(ev);
    await post(ev);
    expect(alertMails()).toHaveLength(1);
  });
});

describe("Stripe webhook: refunds", () => {
  it("charge.refunded appends one note to the order and alerts once (replay safe)", async () => {
    const piId = uniq("pi");
    await post(paymentIntentEvent({ piId, amount: 69900, metadata: meta() }));
    mail.mockClear();
    const evId = eventId();
    const refund = {
      id: evId, object: "event", created: Math.floor(Date.now() / 1000), type: "charge.refunded",
      data: { object: { id: "ch_1", object: "charge", payment_intent: piId, amount: 69900, amount_refunded: 69900, currency: "pln", refunded: true } },
    };
    expect((await post(refund)).status).toBe(200);
    expect((await post(refund)).status).toBe(200); // duplicate event id
    // a different event id for the same refund: dedupe by marker is per event id, so a note is added
    const order = await orderFor(piId);
    expect(order!.adminNotes).toContain("ZWROT CALKOWITY");
    expect(order!.adminNotes!.split(evId).length - 1).toBe(1);
    expect(alertMails()).toHaveLength(1);
    expect(order!.status).toBe("paid"); // status is not changed automatically
  });
});
