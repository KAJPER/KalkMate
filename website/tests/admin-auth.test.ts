import { createHmac } from "node:crypto";
import bcrypt from "bcryptjs";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendMail } from "@/lib/mailer";
import {
  ADMIN_COOKIE_NAME, buildAdminCookie, randomSessionId, verifyAdminCookie,
} from "@/lib/admin-session";
import {
  adminLoginLockedUntil, adminPasswordRequired, consumeTOTPCounter, createAdminSession, getAdminIdentity,
  matchTOTPCounter, matchTOTPCounterForSecret, recordAdminLoginFailure, requireAdminAuth, requireOwnerAuth,
  revokeAdminSession, revokeAllAdminSessions, validateTOTP, verifyAdminPassword, MAX_AGE,
} from "@/lib/admin-auth";
import { prisma } from "./helpers/db";

const SECRET = "test-admin-session-secret"; // == ADMIN_SESSION_TOKEN in setupEnv.ts
const mail = vi.mocked(sendMail);

afterEach(() => { vi.useRealTimers(); delete process.env.ADMIN_PASSWORD_HASH; });

const nowSec = () => Math.floor(Date.now() / 1000);
function hmac(msg: string, secret = SECRET) { return createHmac("sha256", secret).update(msg).digest("hex"); }
function reqWithCookie(value?: string, path = "/api/admin/orders") {
  return new NextRequest(`http://localhost${path}`, { headers: value ? { cookie: `${ADMIN_COOKIE_NAME}=${value}` } : {} });
}

describe("admin session cookie (admin-session.ts)", () => {
  it("builds v2.<id>.<exp>.<hmac-sha256> and verifies it", async () => {
    const id = randomSessionId();
    const exp = nowSec() + 1000;
    const cookie = await buildAdminCookie(id, exp, SECRET);
    expect(id).toMatch(/^[0-9a-f]{64}$/);
    expect(cookie).toBe(`v2.${id}.${exp}.${hmac(`${id}.${exp}`)}`); // independent HMAC
    expect(await verifyAdminCookie(cookie, SECRET)).toEqual({ sessionId: id, exp });
  });

  it("rejects: wrong secret, missing value/secret, bad version, bad shape", async () => {
    const id = randomSessionId();
    const exp = nowSec() + 1000;
    const cookie = await buildAdminCookie(id, exp, SECRET);
    expect(await verifyAdminCookie(cookie, "other-secret")).toBeNull();
    expect(await verifyAdminCookie(undefined, SECRET)).toBeNull();
    expect(await verifyAdminCookie(cookie, undefined)).toBeNull();
    expect(await verifyAdminCookie("", SECRET)).toBeNull();
    expect(await verifyAdminCookie(cookie.replace(/^v2/, "v1"), SECRET)).toBeNull();
    expect(await verifyAdminCookie(cookie + ".x", SECRET)).toBeNull();
    expect(await verifyAdminCookie(`v2.${id}.${exp}`, SECRET)).toBeNull();
    expect(await verifyAdminCookie(SECRET, SECRET)).toBeNull(); // the legacy "cookie == secret" format is dead
  });

  it("rejects tampering: swapped session id, extended expiry, flipped signature char", async () => {
    const id = randomSessionId();
    const exp = nowSec() + 1000;
    const cookie = await buildAdminCookie(id, exp, SECRET);
    const [v, , e, s] = cookie.split(".");
    expect(await verifyAdminCookie([v, randomSessionId(), e, s].join("."), SECRET)).toBeNull();
    expect(await verifyAdminCookie([v, id, String(exp + 999999), s].join("."), SECRET)).toBeNull();
    const flipped = s.slice(0, -1) + (s.endsWith("0") ? "1" : "0");
    expect(await verifyAdminCookie([v, id, e, flipped].join("."), SECRET)).toBeNull();
  });

  it("expired cookie (exp in the past) is rejected even with a valid signature", async () => {
    const id = randomSessionId();
    const cookie = await buildAdminCookie(id, nowSec() - 1, SECRET);
    expect(await verifyAdminCookie(cookie, SECRET)).toBeNull();
  });

  it("expiry is evaluated against the clock", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const exp = nowSec() + 100;
    const cookie = await buildAdminCookie(randomSessionId(), exp, SECRET);
    expect(await verifyAdminCookie(cookie, SECRET)).not.toBeNull();
    vi.setSystemTime(new Date((exp + 1) * 1000));
    expect(await verifyAdminCookie(cookie, SECRET)).toBeNull();
  });
});

describe("requireAdminAuth / getAdminIdentity (DB-backed sessions)", () => {
  it("valid session cookie -> authorised (null) and identity is the owner", async () => {
    const { cookie, sessionId } = await createAdminSession("UA", "1.2.3.4");
    expect(await requireAdminAuth(reqWithCookie(cookie))).toBeNull();
    expect(await getAdminIdentity(reqWithCookie(cookie))).toEqual({ sessionId, moderator: null });
    expect(await requireOwnerAuth(reqWithCookie(cookie))).toBeNull();
  });

  it("session lifetime is 180 days", async () => {
    expect(MAX_AGE).toBe(180 * 24 * 3600);
    const { cookie } = await createAdminSession(null, null);
    const parsed = await verifyAdminCookie(cookie, SECRET);
    expect(parsed!.exp - nowSec()).toBeGreaterThan(MAX_AGE - 5);
    expect(parsed!.exp - nowSec()).toBeLessThanOrEqual(MAX_AGE);
  });

  it("no cookie / garbage / forged cookie -> 401", async () => {
    for (const c of [undefined, "garbage", "v2.a.b.c", SECRET]) {
      const res = await requireAdminAuth(reqWithCookie(c));
      expect(res?.status, String(c)).toBe(401);
    }
    const forged = await buildAdminCookie(randomSessionId(), nowSec() + 1000, "attacker-secret");
    expect((await requireAdminAuth(reqWithCookie(forged)))?.status).toBe(401);
  });

  it("correctly signed cookie for a session id that is not in the DB -> 401", async () => {
    const cookie = await buildAdminCookie(randomSessionId(), nowSec() + 1000, SECRET);
    expect((await requireAdminAuth(reqWithCookie(cookie)))?.status).toBe(401);
  });

  it("revoked session -> 401 while other sessions keep working", async () => {
    const a = await createAdminSession(null, null);
    const b = await createAdminSession(null, null);
    await revokeAdminSession(a.sessionId);
    expect((await requireAdminAuth(reqWithCookie(a.cookie)))?.status).toBe(401);
    expect(await requireAdminAuth(reqWithCookie(b.cookie))).toBeNull();
  });

  it("revokeAllAdminSessions can spare the current session", async () => {
    const a = await createAdminSession(null, null);
    const b = await createAdminSession(null, null);
    await revokeAllAdminSessions(b.sessionId);
    expect((await requireAdminAuth(reqWithCookie(a.cookie)))?.status).toBe(401);
    expect(await requireAdminAuth(reqWithCookie(b.cookie))).toBeNull();
    await revokeAllAdminSessions();
    expect((await requireAdminAuth(reqWithCookie(b.cookie)))?.status).toBe(401);
  });

  it("session expired in the DB (cookie signature still fine) -> 401", async () => {
    const { cookie, sessionId } = await createAdminSession(null, null);
    await prisma.$executeRaw`UPDATE "AdminSession" SET "expiresAt" = ${new Date(Date.now() - 1000).toISOString()} WHERE id = ${sessionId}`;
    expect((await requireAdminAuth(reqWithCookie(cookie)))?.status).toBe(401);
  });

  it("a session pointing at a deleted moderator -> 401", async () => {
    const { cookie } = await createAdminSession(null, null, "mod-that-does-not-exist");
    expect((await requireAdminAuth(reqWithCookie(cookie)))?.status).toBe(401);
  });

  it("createAdminSession refuses to work without ADMIN_SESSION_TOKEN", async () => {
    const saved = process.env.ADMIN_SESSION_TOKEN;
    delete process.env.ADMIN_SESSION_TOKEN;
    try {
      await expect(createAdminSession(null, null)).rejects.toThrow(/ADMIN_SESSION_TOKEN/);
    } finally { process.env.ADMIN_SESSION_TOKEN = saved; }
  });
});

// --- TOTP: independent RFC 4226/6238 implementation for expected values ---
function base32Decode(s: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of s.replace(/=+$/, "")) bits += alphabet.indexOf(ch).toString(2).padStart(5, "0");
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}
function totp(secretB32: string, timeMs: number): string {
  const counter = Math.floor(timeMs / 30000);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const h = createHmac("sha1", base32Decode(secretB32)).update(buf).digest();
  const off = h[h.length - 1] & 0xf;
  const code = ((h[off] & 0x7f) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3];
  return String(code % 1_000_000).padStart(6, "0");
}

describe("TOTP", () => {
  // RFC 6238 Appendix B secret "12345678901234567890" (SHA-1)
  const RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

  it("matches RFC 6238 vectors (T=59s -> 287082, T=1111111109s -> 081804) and returns the step counter", () => {
    expect(matchTOTPCounterForSecret(RFC_SECRET, "287082", 59_000)).toBe(1);
    expect(matchTOTPCounterForSecret(RFC_SECRET, "081804", 1111111109_000)).toBe(37037036);
  });

  it("accepts +-1 step (30 s) of clock skew, returns the counter of the CODE, rejects +-2 steps", () => {
    // code for step 1 (valid at t=59s) presented at step 2 and step 0 boundaries
    expect(matchTOTPCounterForSecret(RFC_SECRET, "287082", 59_000 + 30_000)).toBe(1);
    expect(matchTOTPCounterForSecret(RFC_SECRET, "287082", 59_000 - 30_000)).toBe(1);
    expect(matchTOTPCounterForSecret(RFC_SECRET, "287082", 59_000 + 60_000)).toBeNull();
    expect(matchTOTPCounterForSecret(RFC_SECRET, "287082", 59_000 - 60_000 - 1)).toBeNull();
  });

  it("rejects wrong codes, wrong length, non-digits; tolerates whitespace", () => {
    expect(matchTOTPCounterForSecret(RFC_SECRET, "000000", 59_000)).toBeNull();
    expect(matchTOTPCounterForSecret(RFC_SECRET, "28708", 59_000)).toBeNull();
    expect(matchTOTPCounterForSecret(RFC_SECRET, "2870821", 59_000)).toBeNull();
    expect(matchTOTPCounterForSecret(RFC_SECRET, "28708a", 59_000)).toBeNull();
    expect(matchTOTPCounterForSecret(RFC_SECRET, "", 59_000)).toBeNull();
    expect(matchTOTPCounterForSecret(RFC_SECRET, null as unknown as string, 59_000)).toBeNull();
    expect(matchTOTPCounterForSecret(RFC_SECRET, " 287 082 ", 59_000)).toBe(1);
  });

  it("a code for another secret does not validate", () => {
    const other = totp("JBSWY3DPEHPK3PXP", 59_000);
    expect(matchTOTPCounterForSecret(RFC_SECRET, other, 59_000)).toBeNull();
  });

  it("validateTOTP uses ADMIN_2FA_SECRET and the current clock", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-02-02T10:00:10Z"));
    const code = totp(process.env.ADMIN_2FA_SECRET!, Date.now());
    expect(validateTOTP(code)).toBe(true);
    expect(matchTOTPCounter(code)).toBe(Math.floor(Date.now() / 30000));
    expect(validateTOTP("123456")).toBe(code === "123456");
    vi.setSystemTime(new Date("2026-02-02T10:05:00Z")); // 5 minutes later: code is stale
    expect(validateTOTP(code)).toBe(false);
  });

  it("missing ADMIN_2FA_SECRET -> every code rejected", () => {
    const saved = process.env.ADMIN_2FA_SECRET;
    delete process.env.ADMIN_2FA_SECRET;
    try { expect(matchTOTPCounter("287082", 59_000)).toBeNull(); } finally { process.env.ADMIN_2FA_SECRET = saved; }
  });

  it("consumeTOTPCounter: each step usable once; older or equal steps are replays", async () => {
    const base = 9_000_000;
    expect(await consumeTOTPCounter(base)).toBe(true);
    expect(await consumeTOTPCounter(base)).toBe(false);      // replay of the same code
    expect(await consumeTOTPCounter(base - 1)).toBe(false);  // older code
    expect(await consumeTOTPCounter(base + 1)).toBe(true);
    // concurrent attempts to use the same fresh step: only one wins
    const r = await Promise.all([consumeTOTPCounter(base + 5), consumeTOTPCounter(base + 5), consumeTOTPCounter(base + 5)]);
    expect(r.filter(Boolean)).toHaveLength(1);
  });
});

describe("login lockout", () => {
  it("10 failures in the window lock logins globally (any IP), mail the owner, and unlock after 15 min", async () => {
    mail.mockClear();
    expect(await adminLoginLockedUntil()).toBe(0);
    for (let i = 0; i < 9; i++) {
      expect(await recordAdminLoginFailure(`10.0.0.${i}`)).toEqual({ locked: false });
    }
    expect(await adminLoginLockedUntil()).toBe(0);
    expect(await recordAdminLoginFailure("10.0.0.99")).toEqual({ locked: true });
    const until = await adminLoginLockedUntil();
    expect(until).toBeGreaterThan(Date.now() + 14 * 60_000);
    expect(until).toBeLessThanOrEqual(Date.now() + 15 * 60_000);
    await vi.waitFor(() => expect(mail).toHaveBeenCalledTimes(1));
    expect(mail.mock.calls[0][0].to).toBe("alerts@example.test");

    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(until + 1000));
    expect(await adminLoginLockedUntil()).toBe(0);
    // counter was reset by the lockout: a single new failure does not re-lock
    expect(await recordAdminLoginFailure("10.0.0.1")).toEqual({ locked: false });
  });
});

describe("admin password (optional second factor)", () => {
  it("no ADMIN_PASSWORD_HASH -> password not required, anything passes", async () => {
    expect(adminPasswordRequired()).toBe(false);
    expect(await verifyAdminPassword("")).toBe(true);
  });

  it("bcrypt hash set: only the right password passes; empty and over-long variants fail", async () => {
    process.env.ADMIN_PASSWORD_HASH = bcrypt.hashSync("correct horse", 4);
    expect(adminPasswordRequired()).toBe(true);
    expect(await verifyAdminPassword("correct horse")).toBe(true);
    expect(await verifyAdminPassword("wrong")).toBe(false);
    expect(await verifyAdminPassword("")).toBe(false);
    expect(await verifyAdminPassword("correct horse ")).toBe(false);
  });

  it("base64-wrapped bcrypt hash (the .env-safe form) works", async () => {
    process.env.ADMIN_PASSWORD_HASH = Buffer.from(bcrypt.hashSync("s3cret", 4)).toString("base64");
    expect(adminPasswordRequired()).toBe(true);
    expect(await verifyAdminPassword("s3cret")).toBe(true);
    expect(await verifyAdminPassword("nope")).toBe(false);
  });

  it("malformed hash fails OPEN by design (typo must not lock the owner out) — documented behaviour", async () => {
    process.env.ADMIN_PASSWORD_HASH = "not-a-hash";
    expect(adminPasswordRequired()).toBe(false);
    expect(await verifyAdminPassword("anything")).toBe(true);
  });
});
