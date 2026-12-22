// Powiadomienia push dla aplikacji KLIENTA (lib/customerPush.ts, /api/mobile/push/*).
// APNs zamockowane na poziomie node:http2 (jak tests/admin-push.test.ts).
import { EventEmitter } from "node:events";
import { generateKeyPairSync } from "node:crypto";
import { NextRequest } from "next/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma, seedOrder, uniq } from "./helpers/db";

interface SentReq { host: string; headers: Record<string, string>; body: Record<string, unknown> }
const sent: SentReq[] = [];
const replies = new Map<string, { status: number; reason?: string }>();
/** Awaria polaczenia: "connect" = przed wyslaniem, "after" = juz po (nie wiadomo, czy Apple przyjelo). */
let netError: "connect" | "after" | null = null;

vi.mock("node:http2", () => {
  const connect = (host: string) => {
    const s = new EventEmitter() as EventEmitter & Record<string, unknown>;
    s.closed = false;
    s.connecting = netError === "connect";
    s.destroyed = false;
    s.unref = () => {};
    s.close = () => { s.closed = true; };
    s.request = (headers: Record<string, string>) => {
      const st = new EventEmitter() as EventEmitter & Record<string, unknown>;
      st.setEncoding = () => {};
      st.setTimeout = () => {};
      st.close = () => {};
      st.end = (body: string) => {
        if (netError) {
          setImmediate(() => { st.emit("error", new Error("ECONNRESET")); s.destroyed = true; });
          return;
        }
        sent.push({ host, headers, body: JSON.parse(body) });
        const token = String(headers[":path"]).split("/").pop()!;
        const r = replies.get(token) ?? { status: 200 };
        setImmediate(() => {
          st.emit("response", { ":status": r.status, "apns-id": "id-1" });
          if (r.reason) st.emit("data", JSON.stringify({ reason: r.reason }));
          st.emit("end");
        });
      };
      return st;
    };
    return s;
  };
  const mod = { connect, constants: { NGHTTP2_CANCEL: 8 } };
  return { ...mod, default: mod };
});

import { __resetApnsForTests } from "@/lib/apns";
import { issueMobileSession } from "@/lib/mobileSession";
import { ensureSessionVersionColumn } from "@/lib/auth";
import {
  LOW_BALANCE_THRESHOLD, notifyCustomerOrderPaid, notifyCustomerOrderStatus, notifyFirmwareAvailable,
  notifyLowBalanceIfCrossed, notifyTokensCredited, notifyUser,
} from "@/lib/customerPush";
import { notifyAdmins } from "@/lib/adminPush";
import { applyFulfillmentStatus } from "@/lib/orderFulfillment";
import * as deviceRoute from "@/app/api/mobile/push/device/route";
import * as prefsRoute from "@/app/api/mobile/push/prefs/route";
import * as testRoute from "@/app/api/mobile/push/test/route";
import { POST as logoutPOST } from "@/app/api/mobile/auth/logout/route";

const TOKEN = (c: string) => c.repeat(64);

function req(path: string, token: string | undefined, opts: { method?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json", "x-real-ip": "10.1.2.3" };
  if (token) headers.authorization = `Bearer ${token}`;
  return new NextRequest(`http://x${path}`, {
    method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"),
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
}

async function account(balance = 1_000_000) {
  const id = uniq("usr");
  const email = `${id}@example.test`;
  await prisma.user.create({ data: { id, email, emailVerified: new Date() } });
  await prisma.$executeRaw`UPDATE "User" SET "tokenBalance" = ${balance} WHERE "id" = ${id}`;
  const t = await issueMobileSession(id, { method: "password" });
  return { id, email, access: t.accessToken, refresh: t.refreshToken };
}

async function registerPhone(access: string, token: string, extra: Record<string, unknown> = {}) {
  const res = await deviceRoute.POST(req("/api/mobile/push/device", access, { body: { token, env: "sandbox", lang: "pl", ...extra } }));
  expect(res.status).toBe(200);
  return (await res.json()).device;
}

const paths = () => sent.map((s) => String(s.headers[":path"]).split("/").pop());

async function waitFor(cond: () => boolean, ms = 2000) {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error("timeout");
    await new Promise((r) => setTimeout(r, 10));
  }
}

beforeAll(async () => {
  const kp = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  process.env.APNS_KEY = kp.privateKey.export({ type: "pkcs8", format: "pem" }).toString().replace(/\n/g, "\\n");
  process.env.APNS_KEY_ID = "ABC123DEFG";
  process.env.APNS_TEAM_ID = "TEAM123456";
  process.env.APNS_ENV = "production";
  __resetApnsForTests();
  await ensureSessionVersionColumn();
});

beforeEach(async () => {
  sent.length = 0;
  replies.clear();
  netError = null;
  __resetApnsForTests();
  await prisma.$executeRawUnsafe(`DELETE FROM "CustomerPushDevice"`).catch(() => {});
});

describe("/api/mobile/push", () => {
  it("rejestracja, ustawienia, wyrejestrowanie; 401 bez sesji; cudzego telefonu nie widac", async () => {
    const a = await account();
    const b = await account();
    expect((await deviceRoute.POST(req("/api/mobile/push/device", undefined, { body: { token: TOKEN("a") } }))).status).toBe(401);
    expect((await deviceRoute.POST(req("/api/mobile/push/device", a.access, { body: { token: "zly" } }))).status).toBe(400);

    const dev = await registerPhone(a.access, TOKEN("a"));
    expect(dev).toMatchObject({ token: TOKEN("a"), env: "sandbox", lang: "pl", prefs: { orders: true, tokens: true, firmware: true } });

    let res = await prefsRoute.PUT(req("/api/mobile/push/prefs", a.access, { method: "PUT", body: { token: TOKEN("a"), prefs: { tokens: false, nonsense: true } } }));
    expect((await res.json()).prefs).toEqual({ orders: true, tokens: false, firmware: true });
    // Ponowna rejestracja (start aplikacji) bez prefs zachowuje ustawienia.
    expect((await registerPhone(a.access, TOKEN("a"))).prefs.tokens).toBe(false);

    res = await prefsRoute.GET(req(`/api/mobile/push/prefs?token=${TOKEN("a")}`, a.access));
    expect(await res.json()).toMatchObject({ ok: true, configured: true, registered: true, categories: ["orders", "tokens", "firmware"], prefs: { tokens: false } });
    res = await prefsRoute.GET(req(`/api/mobile/push/prefs?token=${TOKEN("a")}`, b.access));
    expect(await res.json()).toMatchObject({ registered: false, prefs: { tokens: true } });
    res = await prefsRoute.PUT(req("/api/mobile/push/prefs", b.access, { method: "PUT", body: { token: TOKEN("a"), prefs: { orders: false } } }));
    expect(res.status).toBe(404);
    res = await deviceRoute.DELETE(req("/api/mobile/push/device", b.access, { method: "DELETE", body: { token: TOKEN("a") } }));
    expect((await res.json()).removed).toBe(false);

    res = await testRoute.POST(req("/api/mobile/push/test", a.access, { body: { token: TOKEN("a") } }));
    expect(await res.json()).toMatchObject({ ok: true, sent: 1 });
    expect(sent[0].headers["apns-topic"]).toBe("pl.kalkmate.app");
    expect(sent[0].host).toBe("https://api.sandbox.push.apple.com");

    res = await deviceRoute.DELETE(req(`/api/mobile/push/device?token=${TOKEN("a")}`, a.access, { method: "DELETE" }));
    expect((await res.json()).removed).toBe(true);
  });

  it("ten sam telefon po zalogowaniu na inne konto przechodzi na nie (z domyslnymi ustawieniami)", async () => {
    const a = await account();
    const b = await account();
    await registerPhone(a.access, TOKEN("b"), { prefs: { orders: false } });
    const dev = await registerPhone(b.access, TOKEN("b"));
    expect(dev.prefs.orders).toBe(true);
    expect((await notifyUser(a.id, "orders", { type: "x", title: "t", body: "b" })).skipped).toBe("no_devices");
    expect((await notifyUser(b.id, "orders", { type: "x", title: "t", body: "b" })).sent).toBe(1);
  });

  it("wylogowanie i usuniecie konta usuwaja telefon; zmiana hasla (sessionVersion) wstrzymuje wysylke", async () => {
    const a = await account();
    await registerPhone(a.access, TOKEN("c"));
    await logoutPOST(req("/api/mobile/auth/logout", undefined, { body: { refreshToken: a.refresh } }));
    const left = await prisma.$queryRawUnsafe<{ token: string }[]>(`SELECT "token" FROM "CustomerPushDevice"`);
    expect(left).toEqual([]);

    const b = await account();
    await registerPhone(b.access, TOKEN("d"));
    await prisma.$executeRaw`UPDATE "User" SET "sessionVersion" = COALESCE("sessionVersion", 0) + 1 WHERE "id" = ${b.id}`;
    expect((await notifyUser(b.id, "orders", { type: "x", title: "t", body: "b" })).skipped).toBe("no_devices");

    const c = await account();
    await registerPhone(c.access, TOKEN("e"));
    const { deleteUserAccount } = await import("@/lib/auth");
    await deleteUserAccount(c.id);
    const rows = await prisma.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*) AS n FROM "CustomerPushDevice" WHERE "userId" = ${c.id}`;
    expect(Number(rows[0].n)).toBe(0);
  });
});

describe("notifyUser", () => {
  it("jezyk per telefon, filtr kategorii, deduplikacja, martwe tokeny; admin push nadal z topikiem admina", async () => {
    const a = await account();
    await registerPhone(a.access, TOKEN("f"), { lang: "en-GB" });
    await registerPhone(a.access, TOKEN("1"), { lang: "pl" });
    await registerPhone(a.access, TOKEN("2"), { lang: "pl", prefs: { tokens: false } });
    const msg = { type: "tokens_credited", title: { pl: "PL", en: "EN" }, body: { pl: "ciało", en: "body" }, data: { screen: "tokens" } };
    const r = await notifyUser(a.id, "tokens", msg, { refKey: "k1" });
    expect(r).toMatchObject({ sent: 2, failed: 0 });
    const byToken = Object.fromEntries(sent.map((s) => [String(s.headers[":path"]).split("/").pop(), s]));
    expect(byToken[TOKEN("f")].body).toMatchObject({ aps: { alert: { title: "EN", body: "body" }, "thread-id": "tokens" }, type: "tokens_credited", category: "tokens", screen: "tokens" });
    expect(byToken[TOKEN("1")].body).toMatchObject({ aps: { alert: { title: "PL" } } });
    expect(byToken[TOKEN("f")].headers["apns-topic"]).toBe("pl.kalkmate.app");
    expect((await notifyUser(a.id, "tokens", msg, { refKey: "k1" })).skipped).toBe("duplicate");

    sent.length = 0;
    replies.set(TOKEN("f"), { status: 410, reason: "Unregistered" });
    replies.set(TOKEN("1"), { status: 400, reason: "BadDeviceToken" });
    const r2 = await notifyUser(a.id, "orders", { type: "x", title: "t", body: "b" });
    expect(r2).toMatchObject({ sent: 1, failed: 2, removed: 2 });
    const left = await prisma.$queryRawUnsafe<{ token: string }[]>(`SELECT "token" FROM "CustomerPushDevice"`);
    expect(left.map((x) => x.token)).toEqual([TOKEN("2")]);

    // Aplikacja admina: bez zmian (apns-topic z APNS_BUNDLE_ID / domyslny pl.kalkmate.admin).
    await prisma.$executeRawUnsafe(`DELETE FROM "AdminPushDevice"`).catch(() => {});
    const { registerPushDevice } = await import("@/lib/adminPush");
    await registerPushDevice({ token: TOKEN("9"), adminUser: "owner", env: "production" });
    sent.length = 0;
    await notifyAdmins({ type: "test", title: "T", body: "B" });
    expect(sent[0].headers["apns-topic"]).toBe("pl.kalkmate.admin");
  });
});

describe("nieudana wysylka APNs a deduplikacja", () => {
  it("na pewno nieprzyjete (brak polaczenia, 429, 503, stary JWT): zdarzenie zwolnione, wychodzi pozniej raz", async () => {
    const a = await account();
    const tok = TOKEN("c");
    await registerPhone(a.access, tok);
    netError = "connect";
    expect(await notifyTokensCredited(a.id, 1000, "u1")).toMatchObject({ sent: 0, failed: 1 });
    netError = null;
    for (const r of [{ status: 429, reason: "TooManyRequests" }, { status: 503, reason: "Shutdown" }, { status: 403, reason: "ExpiredProviderToken" }]) {
      replies.set(tok, r);
      expect(await notifyTokensCredited(a.id, 1000, "u1")).toMatchObject({ sent: 0, failed: 1 });
    }
    replies.clear();
    expect(await notifyTokensCredited(a.id, 1000, "u1")).toMatchObject({ sent: 1 });
    expect((await notifyTokensCredited(a.id, 1000, "u1"))?.skipped).toBe("duplicate");
  });

  it("niepewne albo trwale (zerwane po polaczeniu, 500, 400) oraz czesc telefonow dostala: bez powtorki", async () => {
    const a = await account();
    await registerPhone(a.access, TOKEN("d"));
    netError = "after";
    expect(await notifyTokensCredited(a.id, 1000, "p1")).toMatchObject({ sent: 0, failed: 1 });
    netError = null;
    expect((await notifyTokensCredited(a.id, 1000, "p1"))?.skipped).toBe("duplicate");
    for (const [i, status] of [500, 400].entries()) {
      replies.set(TOKEN("d"), { status, reason: "InternalServerError" });
      expect(await notifyTokensCredited(a.id, 1000, `q${i}`)).toMatchObject({ sent: 0, failed: 1 });
      expect((await notifyTokensCredited(a.id, 1000, `q${i}`))?.skipped).toBe("duplicate");
    }
    await registerPhone(a.access, TOKEN("e"));
    replies.set(TOKEN("d"), { status: 503, reason: "Shutdown" });
    expect(await notifyTokensCredited(a.id, 1000, "r1")).toMatchObject({ sent: 1, failed: 1 });
    expect((await notifyTokensCredited(a.id, 1000, "r1"))?.skipped).toBe("duplicate");
  });
});

describe("Zdarzenia zamowien", () => {
  it("oplacone, wyslane (przewoznik + numer), w Paczkomacie — po e-mailu konta, raz na zdarzenie", async () => {
    const a = await account();
    await registerPhone(a.access, TOKEN("3"));
    const id = await seedOrder({ amount: 69900, status: "paid", email: a.email.toUpperCase(), stripePaymentIntentId: uniq("pi") });
    await prisma.order.update({ where: { id }, data: { pickupPoint: "KRA01M", pickupPointAddress: "ul. Długa 1, Kraków" } });
    const order = (await prisma.order.findUnique({ where: { id } }))!;

    expect((await notifyCustomerOrderPaid(id))?.sent).toBe(1);
    expect(sent[0].body).toMatchObject({
      type: "order_paid", category: "orders", orderId: id, screen: "order",
      aps: { alert: { title: "Płatność przyjęta", body: expect.stringContaining(`${order.orderNumber} (699 zł)`) } },
    });
    expect((await notifyCustomerOrderPaid(id))?.skipped).toBe("duplicate");

    sent.length = 0;
    await prisma.order.update({ where: { id }, data: { trackingNumber: "123456789012345678901234" } });
    const res = await applyFulfillmentStatus(id, "shipped", { source: "tracking" });
    expect(res?.changed).toBe(true);
    await waitFor(() => sent.length === 1);
    expect(sent[0].body).toMatchObject({ type: "order_shipped", orderId: id });
    expect(String((sent[0].body.aps as { alert: { body: string } }).alert.body)).toContain("InPost 123456789012345678901234");

    sent.length = 0;
    await applyFulfillmentStatus(id, "fulfilled", { source: "tracking" });
    await waitFor(() => sent.length === 1);
    expect(sent[0].body).toMatchObject({ type: "order_pickup_ready", aps: { alert: { title: "Paczka czeka w Paczkomacie" } } });
    expect(String((sent[0].body.aps as { alert: { body: string } }).alert.body)).toContain("KRA01M, ul. Długa 1, Kraków");

    // Admin cofa i ponownie ustawia — bez drugiego pusha.
    sent.length = 0;
    await applyFulfillmentStatus(id, "shipped", { source: "manual" });
    await applyFulfillmentStatus(id, "fulfilled", { source: "manual" });
    await new Promise((r) => setTimeout(r, 50));
    expect(sent).toHaveLength(0);
  });

  it("kurier: dostarczone; zamowienie bez konta — nic", async () => {
    const a = await account();
    await registerPhone(a.access, TOKEN("4"), { lang: "en" });
    const id = await seedOrder({ amount: 7900, currency: "eur", status: "paid", email: a.email, stripePaymentIntentId: uniq("pi") });
    await prisma.order.update({ where: { id }, data: { userId: a.id } });
    expect((await notifyCustomerOrderStatus(id, "fulfilled"))?.sent).toBe(1);
    expect(sent[0].body).toMatchObject({ type: "order_delivered", aps: { alert: { title: "Order delivered" } } });
    expect(await notifyCustomerOrderStatus(id, "packing")).toBeNull();

    const guest = await seedOrder({ amount: 100, status: "paid", email: `${uniq("g")}@example.test` });
    expect(await notifyCustomerOrderPaid(guest)).toBeNull();
  });
});

describe("Zdarzenia tokenow i firmware", () => {
  it("doladowanie i niskie saldo (tylko przy przejsciu przez prog, raz dziennie)", async () => {
    const a = await account(LOW_BALANCE_THRESHOLD - 1000);
    await registerPhone(a.access, TOKEN("5"));
    expect((await notifyTokensCredited(a.id, 2_000_000, "sess-1"))?.sent).toBe(1);
    expect(sent[0].body).toMatchObject({ type: "tokens_credited", screen: "tokens" });
    expect(String((sent[0].body.aps as { alert: { body: string } }).alert.body)).toMatch(/2\s000\s000 tokenów/);
    expect((await notifyTokensCredited(a.id, 2_000_000, "sess-1"))?.skipped).toBe("duplicate");

    sent.length = 0;
    // Juz bylo ponizej progu przed zadaniem — bez pusha.
    expect(await notifyLowBalanceIfCrossed(a.id, 500)).toBeNull();
    // Przejscie: przed 32 500 -> po 31 000.
    expect((await notifyLowBalanceIfCrossed(a.id, 1500))?.sent).toBe(1);
    expect(sent[0].body).toMatchObject({ type: "tokens_low", aps: { alert: { title: "Kończą się tokeny AI" } } });
    expect((await notifyLowBalanceIfCrossed(a.id, 1500))?.skipped).toBe("duplicate");
  });

  it("nowa wersja stabilna: tylko nieaktualne kalkulatory na stable, w godzinach, raz na wersje", async () => {
    process.env.FIRMWARE_LATEST_VERSION = "3.2.0";
    const a = await account();
    const b = await account();
    const c = await account();
    await registerPhone(a.access, TOKEN("6"));
    await registerPhone(b.access, TOKEN("7"));
    await registerPhone(c.access, TOKEN("8"));
    await prisma.device.create({ data: { deviceId: uniq("DA"), userId: a.id, firmwareVersion: "3.1.0" } });
    await prisma.device.create({ data: { deviceId: uniq("DB"), userId: b.id, firmwareVersion: "3.2.0" } });
    const betaId = uniq("DC");
    await prisma.device.create({ data: { deviceId: betaId, userId: c.id, firmwareVersion: "3.0.0" } });
    const { ensureOtaChannelColumn } = await import("@/lib/firmwareChannels");
    await ensureOtaChannelColumn();
    await prisma.$executeRaw`UPDATE "Device" SET "otaChannel" = 'beta' WHERE "deviceId" = ${betaId}`;

    const day = new Date();
    const at = (h: number) => Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), h, 0, 0);
    expect((await notifyFirmwareAvailable(at(22))).skipped).toBe("quiet_hours");
    const r = await notifyFirmwareAvailable(at(11)); // 12:00/13:00 Warszawa
    expect(r).toMatchObject({ version: "3.2.0", users: 1, sent: 1 });
    expect(paths()).toEqual([TOKEN("6")]);
    expect(sent[0].body).toMatchObject({ type: "firmware_available", screen: "firmware", version: "3.2.0", category: "firmware" });
    sent.length = 0;
    const again = await notifyFirmwareAvailable(at(12));
    expect(again.sent).toBe(0);
    expect(sent).toHaveLength(0);
  });

  it("firmware: 200+ kont, ktore i tak nic nie dostana, nie zajmuje limitu na przebieg", async () => {
    process.env.FIRMWARE_LATEST_VERSION = "3.9.0";
    const outdated = async (userId: string) => { await prisma.device.create({ data: { deviceId: uniq("DL"), userId, firmwareVersion: "3.1.0" } }); };
    // 101 z wylaczona kategoria i 100 z wygasla sesja — zarejestrowane wczesniej niz zwykly klient.
    const hex = (n: number) => n.toString(16).padStart(64, "0");
    for (let i = 0; i < 201; i++) {
      const u = await account();
      await registerPhone(u.access, hex(i + 1), i <= 100 ? { prefs: { firmware: false } } : {});
      if (i > 100) await prisma.$executeRaw`UPDATE "MobileSession" SET "refreshExpiresAt" = ${new Date(Date.now() - 1000).toISOString()} WHERE "userId" = ${u.id}`;
      await outdated(u.id);
    }
    const ok = await account();
    await registerPhone(ok.access, TOKEN("b"));
    await outdated(ok.id);
    const day = new Date();
    const at = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), 11);
    expect(await notifyFirmwareAvailable(at)).toMatchObject({ users: 1, sent: 1 });
    expect(paths()).toEqual([TOKEN("b")]);
  });
});
