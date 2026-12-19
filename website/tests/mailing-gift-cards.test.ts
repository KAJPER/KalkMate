import { createHash, randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendMail } from "@/lib/mailer";
import { POST as p24Webhook } from "@/app/api/webhooks/p24/route";
import { POST as stripeWebhook } from "@/app/api/webhooks/stripe/route";
import {
  createPendingGiftCard, getGiftCard, markGiftCardPaid, validateGiftCardInput, warsawToday,
  sendAtFromDate, GIFT_CARD_P24_PREFIX, type GiftCardInput,
} from "@/lib/giftCards";
import { getFlow } from "@/lib/mailing/core";
import { giftCardDeliveryEmail, GIFT_CARD_DELIVERY_FLOW } from "@/lib/mailing/flows/giftCards";
import { getCoupon } from "@/lib/coupons";
import { prisma } from "./helpers/db";
import { paymentIntentEvent, signedRequest } from "./helpers/stripeEvents";

const mail = vi.mocked(sendMail);
const CRC = "test-crc-key"; // == P24_CRC w setupEnv.ts
const MERCHANT = 12345;

function p24Notification(sessionId: string, amount: number) {
  const n: Record<string, unknown> = {
    merchantId: MERCHANT, posId: MERCHANT, sessionId, amount, originAmount: amount,
    currency: "PLN", orderId: 555000111, methodId: 181, statement: "P24-GIFT",
  };
  n.sign = createHash("sha384").update(JSON.stringify({ ...n, crc: CRC })).digest("hex");
  return new NextRequest("http://localhost/api/webhooks/p24", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(n),
  });
}

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function input(over: Partial<GiftCardInput> = {}): GiftCardInput {
  return {
    amountCents: 30000, buyerName: "Ciocia Ania", buyerEmail: `ania-${randomUUID().slice(0, 8)}@example.test`,
    recipientName: "Kuba", recipientEmail: `kuba-${randomUUID().slice(0, 8)}@example.test`,
    message: "Powodzenia <b>na maturze</b>!\n[klik](https://evil.example)", sendDate: addDays(warsawToday(), 10),
    locale: "pl", ...over,
  };
}

const mailsTo = (to: string) => mail.mock.calls.filter(([m]) => m.to === to);

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  mail.mockClear();
  fetchMock = vi.fn(async () => new Response(JSON.stringify({ data: { status: "success" } }), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("gift cards: validation", () => {
  const base = {
    amount: 200, buyerName: "Ania", buyerEmail: "a@example.test", recipientName: "Kuba",
    recipientEmail: "k@example.test", message: "", sendDate: warsawToday(), terms: true,
  };
  it("accepts a valid form", () => {
    const v = validateGiftCardInput(base);
    expect(v.ok && v.data.amountCents).toBe(20000);
  });
  it("rejects amount out of range, long message, bad dates, no terms", () => {
    expect(validateGiftCardInput({ ...base, amount: 49 }).ok).toBe(false);
    expect(validateGiftCardInput({ ...base, amount: 2001 }).ok).toBe(false);
    expect(validateGiftCardInput({ ...base, amount: 100.5 }).ok).toBe(false);
    expect(validateGiftCardInput({ ...base, message: "x".repeat(301) }).ok).toBe(false);
    expect(validateGiftCardInput({ ...base, message: "x".repeat(300) }).ok).toBe(true);
    expect(validateGiftCardInput({ ...base, sendDate: addDays(warsawToday(), -1) }).ok).toBe(false);
    expect(validateGiftCardInput({ ...base, sendDate: addDays(warsawToday(), 366) }).ok).toBe(false);
    expect(validateGiftCardInput({ ...base, sendDate: addDays(warsawToday(), 365) }).ok).toBe(true);
    expect(validateGiftCardInput({ ...base, sendDate: "2026-02-30" }).ok).toBe(false);
    expect(validateGiftCardInput({ ...base, terms: false }).ok).toBe(false);
  });
  it("sendAt = 9:00 Warsaw time (winter UTC+1, summer UTC+2)", () => {
    expect(sendAtFromDate("2027-01-15")).toBe("2027-01-15T08:00:00.000Z");
    expect(sendAtFromDate("2027-07-15")).toBe("2027-07-15T07:00:00.000Z");
  });
});

describe("gift cards: P24 payment -> coupon + confirmation, delivery on sendAt only, once", () => {
  it("full flow", async () => {
    const sessionId = `${GIFT_CARD_P24_PREFIX}${randomUUID()}`;
    const card = await createPendingGiftCard({ ...input(), provider: "p24", paymentRef: sessionId });

    const res = await p24Webhook(p24Notification(sessionId, 30000));
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1); // verify P24

    const paid = (await getGiftCard(card.id))!;
    expect(paid.paidAt).toBeTruthy();
    expect(paid.code).toMatch(/^KARTA-[A-Z2-9]{5}-[A-Z2-9]{5}$/);
    expect(paid.sentAt).toBeNull();

    // Kupon kwotowy, jednorazowy, bez przypiecia do e-maila, wazny 12 mies. od doreczenia.
    const coupon = (await getCoupon(paid.code!))!;
    expect(coupon.type).toBe("fixed");
    expect(Number(coupon.value)).toBe(30000);
    expect(Number(coupon.maxUses)).toBe(1);
    expect(Number(coupon.active)).toBe(1);
    const extra = await prisma.$queryRaw<{ email: string | null; source: string | null }[]>`
      SELECT "email", "source" FROM "Coupon" WHERE "code" = ${paid.code}`;
    expect(extra[0]).toEqual({ email: null, source: "gift-card" });
    const sendDate = card.sendAt.slice(0, 10);
    expect(coupon.expiresAt).toBe(`${Number(sendDate.slice(0, 4)) + 1}${sendDate.slice(4)}`);

    // Potwierdzenie do kupujacego z kodem; nic do obdarowanego (sendAt w przyszlosci).
    const buyerMails = mailsTo(card.buyerEmail);
    expect(buyerMails).toHaveLength(1);
    expect(String(buyerMails[0][0].html)).toContain(paid.code!);
    expect(mailsTo(card.recipientEmail)).toHaveLength(0);

    // Powtorzony webhook: bez drugiego kodu / maila / verify.
    await p24Webhook(p24Notification(sessionId, 30000));
    expect((await getGiftCard(card.id))!.code).toBe(paid.code);
    expect(mailsTo(card.buyerEmail)).toHaveLength(1);
    const n = await prisma.$queryRaw<{ n: bigint | number }[]>`SELECT COUNT(*) AS n FROM "Coupon" WHERE "source" = 'gift-card' AND "value" = 30000 AND "code" = ${paid.code}`;
    expect(Number(n[0].n)).toBe(1);

    // Cron przed sendAt — nic.
    const flow = getFlow(GIFT_CARD_DELIVERY_FLOW)!;
    await flow.run!();
    expect(mailsTo(card.recipientEmail)).toHaveLength(0);

    // Nadszedl dzien wysylki — jeden mail; kolejny przebieg nic nie wysyla.
    await prisma.$executeRaw`UPDATE "GiftCard" SET "sendAt" = ${new Date(Date.now() - 60_000).toISOString()} WHERE "id" = ${card.id}`;
    await flow.run!();
    const recip = mailsTo(card.recipientEmail);
    expect(recip).toHaveLength(1);
    const html = String(recip[0][0].html);
    expect(html).toContain(paid.code!);
    expect(html).toContain("300 zł");
    // Dedykacja escapowana, bez markdownu -> linku.
    expect(html).toContain("Powodzenia &lt;b&gt;na maturze&lt;/b&gt;!<br>[klik](https://evil.example)");
    expect(html).not.toContain('href="https://evil.example');
    expect((await getGiftCard(card.id))!.sentAt).toBeTruthy();

    await flow.run!();
    expect(mailsTo(card.recipientEmail)).toHaveLength(1);
  });

  it("wrong P24 amount -> no verify, no code, no mail", async () => {
    const sessionId = `${GIFT_CARD_P24_PREFIX}${randomUUID()}`;
    const card = await createPendingGiftCard({ ...input(), provider: "p24", paymentRef: sessionId });
    const res = await p24Webhook(p24Notification(sessionId, 100));
    expect(res.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
    const after = (await getGiftCard(card.id))!;
    expect(after.paidAt).toBeNull();
    expect(after.code).toBeNull();
    expect(mailsTo(card.buyerEmail)).toHaveLength(0);
  });
});

describe("gift cards: Stripe payment", () => {
  it("kind=giftcard -> card paid, no Order created; sendDate today -> delivered right away", async () => {
    const card = await createPendingGiftCard({ ...input({ sendDate: warsawToday(), amountCents: 10000 }), provider: "stripe" });
    // sendAt dzisiaj o 9:00 moze byc jeszcze przed nami — wymus "juz".
    await prisma.$executeRaw`UPDATE "GiftCard" SET "sendAt" = ${new Date(Date.now() - 1000).toISOString()} WHERE "id" = ${card.id}`;
    const piId = `pi_gift${randomUUID().replace(/-/g, "").slice(0, 16)}`;
    const ordersBefore = await prisma.order.count();

    const res = await stripeWebhook(signedRequest(paymentIntentEvent({
      piId, amount: 10000, metadata: { kind: "giftcard", gift_card_id: card.id },
    })));
    expect(res.status).toBe(200);
    expect(await prisma.order.count()).toBe(ordersBefore);

    const paid = (await getGiftCard(card.id))!;
    expect(paid.paymentRef).toBe(piId);
    expect(paid.code).toBeTruthy();
    expect(paid.sentAt).toBeTruthy();
    expect(mailsTo(card.buyerEmail)).toHaveLength(1);
    expect(mailsTo(card.recipientEmail)).toHaveLength(1);

    // Ponowne oplacenie (np. drugi event) — idempotentne.
    expect(await markGiftCardPaid({ giftCardId: card.id, paymentRef: piId, amountCents: 10000, currency: "pln" })).toBe("already_paid");
    expect(mailsTo(card.recipientEmail)).toHaveLength(1);
    expect(mailsTo(card.buyerEmail)).toHaveLength(1);
  });

  it("amount mismatch / non-PLN -> no code", async () => {
    const card = await createPendingGiftCard({ ...input(), provider: "stripe", paymentRef: "pi_x" });
    expect(await markGiftCardPaid({ giftCardId: card.id, paymentRef: "pi_x", amountCents: 30000, currency: "eur" })).toBe("amount_mismatch");
    expect((await getGiftCard(card.id))!.code).toBeNull();
  });
});

describe("gift cards: templates", () => {
  it("delivery mail in PL/EN/DE, escaped names", async () => {
    const card = await createPendingGiftCard({ ...input({ recipientName: "Kuba <script>" }), provider: "p24", paymentRef: `${GIFT_CARD_P24_PREFIX}${randomUUID()}` });
    for (const locale of ["pl", "en", "de"] as const) {
      const m = giftCardDeliveryEmail({ ...card, code: "KARTA-AAAAA-BBBBB", expiresAt: "2027-12-31", locale });
      expect(m.html).toContain("KARTA-AAAAA-BBBBB");
      expect(m.html).not.toContain("<script>");
    }
    const flow = getFlow(GIFT_CARD_DELIVERY_FLOW)!;
    expect(flow.category).toBe("transactional");
    expect((await flow.preview("de")).subject).toContain("Geschenk");
    expect((await getFlow("gift-card-purchase-confirmation")!.preview("en")).subject).toContain("gift card");
  });
});
