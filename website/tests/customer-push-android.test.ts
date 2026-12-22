// Powiadomienia push na Androida (lib/fcm.ts + lib/customerPush.ts). OAuth i FCM
// zamockowane na poziomie fetch, APNs na poziomie lib/apns.ts — nic nie wychodzi w siec.
import { createVerify, generateKeyPairSync } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma, seedOrder, uniq } from "./helpers/db";

const apns = vi.hoisted(() => ({ on: true, sent: [] as { token: string; payload: Record<string, unknown> }[] }));
vi.mock("@/lib/apns", async (orig) => ({
  ...(await orig<typeof import("@/lib/apns")>()),
  apnsConfigured: () => apns.on,
  sendApns: vi.fn(async (token: string, payload: Record<string, unknown>) => {
    apns.sent.push({ token, payload });
    return { ok: true, status: 200, shouldDeleteToken: false };
  }),
}));

import { __resetFcmForTests, FCM_OAUTH_URL, fcmConfigured, fcmSendUrl, sendFcm } from "@/lib/fcm";
import { ensureSessionVersionColumn } from "@/lib/auth";
import { pushInBackground } from "@/lib/adminPush";
import { issueMobileSession } from "@/lib/mobileSession";
import { notifyCustomerOrderPaid, notifyFirmwareAvailable, notifyTokensCredited, notifyUser } from "@/lib/customerPush";
import * as deviceRoute from "@/app/api/mobile/push/device/route";
import * as prefsRoute from "@/app/api/mobile/push/prefs/route";
import * as testRoute from "@/app/api/mobile/push/test/route";
import { POST as logoutPOST } from "@/app/api/mobile/auth/logout/route";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const SA = JSON.stringify({
  type: "service_account", project_id: "kalkmate-test", client_email: "push@kalkmate-test.iam.gserviceaccount.com",
  private_key: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
}, null, 2);

const FCM = (c: string) => `cAbC-${c}:APA91b_${c.repeat(120)}XyZ`;
const IOS = (c: string) => c.repeat(64);

interface Reply { status: number; body?: unknown; headers?: Record<string, string>; error?: Error }
interface SentFcm {
  auth: string;
  message: { token: string; data: Record<string, string>; notification?: unknown; android: { priority: string; ttl: string; collapse_key?: string } };
}
const net = { oauth: [] as URLSearchParams[], fcm: [] as SentFcm[], oauthReplies: [] as Reply[], fcmReplies: [] as Reply[], expiresIn: 3600 };

const toResponse = (r: Reply) => {
  if (r.error) throw r.error;
  return new Response(JSON.stringify(r.body ?? {}), { status: r.status, headers: r.headers });
};
const fcmError = (status: number, errorCode: string, extra: object = {}): Reply =>
  ({ status, body: { error: { code: status, status: "X", details: [{ "@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError", errorCode }], ...extra } } });

vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
  if (url === FCM_OAUTH_URL) {
    net.oauth.push(new URLSearchParams(String(init.body)));
    await new Promise((r) => setTimeout(r, 5));
    return toResponse(net.oauthReplies.shift() ?? { status: 200, body: { access_token: `at-${net.oauth.length}`, expires_in: net.expiresIn } });
  }
  if (url === fcmSendUrl("kalkmate-test")) {
    net.fcm.push({ auth: (init.headers as Record<string, string>).authorization, ...JSON.parse(String(init.body)) });
    return toResponse(net.fcmReplies.shift() ?? { status: 200, body: { name: "projects/x/messages/1" } });
  }
  throw new Error(`niespodziewany adres ${url}`);
}));

function useFcm(on: boolean) {
  delete process.env.FCM_SERVICE_ACCOUNT_PATH;
  if (on) process.env.FCM_SERVICE_ACCOUNT = SA; else delete process.env.FCM_SERVICE_ACCOUNT;
  __resetFcmForTests();
}

function req(p: string, token: string | undefined, opts: { method?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json", "x-real-ip": "10.1.2.4" };
  if (token) headers.authorization = `Bearer ${token}`;
  return new NextRequest(`http://x${p}`, {
    method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"), headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
}

async function account() {
  const id = uniq("usr");
  const email = `${id}@example.test`;
  await prisma.user.create({ data: { id, email, emailVerified: new Date() } });
  const t = await issueMobileSession(id, { method: "password" });
  return { id, email, access: t.accessToken, refresh: t.refreshToken };
}

async function register(access: string, body: Record<string, unknown>) {
  const res = await deviceRoute.POST(req("/api/mobile/push/device", access, { body: { lang: "pl", ...body } }));
  expect(res.status).toBe(200);
  return res.json();
}
const android = (access: string, token: string, extra = {}) => register(access, { token, platform: "android", ...extra });
const tokens = async () => (await prisma.$queryRawUnsafe<{ token: string }[]>(`SELECT "token" FROM "CustomerPushDevice" ORDER BY "token"`)).map((r) => r.token);
const MSG = { type: "x", title: "T", body: "B" };
const FCM_MSG = { data: { type: "x" }, priority: "HIGH" as const, ttlSec: 60 };

beforeAll(async () => { await ensureSessionVersionColumn(); });

beforeEach(async () => {
  apns.on = true;
  apns.sent.length = 0;
  Object.assign(net, { oauth: [], fcm: [], oauthReplies: [], fcmReplies: [], expiresIn: 3600 });
  useFcm(true);
  await prisma.$executeRawUnsafe(`DELETE FROM "CustomerPushDevice"`).catch(() => {});
});
afterEach(() => { vi.useRealTimers(); });

describe("konfiguracja FCM", () => {
  it("JSON, base64, JSON z rozwinietymi nowymi liniami, plik; blad = wylaczone bez wycieku klucza do logu", () => {
    expect(fcmConfigured()).toBe(true);
    for (const v of [Buffer.from(SA).toString("base64"), JSON.stringify(JSON.parse(SA)).replace(/\\n/g, "\n")]) {
      process.env.FCM_SERVICE_ACCOUNT = v;
      __resetFcmForTests();
      expect(fcmConfigured()).toBe(true);
    }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fcm-"));
    fs.writeFileSync(path.join(dir, "sa.json"), SA);
    delete process.env.FCM_SERVICE_ACCOUNT;
    process.env.FCM_SERVICE_ACCOUNT_PATH = path.join(dir, "sa.json");
    __resetFcmForTests();
    expect(fcmConfigured()).toBe(true);
    fs.rmSync(dir, { recursive: true });
    __resetFcmForTests();
    expect(fcmConfigured()).toBe(false);

    vi.mocked(console.warn).mockClear();
    delete process.env.FCM_SERVICE_ACCOUNT_PATH;
    for (const v of ['{"private_key":"SEKRET', JSON.stringify({ ...JSON.parse(SA), private_key: "SEKRET" })]) {
      process.env.FCM_SERVICE_ACCOUNT = v;
      __resetFcmForTests();
      expect(fcmConfigured()).toBe(false);
    }
    expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain("SEKRET");
  });
});

describe("token OAuth", () => {
  it("poprawny JWT RS256; jedno pobranie dla rownoleglych wysylek; odswiezenie przed wygasnieciem", async () => {
    await Promise.all([1, 2, 3].map(() => sendFcm(FCM("a"), FCM_MSG)));
    expect(net.oauth).toHaveLength(1);
    expect(net.fcm.map((m) => m.auth)).toEqual(["Bearer at-1", "Bearer at-1", "Bearer at-1"]);
    expect(net.oauth[0].get("grant_type")).toBe("urn:ietf:params:oauth:grant-type:jwt-bearer");
    const [h, c, sig] = net.oauth[0].get("assertion")!.split(".");
    expect(createVerify("RSA-SHA256").update(`${h}.${c}`).verify(publicKey, Buffer.from(sig, "base64url"))).toBe(true);
    const claims = JSON.parse(Buffer.from(c, "base64url").toString());
    expect(claims).toMatchObject({ iss: "push@kalkmate-test.iam.gserviceaccount.com", aud: FCM_OAUTH_URL, scope: "https://www.googleapis.com/auth/firebase.messaging" });
    expect(claims.exp - claims.iat).toBe(3600);

    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 54 * 60_000 });
    await sendFcm(FCM("a"), FCM_MSG);
    expect(net.oauth).toHaveLength(1);
    vi.setSystemTime(Date.now() + 2 * 60_000);
    await sendFcm(FCM("a"), FCM_MSG);
    expect(net.oauth).toHaveLength(2);
    expect(net.fcm.at(-1)!.auth).toBe("Bearer at-2");
  });

  it("401 z FCM: nowy token i jedna powtorka; blad OAuth nie wysyla nic", async () => {
    net.fcmReplies = [{ status: 401 }];
    expect((await sendFcm(FCM("a"), FCM_MSG)).ok).toBe(true);
    expect(net.fcm.map((m) => m.auth)).toEqual(["Bearer at-1", "Bearer at-2"]);

    net.fcmReplies = [{ status: 401 }, { status: 401 }, { status: 401 }];
    expect(await sendFcm(FCM("a"), FCM_MSG)).toMatchObject({ ok: false, status: 401, shouldDeleteToken: false });
    expect(net.fcm).toHaveLength(4);

    __resetFcmForTests();
    net.oauthReplies = [{ status: 400, body: { error: "invalid_grant" } }];
    expect(await sendFcm(FCM("a"), FCM_MSG)).toMatchObject({ ok: false, reason: "auth_failed", undelivered: true, shouldDeleteToken: false });
    expect(net.fcm).toHaveLength(4);
  });
});

describe("ponawianie i martwe tokeny", () => {
  it("429/5xx ponawia wg Retry-After; zbyt dlugi Retry-After i 4xx — nie; limit prob", async () => {
    net.fcmReplies = [{ status: 429, headers: { "retry-after": "1" } }, { status: 503, headers: { "retry-after": "0" } }];
    const t0 = Date.now();
    expect((await sendFcm(FCM("a"), FCM_MSG)).ok).toBe(true);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(990);
    expect(net.fcm).toHaveLength(3);

    net.fcm = [];
    net.fcmReplies = [{ status: 429, headers: { "retry-after": "3600" } }];
    expect(await sendFcm(FCM("a"), FCM_MSG)).toMatchObject({ ok: false, status: 429, undelivered: true });
    expect(net.fcm).toHaveLength(1);

    net.fcm = [];
    net.fcmReplies = Array.from({ length: 5 }, () => ({ status: 500, headers: { "retry-after": "0" } }));
    expect(await sendFcm(FCM("a"), FCM_MSG)).toMatchObject({ ok: false, status: 500, undelivered: false });
    expect(net.fcm).toHaveLength(3);
  });

  it("zerwane polaczenie nie jest ponawiane (ryzyko duplikatu), brak polaczenia — tak", async () => {
    net.fcmReplies = [{ status: 0, error: Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNRESET" } }) }];
    expect(await sendFcm(FCM("a"), FCM_MSG)).toMatchObject({ ok: false, status: 0, reason: "network", undelivered: false });
    expect(net.fcm).toHaveLength(1);
    net.fcmReplies = [{ status: 0, error: Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } }) }];
    expect((await sendFcm(FCM("a"), FCM_MSG)).ok).toBe(true);
  });

  it("usuwa tylko UNREGISTERED i INVALID_ARGUMENT dotyczacy tokenu; tokenow nie ma w logach", async () => {
    const a = await account();
    await android(a.access, FCM("a"));
    vi.mocked(console.error).mockClear();
    vi.mocked(console.warn).mockClear();
    const keep: Reply[] = [
      { status: 404, body: { error: { status: "NOT_FOUND", message: "Project not found" } } },
      fcmError(403, "SENDER_ID_MISMATCH"),
      fcmError(400, "INVALID_ARGUMENT", { message: "Invalid value at 'message.data'" }),
    ];
    for (const r of keep) {
      net.fcmReplies = [r];
      expect(await notifyUser(a.id, "orders", MSG)).toMatchObject({ failed: 1, removed: 0 });
    }
    expect(await tokens()).toEqual([FCM("a")]);
    const dead: Reply[] = [
      fcmError(404, "UNREGISTERED"),
      fcmError(400, "INVALID_ARGUMENT", { message: "The registration token is not a valid FCM registration token" }),
      { status: 400, body: { error: { status: "INVALID_ARGUMENT", details: [{ errorCode: "INVALID_ARGUMENT" }, { fieldViolations: [{ field: "message.token" }] }] } } },
    ];
    for (const r of dead) {
      await android(a.access, FCM("a"));
      net.fcmReplies = [r];
      expect(await notifyUser(a.id, "orders", MSG)).toMatchObject({ failed: 1, removed: 1 });
      expect(await tokens()).toEqual([]);
    }
    const logs = JSON.stringify([vi.mocked(console.error).mock.calls, vi.mocked(console.warn).mock.calls]);
    expect(logs).toContain("UNREGISTERED");
    expect(logs).not.toContain("cAbC-a");
    expect(logs).not.toContain("at-1");
  });
});

describe("/api/mobile/push — Android", () => {
  it("rejestracja, wielkosc liter, ustawienia, test, wyrejestrowanie; iOS bez zmian", async () => {
    const a = await account();
    const b = await account();
    const post = (body: unknown) => deviceRoute.POST(req("/api/mobile/push/device", a.access, { body }));
    expect((await post({ token: FCM("a") })).status).toBe(400); // domyslnie ios
    expect((await post({ token: "za krotki", platform: "android" })).status).toBe(400);
    expect((await post({ token: "a".repeat(4097), platform: "android" })).status).toBe(400);
    expect((await (await post({ token: FCM("a"), platform: "windows" })).json()).code).toBe("bad_platform");

    const reg = await android(a.access, FCM("a"), { env: "sandbox", bundle: "zly.bundle", prefs: { tokens: false } });
    expect(reg).toMatchObject({ ok: true, configured: true, device: { token: FCM("a"), platform: "android", env: "production", prefs: { tokens: false } } });
    expect((await register(a.access, { token: IOS("A") })).device).toMatchObject({ token: IOS("a"), platform: "ios" });

    const url = (t: string, extra = "") => `/api/mobile/push/prefs?token=${encodeURIComponent(t)}${extra}`;
    const get = async (p: string, access = a.access) => (await prefsRoute.GET(req(p, access))).json();
    expect(await get(url(FCM("a")))).toMatchObject({ configured: true, registered: true, prefs: { tokens: false } });
    expect(await get(url(FCM("a").toLowerCase()))).toMatchObject({ registered: false });
    expect(await get(url(IOS("A")))).toMatchObject({ registered: true });

    const put = await prefsRoute.PUT(req("/api/mobile/push/prefs", a.access, { method: "PUT", body: { token: FCM("a"), prefs: { firmware: false } } }));
    expect((await put.json()).prefs).toEqual({ orders: true, tokens: false, firmware: false });
    const foreign = await prefsRoute.PUT(req("/api/mobile/push/prefs", b.access, { method: "PUT", body: { token: FCM("a"), prefs: { firmware: true } } }));
    expect(foreign.status).toBe(404);

    const test = async () => (await testRoute.POST(req("/api/mobile/push/test", a.access, { body: { token: FCM("a") } }))).json();
    expect(await test()).toMatchObject({ ok: true, sent: 1 });
    expect(net.fcm[0].message.data).toEqual({ type: "test", category: "orders", title: "KalkMate", body: "Powiadomienia działają ✓" });

    // configured dotyczy dostawcy danej platformy.
    useFcm(false);
    expect(await get(url(FCM("a")))).toMatchObject({ configured: false, registered: true });
    expect(await get(url(IOS("a")))).toMatchObject({ configured: true });
    expect(await get("/api/mobile/push/prefs?platform=android")).toMatchObject({ configured: false, registered: false });
    expect(await get("/api/mobile/push/prefs")).toMatchObject({ configured: true });
    expect((await android(a.access, FCM("a"))).configured).toBe(false);
    expect(await test()).toMatchObject({ sent: 0, skipped: "not_configured" });

    const del = (access: string) => deviceRoute.DELETE(req("/api/mobile/push/device", access, { method: "DELETE", body: { token: FCM("a") } }));
    expect((await (await del(b.access)).json()).removed).toBe(false);
    expect((await (await del(a.access)).json()).removed).toBe(true);
    expect(await tokens()).toEqual([IOS("a")]);
  });

  it("wylogowanie, wygasla sesja, zmiana hasla i usuniecie konta", async () => {
    const a = await account();
    await android(a.access, FCM("a"));
    await logoutPOST(req("/api/mobile/auth/logout", undefined, { body: { refreshToken: a.refresh } }));
    expect(await tokens()).toEqual([]);

    const b = await account();
    await android(b.access, FCM("b"));
    await prisma.$executeRaw`UPDATE "MobileSession" SET "refreshExpiresAt" = '2020-01-01T00:00:00.000Z' WHERE "userId" = ${b.id}`;
    expect((await notifyUser(b.id, "orders", MSG)).skipped).toBe("no_devices");

    const c = await account();
    await android(c.access, FCM("c"));
    await prisma.$executeRaw`UPDATE "User" SET "sessionVersion" = COALESCE("sessionVersion", 0) + 1 WHERE "id" = ${c.id}`;
    expect((await notifyUser(c.id, "orders", MSG)).skipped).toBe("no_devices");

    const d = await account();
    await android(d.access, FCM("d"));
    const { deleteUserAccount } = await import("@/lib/auth");
    await deleteUserAccount(d.id);
    expect(await tokens()).not.toContain(FCM("d"));
    expect(net.fcm).toHaveLength(0);
  });
});

describe("iOS i Android razem", () => {
  async function both() {
    const a = await account();
    await register(a.access, { token: IOS("1") });
    await android(a.access, FCM("a"), { lang: "en" });
    return a;
  }

  it("ta sama tresc i identyfikatory; FCM tylko z danymi, priorytet, ttl, collapse_key; deduplikacja", async () => {
    const a = await both();
    const id = await seedOrder({ amount: 69900, status: "paid", email: a.email, stripePaymentIntentId: uniq("pi") });
    expect(await notifyCustomerOrderPaid(id)).toMatchObject({ sent: 2, failed: 0 });
    expect(apns.sent[0].payload).toMatchObject({ type: "order_paid", orderId: id, screen: "order" });
    const m = net.fcm[0].message;
    expect(m.token).toBe(FCM("a"));
    expect(m.notification).toBeUndefined();
    expect(m.data).toMatchObject({ type: "order_paid", category: "orders", orderId: id, screen: "order", title: "Payment received" });
    expect(Object.values(m.data).every((v) => typeof v === "string")).toBe(true);
    expect(m.android).toEqual({ priority: "HIGH", ttl: "259200s", collapse_key: `order_${id}` });
    expect((await notifyCustomerOrderPaid(id))?.skipped).toBe("duplicate");

    await notifyTokensCredited(a.id, 1000, "s1");
    expect(net.fcm[1].message.android).toMatchObject({ priority: "NORMAL", collapse_key: "tokens" });
    expect(apns.sent).toHaveLength(2);
    expect(net.fcm).toHaveLength(2);
  });

  it("brak jednego dostawcy: drugi wysyla raz, a po wlaczeniu brakujacego zdarzenie nie przepada", async () => {
    const a = await both();
    useFcm(false);
    expect(await notifyTokensCredited(a.id, 1000, "s1")).toMatchObject({ sent: 1, failed: 0 });
    expect((await notifyTokensCredited(a.id, 1000, "s1"))?.skipped).toBe("duplicate");
    useFcm(true);
    expect(await notifyTokensCredited(a.id, 1000, "s1")).toMatchObject({ sent: 1 });
    expect(apns.sent).toHaveLength(1);
    expect(net.fcm).toHaveLength(1);

    apns.on = false;
    expect(await notifyTokensCredited(a.id, 1000, "s2")).toMatchObject({ sent: 1 });
    expect((await notifyTokensCredited(a.id, 1000, "s2"))?.skipped).toBe("duplicate");
    expect(apns.sent).toHaveLength(1);

    useFcm(false);
    expect(await notifyTokensCredited(a.id, 1000, "s3")).toBeNull();
    expect((await notifyUser(a.id, "tokens", MSG)).skipped).toBe("not_configured");
  });

  it("awaria OAuth nie blokuje iOS i zwalnia zdarzenie dla Androida", async () => {
    const a = await both();
    net.oauthReplies = [{ status: 400, body: { error: "invalid_grant" } }];
    expect(await notifyTokensCredited(a.id, 1000, "s1")).toMatchObject({ sent: 1, failed: 1, removed: 0 });
    expect(await notifyTokensCredited(a.id, 1000, "s1")).toMatchObject({ sent: 1, failed: 0 });
    expect(apns.sent).toHaveLength(1);
    expect(net.fcm).toHaveLength(1);
  });

  it("pushInBackground dziala z samym FCM (hooki platnosci i wysylek)", async () => {
    apns.on = false;
    const fn = vi.fn(async () => { throw new Error("x"); });
    pushInBackground(fn);
    await vi.waitFor(() => expect(fn).toHaveBeenCalledTimes(1));
    useFcm(false);
    pushInBackground(fn);
    await new Promise((r) => setTimeout(r, 10));
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("firmware: tylko platformy z dostawca, raz na platforme", async () => {
    process.env.FIRMWARE_LATEST_VERSION = "3.2.0";
    const a = await both();
    const iosOnly = await account();
    await register(iosOnly.access, { token: IOS("2") });
    for (const u of [a, iosOnly]) await prisma.device.create({ data: { deviceId: uniq("DF"), userId: u.id, firmwareVersion: "3.1.0" } });
    const now = new Date();
    const at = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 11);
    apns.on = false;
    expect(await notifyFirmwareAvailable(at)).toMatchObject({ users: 1, sent: 1 });
    expect(net.fcm[0].message.data).toMatchObject({ type: "firmware_available", screen: "firmware", version: "3.2.0" });
    expect(await notifyFirmwareAvailable(at)).toMatchObject({ users: 0, sent: 0 });
    apns.on = true;
    expect(await notifyFirmwareAvailable(at)).toMatchObject({ users: 2, sent: 2 });
    expect(await notifyFirmwareAvailable(at)).toMatchObject({ users: 0, sent: 0 });
    expect(net.fcm).toHaveLength(1);
  });
});
