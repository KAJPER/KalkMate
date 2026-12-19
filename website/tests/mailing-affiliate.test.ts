// Maile cyklu zycia partnerow (lib/mailing/flows/affiliate.ts).
import { randomUUID } from "crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma, uniq } from "./helpers/db";
import { sendMail } from "@/lib/mailer";
import { ensureAffiliateTables } from "@/lib/affiliates";
import {
  isoWeek,
  runFirstCommission,
  runMonthlySummary,
  runDormantTips,
  runPayoutReminder,
  runTierUp,
  runWeeklyDigest,
  warsawDate,
} from "@/lib/mailing/flows/affiliate";
import { setAffiliateMailPrefs } from "@/lib/mailing/affiliateMailPrefs";
import { getFlow } from "@/lib/mailing/core";

const DAY = 86_400_000;
const mailed = vi.mocked(sendMail);

vi.useFakeTimers({ toFake: ["Date"] });
afterAll(() => vi.useRealTimers());

function at(iso: string) {
  vi.setSystemTime(new Date(iso));
}

async function seedPartner(createdAt = Date.now() - 100 * DAY) {
  await ensureAffiliateTables();
  const email = `${uniq("p")}@example.test`.toLowerCase();
  const user = await prisma.user.create({ data: { email } });
  const code = uniq("K").replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(-16);
  await prisma.$executeRaw`
    INSERT INTO "AffiliateCode" ("code", "userId", "active", "createdAt") VALUES (${code}, ${user.id}, 1, ${createdAt})`;
  return { userId: user.id, email, code };
}

async function seedCommission(p: { userId: string; code: string }, o: { createdAt: number; amountCents?: number; units?: number; availableAt?: number }) {
  await prisma.$executeRaw`
    INSERT INTO "AffiliateCommission"
      ("id", "orderId", "orderNumber", "code", "userId", "units", "baseCents", "pct", "amountCents", "status", "availableAt", "createdAt")
    VALUES (${randomUUID()}, ${randomUUID()}, ${"KM-1"}, ${p.code}, ${p.userId}, ${o.units ?? 1}, ${10000}, ${5},
            ${o.amountCents ?? 1500}, 'earned', ${o.availableAt ?? o.createdAt + 30 * DAY}, ${o.createdAt})`;
}

function mailsTo(email: string) {
  return mailed.mock.calls.filter((c) => (c[0] as { to: string }).to === email);
}

beforeEach(() => {
  mailed.mockClear();
});

describe("pomocnicy dat", () => {
  it("ISO tydzien i dzien tygodnia w Warszawie", () => {
    expect(isoWeek(Date.UTC(2026, 11, 14))).toBe("2026-W51");
    expect(isoWeek(Date.UTC(2027, 0, 1))).toBe("2026-W53");
    expect(warsawDate(new Date("2026-12-20T23:30:00Z")).dow).toBe(1); // nd 23:30 UTC = pn w PL
  });

  it("flow zarejestrowane z poprawna kategoria", () => {
    expect(getFlow("affiliate-first-commission")?.category).toBe("transactional");
    expect(getFlow("affiliate-dormant-tips")?.category).toBe("marketing");
  });
});

describe("affiliate-first-commission", () => {
  it("wysyla raz na partnera", async () => {
    at("2026-12-10T10:00:00Z");
    const p = await seedPartner();
    await seedCommission(p, { createdAt: Date.now() - 2 * DAY, amountCents: 1789 });
    await runFirstCommission();
    expect(mailsTo(p.email)).toHaveLength(1);
    expect((mailsTo(p.email)[0][0] as { subject: string }).subject).toContain("17,89");
    await seedCommission(p, { createdAt: Date.now() - DAY });
    await runFirstCommission();
    expect(mailsTo(p.email)).toHaveLength(1);
  });

  it("nie wysyla, gdy pierwsza prowizja jest stara", async () => {
    at("2026-12-10T10:00:00Z");
    const p = await seedPartner();
    await seedCommission(p, { createdAt: Date.now() - 60 * DAY });
    await seedCommission(p, { createdAt: Date.now() - DAY });
    await runFirstCommission();
    expect(mailsTo(p.email)).toHaveLength(0);
  });
});

describe("affiliate-weekly-digest", () => {
  it("tylko w poniedzialek i tylko przy aktywnosci", async () => {
    at("2026-12-21T09:00:00Z"); // poniedzialek
    const active = await seedPartner();
    const idle = await seedPartner();
    await seedCommission(active, { createdAt: Date.UTC(2026, 11, 16, 12) }); // sroda poprzedniego tygodnia
    await seedCommission(idle, { createdAt: Date.UTC(2026, 11, 2, 12) }); // dawno

    await runWeeklyDigest();
    expect(mailsTo(active.email)).toHaveLength(1);
    expect(mailsTo(idle.email)).toHaveLength(0);

    await runWeeklyDigest(); // kolejny przebieg tego samego dnia
    expect(mailsTo(active.email)).toHaveLength(1);

    at("2026-12-22T09:00:00Z"); // wtorek
    mailed.mockClear();
    expect(await runWeeklyDigest()).toBe(0);
  });

  it("respektuje wylaczenie podsumowan", async () => {
    at("2026-12-28T09:00:00Z");
    const p = await seedPartner();
    await seedCommission(p, { createdAt: Date.UTC(2026, 11, 23, 12) });
    await setAffiliateMailPrefs(p.userId, { summaries: false });
    await runWeeklyDigest();
    expect(mailsTo(p.email)).toHaveLength(0);
  });
});

describe("affiliate-tier-up", () => {
  it("awans przy swiezych zamowieniach, raz na poziom", async () => {
    at("2026-12-10T10:00:00Z");
    const p = await seedPartner();
    await seedCommission(p, { createdAt: Date.now() - 40 * DAY, units: 2 });
    await seedCommission(p, { createdAt: Date.now() - DAY, units: 1 }); // 3 szt. = Braz
    await runTierUp();
    expect(mailsTo(p.email)).toHaveLength(1);
    await runTierUp();
    expect(mailsTo(p.email)).toHaveLength(1);
  });
});

describe("affiliate-payout-reminder", () => {
  it("raz w miesiacu i nie czesciej niz co 30 dni", async () => {
    at("2027-03-05T10:00:00Z");
    const p = await seedPartner(Date.now() - 200 * DAY);
    await seedCommission(p, { createdAt: Date.now() - 100 * DAY, amountCents: 15000, availableAt: Date.now() - 70 * DAY });
    const poor = await seedPartner(Date.now() - 200 * DAY);
    await seedCommission(poor, { createdAt: Date.now() - 100 * DAY, amountCents: 5000, availableAt: Date.now() - 70 * DAY });

    await runPayoutReminder();
    expect(mailsTo(p.email)).toHaveLength(1);
    expect(mailsTo(poor.email)).toHaveLength(0);

    await runPayoutReminder();
    expect(mailsTo(p.email)).toHaveLength(1);

    at("2027-04-02T10:00:00Z"); // nowy miesiac, ale < 30 dni
    await runPayoutReminder();
    expect(mailsTo(p.email)).toHaveLength(1);

    at("2027-04-10T10:00:00Z"); // > 30 dni
    await runPayoutReminder();
    expect(mailsTo(p.email)).toHaveLength(2);
  });

  it("pomija partnera z otwartym zleceniem wyplaty", async () => {
    at("2027-05-05T10:00:00Z");
    const p = await seedPartner(Date.now() - 200 * DAY);
    await seedCommission(p, { createdAt: Date.now() - 100 * DAY, amountCents: 30000, availableAt: Date.now() - 70 * DAY });
    await prisma.$executeRaw`
      INSERT INTO "AffiliatePayout" ("id", "userId", "kind", "amountCents", "status", "createdAt")
      VALUES (${randomUUID()}, ${p.userId}, 'cash', 10000, 'requested', ${Date.now()})`;
    await runPayoutReminder();
    expect(mailsTo(p.email)).toHaveLength(0);
  });
});

describe("affiliate-monthly-summary i dormant", () => {
  it("podsumowanie 1.-3. dnia za poprzedni miesiac", async () => {
    at("2027-06-04T10:00:00Z");
    const p = await seedPartner();
    await seedCommission(p, { createdAt: Date.UTC(2027, 4, 15) });
    expect(await runMonthlySummary()).toBe(0); // 4. dzien
    at("2027-06-02T10:00:00Z");
    await runMonthlySummary();
    await runMonthlySummary();
    expect(mailsTo(p.email)).toHaveLength(1);
  });

  it("dormant wymaga zgody marketingowej", async () => {
    at("2027-07-01T10:00:00Z");
    const p = await seedPartner(Date.now() - 120 * DAY);
    await runDormantTips();
    expect(mailsTo(p.email)).toHaveLength(0);
  });
});
