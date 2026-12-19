import { beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { sendMail } from "@/lib/mailer";
import { prisma } from "@/lib/db";
import { getFlow, setFlowEnabled, setFlowConfig } from "@/lib/mailing/core";
import { giveConsent } from "@/lib/newsletter";
import { ensureRentalTable } from "@/lib/rentals";
import {
  ONB_DELIVERED, ONB_TIPS, LOW_TOKENS, RENTAL_BUY, rentalCredit, runLowTokens, runRentalToPurchase,
  createFixedPersonalCoupon,
} from "@/lib/mailing/flows/onboarding";
import { uniq } from "./helpers/db";

const DAY = 86_400_000;
const mailMock = vi.mocked(sendMail);

type MailArg = { to: string; subject: string; html: string; headers?: Record<string, string> };
const mailsTo = (to: string): MailArg[] =>
  mailMock.mock.calls.map((c) => c[0] as unknown as MailArg).filter((m) => m.to === to.toLowerCase());

beforeEach(() => { mailMock.mockClear(); });

async function seedDeliveredOrder(o: { email: string; deliveredDaysAgo: number; country?: string; fulfillment?: string; paid?: boolean }) {
  const id = uniq("ord");
  const delivered = new Date(Date.now() - o.deliveredDaysAgo * DAY);
  await prisma.order.create({
    data: {
      id, orderNumber: `KM-T-${id}`, status: "paid", customerName: "Jan Test", customerEmail: o.email,
      customerPhone: "123", amount: 69900, updatedAt: new Date(), customerCountry: o.country ?? "PL",
      fulfillmentStatus: o.fulfillment ?? "fulfilled",
      paidAt: o.paid === false ? null : new Date(delivered.getTime() - 3 * DAY),
      deliveredAt: delivered, shippedAt: delivered,
    },
  });
  return id;
}

async function seedRental(o: { email: string; endInDays: number; feeGrosze?: number; status?: string; orderId?: string | null }) {
  await ensureRentalTable();
  const id = randomUUID();
  await prisma.$executeRaw`
    INSERT INTO "Rental" ("id", "rentalNumber", "sessionId", "status", "planId", "days", "feeGrosze", "depositGrosze",
      "customerName", "customerEmail", "customerPhone", "addressStreet", "addressPostcode", "addressCity",
      "pickupPoint", "pickupPointAddress", "orderId", "startAt", "endAt", "createdAt")
    VALUES (${id}, ${`WYP-${id.slice(0, 8)}`}, ${`s-${id}`}, ${o.status ?? "active"}, 'month', 30, ${o.feeGrosze ?? 14900}, 0,
      'Ala Najem', ${o.email}, '123', 'ul. X 1', '00-001', 'Warszawa', 'WAW01', 'adres', ${o.orderId ?? null},
      ${new Date(Date.now() - 25 * DAY).toISOString()}, ${new Date(Date.now() + o.endInDays * DAY).toISOString()}, ${new Date(Date.now() - 26 * DAY).toISOString()})`;
  return id;
}

async function seedActiveUser(o: { email: string; balance: number; active?: boolean }) {
  const user = await prisma.user.create({ data: { email: o.email, name: "Ola Test" } });
  await prisma.$executeRaw`UPDATE "User" SET "tokenBalance" = ${o.balance} WHERE "id" = ${user.id}`;
  if (o.active !== false) {
    const deviceId = uniq("dev");
    await prisma.device.create({ data: { deviceId, userId: user.id } });
    await prisma.deviceSolve.create({ data: { deviceId, userId: user.id, question: "2+2", answer: "4" } });
  }
  return user.id;
}

describe("rejestracja i podglady", () => {
  it("rejestruje 4 flow z poprawnymi kategoriami", () => {
    expect(getFlow(ONB_DELIVERED)?.category).toBe("transactional");
    expect(getFlow(ONB_TIPS)?.category).toBe("transactional");
    expect(getFlow(LOW_TOKENS)?.category).toBe("transactional");
    expect(getFlow(RENTAL_BUY)?.category).toBe("marketing");
  });
  it("podglady renderuja sie w PL/EN/DE, inne jezyki = EN", async () => {
    for (const id of [ONB_DELIVERED, ONB_TIPS, LOW_TOKENS, RENTAL_BUY]) {
      const pl = await getFlow(id)!.preview("pl");
      const en = await getFlow(id)!.preview("en");
      const de = await getFlow(id)!.preview("de");
      const cs = await getFlow(id)!.preview("cs");
      expect(pl.subject).not.toBe(en.subject);
      expect(de.subject).not.toBe(en.subject);
      expect(cs.subject).toBe(en.subject);
      expect(pl.html).toContain("<html");
    }
    const d = await getFlow(ONB_DELIVERED)!.preview("pl");
    expect(d.html).toContain("C/CE");
    expect(d.html).toContain("kalkmate.pl/pomoc");
  });
});

describe("onboarding po dostawie", () => {
  it("wysyla pierwsze kroki tylko dla dostarczonych w ostatnich 14 dniach, raz na zamowienie", async () => {
    const fresh = `${uniq("a")}@example.test`;
    const old = `${uniq("b")}@example.test`;
    const notDelivered = `${uniq("c")}@example.test`;
    const unpaid = `${uniq("u")}@example.test`;
    const de = `${uniq("d")}@example.test`;
    const rentalBuyer = `${uniq("r")}@example.test`;
    await seedDeliveredOrder({ email: fresh, deliveredDaysAgo: 2 });
    await seedDeliveredOrder({ email: old, deliveredDaysAgo: 20 });
    await seedDeliveredOrder({ email: notDelivered, deliveredDaysAgo: 1, fulfillment: "shipped" });
    await seedDeliveredOrder({ email: unpaid, deliveredDaysAgo: 1, paid: false });
    await seedDeliveredOrder({ email: de, deliveredDaysAgo: 1, country: "DE" });
    const rentalOrder = await seedDeliveredOrder({ email: rentalBuyer, deliveredDaysAgo: 1 });
    await seedRental({ email: rentalBuyer, endInDays: 20, orderId: rentalOrder });

    const n = await getFlow(ONB_DELIVERED)!.run!();
    expect(n).toBe(2);
    expect(mailsTo(fresh)).toHaveLength(1);
    expect(mailsTo(fresh)[0].subject).toBe("Pierwsze kroki z KalkMate");
    expect(mailsTo(fresh)[0].html).toContain("utm_campaign=onboarding-delivered");
    expect(mailsTo(fresh)[0].headers?.["List-Unsubscribe"]).toBeUndefined();
    expect(mailsTo(de)[0].subject).toBe("Erste Schritte mit KalkMate");
    for (const e of [old, notDelivered, unpaid, rentalBuyer]) expect(mailsTo(e)).toHaveLength(0);

    mailMock.mockClear();
    expect(await getFlow(ONB_DELIVERED)!.run!()).toBe(0);
  });

  it("triki 7 dni po dostawie (okno 7..14 dni)", async () => {
    const week = `${uniq("w")}@example.test`;
    const fresh = `${uniq("f")}@example.test`;
    await seedDeliveredOrder({ email: week, deliveredDaysAgo: 8 });
    await seedDeliveredOrder({ email: fresh, deliveredDaysAgo: 3 });
    await getFlow(ONB_TIPS)!.run!();
    expect(mailsTo(week)).toHaveLength(1);
    expect(mailsTo(week)[0].html).not.toMatch(/rabat|kupon|zniżk/i);
    expect(mailsTo(fresh)).toHaveLength(0);
  });

  it("wylaczony flow nic nie wysyla", async () => {
    const e = `${uniq("x")}@example.test`;
    await seedDeliveredOrder({ email: e, deliveredDaysAgo: 9 });
    await setFlowEnabled(ONB_TIPS, false);
    await getFlow(ONB_TIPS)!.run!();
    expect(mailsTo(e)).toHaveLength(0);
    await setFlowEnabled(ONB_TIPS, true);
  });
});

describe("low-ai-tokens", () => {
  it("niskie saldo aktywnego konta -> mail; oferta tylko przy zgodzie; max raz na 30 dni", async () => {
    const noConsent = `${uniq("n")}@example.test`;
    const consent = `${uniq("y")}@example.test`;
    const rich = `${uniq("h")}@example.test`;
    const inactive = `${uniq("i")}@example.test`;
    await seedActiveUser({ email: noConsent, balance: 50_000 });
    await seedActiveUser({ email: consent, balance: 0 });
    await seedActiveUser({ email: rich, balance: 5_000_000 });
    await seedActiveUser({ email: inactive, balance: 10, active: false });
    await giveConsent(consent, "panel");

    await runLowTokens();
    expect(mailsTo(noConsent)).toHaveLength(1);
    const plain = mailsTo(noConsent)[0];
    expect(plain.subject).toContain("tokeny AI");
    expect(plain.html).toContain("50");
    expect(plain.html).not.toContain("Najkorzystniejsza");
    expect(plain.html).not.toContain("unsubscribe");

    const withOffer = mailsTo(consent)[0];
    expect(withOffer.html).toContain("Najkorzystniejsza");
    expect(withOffer.html).toContain("/api/newsletter/unsubscribe");

    expect(mailsTo(rich)).toHaveLength(0);
    expect(mailsTo(inactive)).toHaveLength(0);

    mailMock.mockClear();
    await runLowTokens();
    expect(mailsTo(noConsent)).toHaveLength(0);
    expect(mailsTo(consent)).toHaveLength(0);
  });

  it("prog z konfiguracji flow", async () => {
    const e = `${uniq("t")}@example.test`;
    await seedActiveUser({ email: e, balance: 400_000 });
    await runLowTokens();
    expect(mailsTo(e)).toHaveLength(0);
    await setFlowConfig(LOW_TOKENS, { threshold: 500_000 });
    await runLowTokens();
    expect(mailsTo(e)).toHaveLength(1);
    await setFlowConfig(LOW_TOKENS, {});
  });
});

describe("rental-to-purchase", () => {
  it("rentalCredit: czynsz, max 50% ceny", () => {
    expect(rentalCredit(14900, 69900)).toBe(14900);
    expect(rentalCredit(49900, 69900)).toBe(34950);
    expect(rentalCredit(0, 69900)).toBe(0);
  });

  it("createFixedPersonalCoupon tworzy kupon kwotowy przypiety do e-maila", async () => {
    const c = await createFixedPersonalCoupon({ email: "X@Example.test", grosze: 1234, expiresAt: "2027-01-01T00:00:00.000Z", prefix: "t-st", source: "test" });
    expect(c.code).toMatch(/^TST-[A-Z2-9]{6}$/);
    const rows = await prisma.$queryRaw<{ type: string; value: number; maxUses: number; email: string; source: string }[]>`
      SELECT "type", "value", "maxUses", "email", "source" FROM "Coupon" WHERE "code" = ${c.code}`;
    expect(rows[0]).toMatchObject({ type: "fixed", email: "x@example.test", source: "test" });
    expect(Number(rows[0].value)).toBe(1234);
    expect(Number(rows[0].maxUses)).toBe(1);
  });

  it("oferta X dni przed koncem najmu, tylko ze zgoda; kupon = czynsz, wazny do konca + 7 dni", async () => {
    await setFlowEnabled(RENTAL_BUY, true);
    const ok = `${uniq("k")}@example.test`;
    const noConsent = `${uniq("z")}@example.test`;
    const far = `${uniq("l")}@example.test`;
    const returned = `${uniq("q")}@example.test`;
    const bigFee = `${uniq("g")}@example.test`;
    const rid = await seedRental({ email: ok, endInDays: 3 });
    await seedRental({ email: noConsent, endInDays: 3 });
    await seedRental({ email: far, endInDays: 20 });
    await seedRental({ email: returned, endInDays: 2, status: "returned" });
    await seedRental({ email: bigFee, endInDays: 4, feeGrosze: 49900 });
    for (const e of [ok, far, returned, bigFee]) await giveConsent(e, "order");

    await runRentalToPurchase();
    const m = mailsTo(ok);
    expect(m).toHaveLength(1);
    expect(m[0].headers?.["List-Unsubscribe"]).toBeTruthy();
    const code = /ZOSTAN-[A-Z2-9]{6}/.exec(m[0].html)?.[0];
    expect(code).toBeTruthy();
    const rows = await prisma.$queryRaw<{ type: string; value: number; email: string; expiresAt: string; active: number; source: string }[]>`
      SELECT "type", "value", "email", "expiresAt", "active", "source" FROM "Coupon" WHERE "code" = ${code}`;
    expect(rows[0]).toMatchObject({ type: "fixed", email: ok, source: RENTAL_BUY });
    expect(Number(rows[0].value)).toBe(14900);
    const end = (await prisma.$queryRaw<{ endAt: string }[]>`SELECT "endAt" FROM "Rental" WHERE "id" = ${rid}`)[0].endAt;
    expect(Date.parse(rows[0].expiresAt) - Date.parse(end)).toBe(7 * DAY);

    const big = /ZOSTAN-[A-Z2-9]{6}/.exec(mailsTo(bigFee)[0].html)![0];
    const bigRow = await prisma.$queryRaw<{ value: number }[]>`SELECT "value" FROM "Coupon" WHERE "code" = ${big}`;
    expect(Number(bigRow[0].value)).toBe(34950);

    for (const e of [noConsent, far, returned]) expect(mailsTo(e)).toHaveLength(0);
    const noConsentCoupons = await prisma.$queryRaw<{ n: number | bigint }[]>`
      SELECT COUNT(*) AS n FROM "Coupon" WHERE "email" = ${noConsent}`;
    expect(Number(noConsentCoupons[0].n)).toBe(0);

    // Drugi przebieg: nic nowego, zadnych nowych kuponow.
    mailMock.mockClear();
    await runRentalToPurchase();
    expect(mailsTo(ok)).toHaveLength(0);
    const cnt = await prisma.$queryRaw<{ n: number | bigint }[]>`SELECT COUNT(*) AS n FROM "Coupon" WHERE "email" = ${ok}`;
    expect(Number(cnt[0].n)).toBe(1);
  });

  it("pomija osoby, ktore juz kupily kalkulator po rozpoczeciu najmu", async () => {
    await setFlowEnabled(RENTAL_BUY, true);
    const e = `${uniq("p")}@example.test`;
    await seedRental({ email: e, endInDays: 2 });
    await giveConsent(e, "order");
    await seedDeliveredOrder({ email: e, deliveredDaysAgo: 1 });
    await runRentalToPurchase();
    expect(mailsTo(e)).toHaveLength(0);
  });
});
