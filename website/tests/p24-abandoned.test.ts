import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendMail } from "@/lib/mailer";
import { GET as resumeGET } from "@/app/api/p24/resume/route";
import {
  REMIND_AFTER_HOURS, resumePaymentUrl, sendPaymentReminders, verifyResumeCodeToken, checkP24OrderPayment, settleFromP24Check,
} from "@/lib/paymentReminders";
import { getOrderCoupon, setOrderCoupon } from "@/lib/coupons";
import { setOrderUnitCents } from "@/lib/shopPrice";
import { giveConsent } from "@/lib/newsletter";
import { setFlowEnabled } from "@/lib/mailing/core";
import { ABANDONED_COUPON_FLOW_ID, ABANDONED_REMINDER_FLOW_ID } from "@/lib/mailing/flows/abandoned";
import { createPersonalCoupon } from "@/lib/mailing/coupon";
import { couponRow, getOrder, prisma, seedOrder, uniq } from "./helpers/db";

const mail = vi.mocked(sendMail);
const HOUR = 3600_000;

// --- P24 (fetch) ---
// Stan transakcji per sessionId; brak wpisu = P24 odpowiada 404.
const p24Tx = new Map<string, { status: number; amount: number; currency: string; orderId: number }>();
const registered: { sessionId: string; amount: number; currency: string }[] = [];
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  mail.mockClear();
  registered.length = 0;
  fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const m = url.match(/\/transaction\/by\/sessionId\/([^/?]+)/);
    if (m) {
      const tx = p24Tx.get(decodeURIComponent(m[1]));
      if (!tx) return new Response(JSON.stringify({ error: "Transaction not found", code: 404 }), { status: 404 });
      return new Response(JSON.stringify({ data: { ...tx, sessionId: m[1] } }), { status: 200 });
    }
    if (url.includes("/transaction/register")) {
      const b = JSON.parse(String(init?.body));
      registered.push({ sessionId: b.sessionId, amount: b.amount, currency: b.currency });
      return new Response(JSON.stringify({ data: { token: `TOK-${registered.length}` } }), { status: 200 });
    }
    if (url.includes("/transaction/verify")) return new Response(JSON.stringify({ data: { status: "success" } }), { status: 200 });
    return new Response("unexpected", { status: 500 });
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { vi.unstubAllGlobals(); });

function addr(prefix: string): string {
  return `${uniq(prefix).toLowerCase()}@example.test`;
}

// Zamowienie P24 sprzed `hoursAgo` h. Domyslnie DE/EUR: 169 € + 20 € wysylki.
async function p24Order(o: { hoursAgo?: number; email?: string; country?: string; currency?: string; unit?: number; amount?: number; session?: string | null } = {}) {
  const email = o.email ?? addr("p24");
  const sessionId = o.session === undefined ? uniq("km") : o.session;
  const unit = o.unit ?? 16900;
  const id = await seedOrder({
    amount: o.amount ?? unit + 2000, currency: o.currency ?? "eur", country: o.country ?? "DE", email,
    p24SessionId: sessionId, createdAt: new Date(Date.now() - (o.hoursAgo ?? 3) * HOUR),
  });
  if (sessionId === null) await prisma.$executeRaw`UPDATE "Order" SET "paymentProvider" = 'p24' WHERE id = ${id}`;
  await setOrderUnitCents(id, unit);
  const order = (await getOrder(id))!;
  return { id, email, sessionId, orderNumber: order.orderNumber };
}

const mailsTo = (email: string) => mail.mock.calls.filter(([m]) => String(m.to).toLowerCase() === email);

function resumeReq(url: string): NextRequest {
  const u = new URL(url);
  return new NextRequest(`http://localhost${u.pathname}${u.search}`, { headers: { "x-real-ip": uniq("ip") } });
}

async function flowSends(flowId: string, refKey: string) {
  return prisma.$queryRaw<{ status: string }[]>`
    SELECT status FROM "MailingSend" WHERE "flowId" = ${flowId} AND "refKey" = ${refKey}`;
}

describe("przypomnienie P24: prog i stan w P24", () => {
  it("domyslny prog = 2 h: 1,5 h nie, 2,5 h tak", async () => {
    expect(REMIND_AFTER_HOURS).toBe(2);
    const young = await p24Order({ hoursAgo: 1.5 });
    const old = await p24Order({ hoursAgo: 2.5 });
    const r = await sendPaymentReminders();
    expect(r.sent).toContain(old.orderNumber);
    expect(r.sent).not.toContain(young.orderNumber);
    expect(mailsTo(young.email)).toHaveLength(0);
  });

  it("P24 zwraca 404 -> nieoplacone -> zwykle przypomnienie (bez kodu), log w abandoned-checkout-reminder", async () => {
    const o = await p24Order();
    const r = await sendPaymentReminders();
    expect(r.sent).toContain(o.orderNumber);
    expect(r.deferred).not.toContain(o.orderNumber);
    const calls = mailsTo(o.email);
    expect(calls).toHaveLength(1);
    expect(calls[0][0].html).not.toMatch(/WROC-/);
    expect(calls[0][0].html).not.toMatch(/[?&]c=/);
    expect(await flowSends(ABANDONED_REMINDER_FLOW_ID, `p24:${o.id}`)).toEqual([{ status: "sent" }]);
    // Drugi przebieg nie wysyla ponownie.
    const r2 = await sendPaymentReminders();
    expect(r2.sent).not.toContain(o.orderNumber);
    expect(mailsTo(o.email)).toHaveLength(1);
  });

  it("zamowienie bez sessionId -> nieoplacone -> przypomnienie", async () => {
    const o = await p24Order({ session: null });
    expect(await checkP24OrderPayment(o.id, null)).toEqual({ state: "unpaid" });
    const r = await sendPaymentReminders();
    expect(r.sent).toContain(o.orderNumber);
  });

  it("status 0 -> przypomnienie", async () => {
    const o = await p24Order();
    p24Tx.set(o.sessionId!, { status: 0, amount: 18900, currency: "EUR", orderId: 1 });
    expect((await sendPaymentReminders()).sent).toContain(o.orderNumber);
  });

  it("wplata znaleziona w P24 -> settle, bez maila z przypomnieniem", async () => {
    const o = await p24Order();
    p24Tx.set(o.sessionId!, { status: 2, amount: 18900, currency: "EUR", orderId: 777 });
    const r = await sendPaymentReminders();
    expect(r.settled).toContain(o.orderNumber);
    expect(r.sent).not.toContain(o.orderNumber);
    expect((await getOrder(o.id))!.status).toBe("paid");
    // Jedyny mail do klienta = potwierdzenie zamowienia, nie przypomnienie.
    for (const [m] of mailsTo(o.email)) expect(String(m.subject)).not.toMatch(/Dokończ|Complete|Schließe/);
  });
});

describe("przypomnienie P24: kod −5% tylko przy zgodzie", () => {
  it("ze zgoda: mail z kodem (flow coupon, DE), link z podpisanym kodem, kod przypiety do adresu", async () => {
    const email = addr("cons");
    await giveConsent(email, "order");
    const o = await p24Order({ email });
    const r = await sendPaymentReminders();
    expect(r.withCoupon).toContain(o.orderNumber);
    const calls = mailsTo(email);
    expect(calls).toHaveLength(1);
    const html = String(calls[0][0].html);
    const code = html.match(/WROC-[A-Z0-9]{6}/)![0];
    expect(String(calls[0][0].subject)).toMatch(/5 %/);
    expect(html).toContain("180.55"); // 189 € - 5% z 169 € (wysylka bez rabatu)
    const link = html.match(/href="([^"]*\/api\/p24\/resume[^"]*)"/)![1].replace(/&amp;/g, "&");
    const u = new URL(link);
    expect(u.searchParams.get("c")).toBe(code);
    expect(verifyResumeCodeToken(o.id, code, u.searchParams.get("ct")!)).toBe(true);
    expect(await flowSends(ABANDONED_COUPON_FLOW_ID, `p24:${o.id}`)).toEqual([{ status: "sent" }]);
    const rows = await prisma.$queryRaw<{ email: string; maxUses: number }[]>`SELECT "email", maxUses FROM Coupon WHERE code = ${code}`;
    expect(rows[0].email).toBe(email);
    expect(Number(rows[0].maxUses)).toBe(1);
  });

  it("bez zgody: bez kodu", async () => {
    const o = await p24Order();
    const r = await sendPaymentReminders();
    expect(r.withCoupon).not.toContain(o.orderNumber);
    expect(String(mailsTo(o.email)[0][0].html)).not.toMatch(/WROC-/);
  });

  it("zgoda, ale zamowienie ma juz kupon: bez kodu", async () => {
    const email = addr("hascp");
    await giveConsent(email, "order");
    const o = await p24Order({ email });
    await setOrderCoupon(o.id, "INNYKOD", 500);
    const r = await sendPaymentReminders();
    expect(r.sent).toContain(o.orderNumber);
    expect(r.withCoupon).not.toContain(o.orderNumber);
    expect(String(mailsTo(email)[0][0].html)).not.toMatch(/WROC-/);
  });

  it("zgoda, ale flow z kodem wylaczony: bez kodu", async () => {
    const email = addr("flowoff");
    await giveConsent(email, "order");
    const o = await p24Order({ email });
    await setFlowEnabled(ABANDONED_COUPON_FLOW_ID, false);
    try {
      const r = await sendPaymentReminders();
      expect(r.sent).toContain(o.orderNumber);
      expect(r.withCoupon).not.toContain(o.orderNumber);
    } finally {
      await setFlowEnabled(ABANDONED_COUPON_FLOW_ID, true);
    }
  });
});

describe("/api/p24/resume z kodem", () => {
  async function orderWithCode(email = addr("res")) {
    const o = await p24Order({ email });
    const c = await createPersonalCoupon({ email, pct: 5, days: 4, prefix: "WROC", source: ABANDONED_COUPON_FLOW_ID });
    return { ...o, code: c.code };
  }

  it("przelicza kwote raz (rabat od produktu), drugie klikniecie nic nie zmienia; settle przechodzi", async () => {
    const o = await orderWithCode();
    const url = resumePaymentUrl(o.id, o.code);
    const res = await resumeGET(resumeReq(url));
    expect(res.status).toBe(303);
    expect((await getOrder(o.id))!.amount).toBe(18900 - 845);
    expect(registered.at(-1)!.amount).toBe(18055);
    expect(await getOrderCoupon(o.id)).toEqual({ code: o.code, discountCents: 845 });
    const notes1 = (await getOrder(o.id))!.adminNotes || "";
    expect(notes1).toContain(o.code);

    const res2 = await resumeGET(resumeReq(url));
    expect(res2.status).toBe(303);
    expect((await getOrder(o.id))!.amount).toBe(18055);
    expect(registered.at(-1)!.amount).toBe(18055);
    expect((await getOrder(o.id))!.adminNotes).toBe(notes1);
    const resv = await prisma.$queryRaw<{ n: bigint }[]>`
      SELECT COUNT(*) AS n FROM "CouponReservation" WHERE "ref" = ${o.id} AND "releasedAt" IS NULL`;
    expect(Number(resv[0].n)).toBe(1);

    // Wplata z nowej sesji na nowa kwote -> zgodna z Order.amount, kupon skonsumowany.
    const newSession = registered.at(-1)!.sessionId;
    p24Tx.set(newSession, { status: 2, amount: 18055, currency: "EUR", orderId: 4242 });
    const chk = await checkP24OrderPayment(o.id, o.sessionId);
    expect(chk.state).toBe("paid");
    if (chk.state === "paid") expect(await settleFromP24Check(o.id, chk.info, "reminder")).toBe("settled");
    expect((await couponRow(o.code))!.usedCount).toBe(1);
  });

  it("wygasly kod -> platnosc bez rabatu", async () => {
    const o = await orderWithCode();
    await prisma.$executeRaw`UPDATE Coupon SET expiresAt = ${new Date(Date.now() - HOUR).toISOString()} WHERE code = ${o.code}`;
    const res = await resumeGET(resumeReq(resumePaymentUrl(o.id, o.code)));
    expect(res.status).toBe(303);
    expect((await getOrder(o.id))!.amount).toBe(18900);
    expect(registered.at(-1)!.amount).toBe(18900);
    expect(await getOrderCoupon(o.id)).toBeNull();
  });

  it("podpis kodu nie do podrobienia: inny kod / podpis z innego zamowienia / brak podpisu", async () => {
    const o = await orderWithCode();
    const other = await orderWithCode();
    const good = new URL(resumePaymentUrl(o.id, o.code));
    const t = good.searchParams.get("t")!;
    const ct = good.searchParams.get("ct")!;
    const base = `https://kalkmate.pl/api/p24/resume?o=${encodeURIComponent(o.id)}&t=${t}`;
    // podmieniony kod (prawidlowy kod innej osoby) z podpisem tego zamowienia
    await resumeGET(resumeReq(`${base}&c=${other.code}&ct=${ct}`));
    // podpis z linku innego zamowienia
    const otherCt = new URL(resumePaymentUrl(other.id, o.code)).searchParams.get("ct")!;
    await resumeGET(resumeReq(`${base}&c=${o.code}&ct=${otherCt}`));
    // bez podpisu
    await resumeGET(resumeReq(`${base}&c=${o.code}`));
    expect((await getOrder(o.id))!.amount).toBe(18900);
    expect(await getOrderCoupon(o.id)).toBeNull();
    expect(registered.slice(-3).map((r) => r.amount)).toEqual([18900, 18900, 18900]);
    expect(verifyResumeCodeToken(o.id, o.code, ct.slice(0, -1) + (ct.endsWith("A") ? "B" : "A"))).toBe(false);
  });

  it("zamowienie z innym kuponem -> kod z linku ignorowany", async () => {
    const o = await orderWithCode();
    await setOrderCoupon(o.id, "INNYKOD", 500);
    await resumeGET(resumeReq(resumePaymentUrl(o.id, o.code)));
    expect((await getOrder(o.id))!.amount).toBe(18900);
    expect((await getOrderCoupon(o.id))!.code).toBe("INNYKOD");
  });
});
