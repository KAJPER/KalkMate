import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { sendMail } from "@/lib/mailer";
import { CONSENT_TEXT, consentStatus } from "@/lib/newsletter";
import { SIGNUP_CONSENT_LABEL } from "@/lib/newsletterSignupConsent";
import {
  buildWelcome1, buildWelcome2, buildWelcome3, checkSignupLink, confirmNewsletterSignup,
  requestNewsletterSignup, runWelcome2, runWelcome3, sendWelcome1, signupConfirmToken,
} from "@/lib/mailing/flows/welcome";
import { getFlow } from "@/lib/mailing/core";
import { ensureCouponEmailColumns } from "@/lib/mailing/coupon";
import { POST as signupPOST } from "@/app/api/newsletter-signup/route";
import { prisma, seedOrder, uniq } from "./helpers/db";

const mailMock = vi.mocked(sendMail);
const newEmail = () => `${uniq("w").toLowerCase()}@example.test`;

async function pendingTs(email: string): Promise<string> {
  const rows = await prisma.$queryRaw<{ ts: string }[]>`SELECT "ts" FROM "NewsletterSignupPending" WHERE "email" = ${email}`;
  return rows[0]?.ts ?? "";
}
async function couponsFor(email: string) {
  await ensureCouponEmailColumns();
  return prisma.$queryRaw<{ code: string; value: number; maxUses: number; source: string }[]>`
    SELECT "code", "value", "maxUses", "source" FROM "Coupon" WHERE "email" = ${email}`;
}
async function sends(flowId: string, email: string) {
  return prisma.$queryRaw<{ status: string }[]>`
    SELECT "status" FROM "MailingSend" WHERE "flowId" = ${flowId} AND "email" = ${email}`;
}
const lastMailTo = (email: string) => [...mailMock.mock.calls].reverse().find((c) => c[0].to === email)?.[0];

async function signupAndConfirm(email: string, source: "exit-intent" | "lead-magnet" | "footer" = "exit-intent") {
  expect(await requestNewsletterSignup({ email, source, locale: "pl", ip: "203.0.113.5" })).toBe("sent");
  const ts = await pendingTs(email);
  return confirmNewsletterSignup({ email, ts, token: signupConfirmToken(email, ts) });
}

beforeEach(() => { mailMock.mockClear(); });

describe("double opt-in", () => {
  it("signup -> pending + confirmation mail, NO consent and NO coupon yet", async () => {
    const email = newEmail();
    expect(await requestNewsletterSignup({ email, source: "exit-intent", locale: "pl", ip: "203.0.113.5" })).toBe("sent");
    expect(await pendingTs(email)).not.toBe("");
    expect((await consentStatus(email)).consent).toBe(false);
    expect(await couponsFor(email)).toHaveLength(0);
    const m = lastMailTo(email);
    expect(m?.html).toContain("/newsletter/potwierdz?");
    // mail potwierdzajacy bez tresci promocyjnej (zero kodow)
    expect(m?.html).not.toMatch(/WITAJ-/);
    // cooldown — drugi zapis w ciagu 10 min nie wysyla kolejnego maila
    mailMock.mockClear();
    expect(await requestNewsletterSignup({ email, source: "exit-intent", locale: "pl" })).toBe("cooldown");
    expect(mailMock).not.toHaveBeenCalled();
  });

  it("confirm -> consent (source signup) + welcome-1 with -5% code and PDF; second confirm = already", async () => {
    const email = newEmail();
    const r = await signupAndConfirm(email, "exit-intent");
    expect(r.status).toBe("confirmed");
    expect((await consentStatus(email)).consent).toBe(true);
    const src = await prisma.$queryRaw<{ source: string; ip: string | null }[]>`
      SELECT "source", "ip" FROM "MarketingConsent" WHERE "email" = ${email}`;
    expect(src[0]).toMatchObject({ source: "signup", ip: "203.0.113.5" });

    const coupons = await couponsFor(email);
    expect(coupons).toHaveLength(1);
    expect(coupons[0]).toMatchObject({ value: 5, maxUses: 1, source: "welcome-series" });
    expect(coupons[0].code).toMatch(/^WITAJ-/);

    expect(await sends("welcome-1", email)).toEqual([{ status: "sent" }]);
    const m = lastMailTo(email);
    expect(m?.html).toContain(coupons[0].code);
    expect(m?.html).toContain("30-zadan-maturalnych.pdf");
    expect(m?.headers?.["List-Unsubscribe"]).toBeTruthy();

    const ts = String(Date.now());
    const again = await confirmNewsletterSignup({ email, ts, token: signupConfirmToken(email, ts) });
    expect(again.status).toBe("already");
    expect(await couponsFor(email)).toHaveLength(1);
    expect(await sendWelcome1(email)).toBe("duplicate");
  });

  it("footer source: welcome-1 without coupon", async () => {
    const email = newEmail();
    expect((await signupAndConfirm(email, "footer")).status).toBe("confirmed");
    expect(await couponsFor(email)).toHaveLength(0);
    expect(await sends("welcome-1", email)).toEqual([{ status: "sent" }]);
  });

  it("rejects forged and expired links", async () => {
    const email = newEmail();
    await requestNewsletterSignup({ email, source: "lead-magnet", locale: "en" });
    const ts = await pendingTs(email);
    expect((await confirmNewsletterSignup({ email, ts, token: "x".repeat(32) })).status).toBe("invalid");
    expect((await confirmNewsletterSignup({ email: "other@example.test", ts, token: signupConfirmToken(email, ts) })).status).toBe("invalid");
    const old = String(Date.now() - 8 * 86400_000);
    expect(checkSignupLink(email, old, signupConfirmToken(email, old))).toBe("expired");
    expect((await consentStatus(email)).consent).toBe(false);
  });
});

describe("buyers", () => {
  it("no series (and no coupon) for someone with a paid order", async () => {
    const email = newEmail();
    await seedOrder({ amount: 69900, status: "paid", email: email.toUpperCase() });
    const r = await signupAndConfirm(email, "exit-intent");
    expect(r.status).toBe("confirmed");
    expect((await consentStatus(email)).consent).toBe(true);
    expect(await sends("welcome-1", email)).toHaveLength(0);
    expect(await couponsFor(email)).toHaveLength(0);
    expect(await sendWelcome1(email)).toBe("buyer");

    await prisma.$executeRaw`UPDATE "WelcomeSeries" SET "confirmedAt" = ${new Date(Date.now() - 4 * 86400_000).toISOString()} WHERE "email" = ${email}`;
    await runWelcome2();
    expect(await sends("welcome-2", email)).toHaveLength(0);
  });
});

describe("series timing", () => {
  it("welcome-2 after 3 days, welcome-3 after 7 days with code reminder", async () => {
    const email = newEmail();
    await signupAndConfirm(email, "lead-magnet");
    await runWelcome2();
    expect(await sends("welcome-2", email)).toHaveLength(0); // jeszcze za wczesnie

    await prisma.$executeRaw`UPDATE "WelcomeSeries" SET "confirmedAt" = ${new Date(Date.now() - 4 * 86400_000).toISOString()} WHERE "email" = ${email}`;
    expect(await runWelcome2()).toBeGreaterThanOrEqual(1);
    expect(await sends("welcome-2", email)).toEqual([{ status: "sent" }]);
    await runWelcome2();
    expect(await sends("welcome-2", email)).toHaveLength(1); // dedup

    await prisma.$executeRaw`UPDATE "WelcomeSeries" SET "confirmedAt" = ${new Date(Date.now() - 8 * 86400_000).toISOString()} WHERE "email" = ${email}`;
    mailMock.mockClear();
    await runWelcome3();
    expect(await sends("welcome-3", email)).toEqual([{ status: "sent" }]);
    const [c] = await couponsFor(email);
    expect(lastMailTo(email)?.html).toContain(c.code);
  });

  it("no marketing mail after unsubscribe", async () => {
    const email = newEmail();
    await signupAndConfirm(email, "exit-intent");
    const { addUnsubscribe } = await import("@/lib/newsletter");
    await addUnsubscribe(email);
    await prisma.$executeRaw`UPDATE "WelcomeSeries" SET "confirmedAt" = ${new Date(Date.now() - 4 * 86400_000).toISOString()} WHERE "email" = ${email}`;
    await runWelcome2();
    expect(await sends("welcome-2", email)).toHaveLength(0);
  });
});

describe("route /api/newsletter-signup", () => {
  const req = (body: unknown, ip = "198.51.100.1") =>
    new NextRequest("http://localhost/api/newsletter-signup", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": ip },
      body: JSON.stringify(body),
    });

  it("requires consent, valid source; honeypot silently ignored", async () => {
    const email = newEmail();
    expect((await signupPOST(req({ email, source: "exit-intent", locale: "pl" }, "198.51.100.2"))).status).toBe(400);
    expect((await signupPOST(req({ email, source: "spam", locale: "pl", consent: true }, "198.51.100.2"))).status).toBe(400);
    const hp = await signupPOST(req({ email, source: "exit-intent", locale: "pl", consent: true, website: "http://x" }, "198.51.100.2"));
    expect(hp.status).toBe(200);
    expect(await pendingTs(email)).toBe("");
    const ok = await signupPOST(req({ email, source: "exit-intent", locale: "de", consent: true }, "198.51.100.2"));
    expect(ok.status).toBe(200);
    expect(await pendingTs(email)).not.toBe("");
  });

  it("rate limits per IP", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) {
      statuses.push((await signupPOST(req({ email: newEmail(), source: "footer", locale: "pl", consent: true }, "198.51.100.9"))).status);
    }
    expect(statuses.slice(0, 5).every((s) => s === 200)).toBe(true);
    expect(statuses[6]).toBe(429);
  });
});

describe("content", () => {
  it("consent checkbox (PL) matches CONSENT_TEXT stored as proof", () => {
    expect(CONSENT_TEXT.replace(/^v\d+:\s*/, "")).toBe(SIGNUP_CONSENT_LABEL.pl);
  });

  it("flows registered as marketing; previews in PL/EN/DE + fallback", async () => {
    for (const id of ["welcome-1", "welcome-2", "welcome-3"]) {
      const f = getFlow(id)!;
      expect(f.category).toBe("marketing");
      expect(f.defaultEnabled).toBe(true);
      for (const l of ["pl", "en", "de", "fr"] as const) {
        const p = await f.preview(l);
        expect(p.subject.length).toBeGreaterThan(3);
        expect(p.html).toContain("unsubscribe");
      }
    }
    expect(buildWelcome1({ email: "a@b.de", locale: "de", source: "footer" }).subject).toContain("Willkommen");
    expect(buildWelcome2({ email: "a@b.pl", locale: "pl" }).html).toContain("krok po kroku");
    expect(buildWelcome3({ email: "a@b.pl", locale: "pl", reminder: null }).html).not.toContain("wygasa");
  });
});
