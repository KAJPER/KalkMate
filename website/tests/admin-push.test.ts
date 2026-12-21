// Powiadomienia push dla aplikacji admina (lib/apns.ts, lib/adminPush.ts,
// /api/admin/push/*, /api/admin/mobile/summary). APNs zamockowane na poziomie
// node:http2 — sprawdzamy naglowki, JWT, payload i reakcje na odpowiedzi Apple.
import { EventEmitter } from "node:events";
import { generateKeyPairSync, verify, type KeyObject } from "node:crypto";
import { NextRequest } from "next/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma, seedOrder, uniq } from "./helpers/db";

// --- mock node:http2 ----------------------------------------------------------
interface SentReq { host: string; headers: Record<string, string>; body: Record<string, unknown> }
const sent: SentReq[] = [];
// Odpowiedz APNs per token (domyslnie 200).
const replies = new Map<string, { status: number; reason?: string }>();

vi.mock("node:http2", () => {
  const connect = (host: string) => {
    const s = new EventEmitter() as EventEmitter & Record<string, unknown>;
    s.closed = false;
    s.destroyed = false;
    s.unref = () => {};
    s.close = () => { s.closed = true; };
    s.request = (headers: Record<string, string>) => {
      const st = new EventEmitter() as EventEmitter & Record<string, unknown>;
      st.setEncoding = () => {};
      st.setTimeout = () => {};
      st.close = () => {};
      st.end = (body: string) => {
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

// --- mock auth: zalogowana osoba sterowana z testu ------------------------------
let identity: { sessionId: string; moderator: { id: string; username: string; permissions: string[] } | null } = {
  sessionId: "s1", moderator: null,
};
vi.mock("@/lib/admin-auth", () => ({
  requireAdminAuth: async () => null,
  getAdminIdentity: async () => identity,
}));
vi.mock("@/lib/admin-moderators", () => ({
  getModerator: async (id: string) => (id === "mod-support" ? { id, username: "ania", permissions: ["support"] } : null),
}));

import { buildApnsJwt, JWT_TTL_MS, __resetApnsForTests } from "@/lib/apns";
import { notifyAdmins, notifyOrderPaid, notifyStuckOrders, notifySupportMessage, PUSH_EVENT_TYPES } from "@/lib/adminPush";
import { settleP24OrderPayment } from "@/lib/paymentReminders";
import * as registerRoute from "@/app/api/admin/push/register/route";
import * as testRoute from "@/app/api/admin/push/test/route";
import { GET as summaryGET } from "@/app/api/admin/mobile/summary/route";

let pub: KeyObject;
const TOKEN = (c: string) => c.repeat(64);

function req(method: string, path: string, body?: unknown) {
  return new NextRequest(`http://localhost${path}`, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function register(token: string, extra: Record<string, unknown> = {}) {
  const res = await registerRoute.POST(req("POST", "/api/admin/push/register", { token, label: "iPhone", env: "sandbox", ...extra }));
  expect(res.status).toBe(200);
  return (await res.json()).device;
}

async function waitFor(cond: () => boolean, ms = 2000) {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error("timeout");
    await new Promise((r) => setTimeout(r, 10));
  }
}

beforeAll(() => {
  const kp = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  pub = kp.publicKey;
  process.env.APNS_KEY = kp.privateKey.export({ type: "pkcs8", format: "pem" }).toString().replace(/\n/g, "\\n");
  process.env.APNS_KEY_ID = "ABC123DEFG";
  process.env.APNS_TEAM_ID = "TEAM123456";
  process.env.APNS_ENV = "production";
  __resetApnsForTests();
});

beforeEach(async () => {
  identity = { sessionId: "s1", moderator: null };
  sent.length = 0;
  replies.clear();
  await prisma.$executeRawUnsafe(`DELETE FROM "AdminPushDevice"`).catch(() => {});
});


describe("APNs JWT i transport", () => {
  it("JWT ES256: naglowek {alg, kid}, claims {iss, iat}, podpis R||S weryfikowalny kluczem publicznym", async () => {
    const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const jwt = buildApnsJwt({ key: privateKey, keyId: "KID1234567", teamId: "TEAMID1234" }, 1_700_000_000_000);
    const [h, c, s] = jwt.split(".");
    expect(JSON.parse(Buffer.from(h, "base64url").toString())).toEqual({ alg: "ES256", kid: "KID1234567" });
    expect(JSON.parse(Buffer.from(c, "base64url").toString())).toEqual({ iss: "TEAMID1234", iat: 1_700_000_000 });
    const sig = Buffer.from(s, "base64url");
    expect(sig.length).toBe(64); // P-256 w formacie ieee-p1363, nie DER
    expect(verify("sha256", Buffer.from(`${h}.${c}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, sig)).toBe(true);
    expect(JWT_TTL_MS).toBeGreaterThanOrEqual(20 * 60_000);
    expect(JWT_TTL_MS).toBeLessThan(60 * 60_000);
  });

  it("wysylka: host wg env urzadzenia, naglowki APNs, JWT z cache, payload z badge i type", async () => {
    await register(TOKEN("a"));
    await register(TOKEN("b"), { env: "production" });
    const r = await notifyAdmins({ type: "test", title: "T", body: "B" });
    expect(r.sent).toBe(2);
    const a = sent.find((x) => x.headers[":path"] === `/3/device/${TOKEN("a")}`)!;
    const b = sent.find((x) => x.headers[":path"] === `/3/device/${TOKEN("b")}`)!;
    expect(a.host).toBe("https://api.sandbox.push.apple.com");
    expect(b.host).toBe("https://api.push.apple.com");
    expect(a.headers["apns-topic"]).toBe("pl.kalkmate.admin");
    expect(a.headers["apns-push-type"]).toBe("alert");
    expect(a.headers.authorization).toMatch(/^bearer [\w-]+\.[\w-]+\.[\w-]+$/);
    expect(a.headers.authorization).toBe(b.headers.authorization); // jeden JWT w cache
    const jwt = a.headers.authorization.slice(7).split(".");
    expect(verify("sha256", Buffer.from(`${jwt[0]}.${jwt[1]}`), { key: pub, dsaEncoding: "ieee-p1363" }, Buffer.from(jwt[2], "base64url"))).toBe(true);
    expect(a.body).toMatchObject({ aps: { alert: { title: "T", body: "B" }, sound: "default", "thread-id": "test" }, type: "test" });
    expect(typeof (a.body.aps as { badge: number }).badge).toBe("number");
  });

  it("410 Unregistered i 400 BadDeviceToken usuwaja token; 500 nie", async () => {
    await register(TOKEN("c"));
    await register(TOKEN("d"));
    await register(TOKEN("e"));
    replies.set(TOKEN("c"), { status: 410, reason: "Unregistered" });
    replies.set(TOKEN("d"), { status: 400, reason: "BadDeviceToken" });
    replies.set(TOKEN("e"), { status: 500, reason: "InternalServerError" });
    const r = await notifyAdmins({ type: "test", title: "x", body: "y" });
    expect(r).toMatchObject({ sent: 0, failed: 3, removed: 2 });
    const left = await prisma.$queryRawUnsafe<{ token: string }[]>(`SELECT "token" FROM "AdminPushDevice"`);
    expect(left.map((x) => x.token)).toEqual([TOKEN("e")]);
  });
});

describe("API /api/admin/push", () => {
  it("rejestracja, lista, PATCH events, wyrejestrowanie — tylko wlasne urzadzenia", async () => {
    const dev = await register(TOKEN("f"));
    expect(dev).toMatchObject({ token: TOKEN("f"), label: "iPhone", env: "sandbox", platform: "ios" });
    expect(dev.events).toEqual([...PUSH_EVENT_TYPES]);

    // Ponowna rejestracja bez events zachowuje ustawienia.
    let res = await registerRoute.PATCH(req("PATCH", "/api/admin/push/register", { token: TOKEN("f"), events: ["order_paid", "nonsense"] }));
    expect((await res.json()).device.events).toEqual(["order_paid"]);
    const again = await register(TOKEN("f"), { label: "" });
    expect(again.events).toEqual(["order_paid"]);
    expect(again.label).toBe("iPhone");

    res = await registerRoute.GET(req("GET", "/api/admin/push/register"));
    const list = await res.json();
    expect(list.configured).toBe(true);
    expect(list.devices.map((d: { token: string }) => d.token)).toEqual([TOKEN("f")]);
    expect(list.eventTypes.map((e: { type: string }) => e.type)).toEqual([...PUSH_EVENT_TYPES]);

    // Moderator nie widzi i nie usunie urzadzenia wlasciciela.
    identity = { sessionId: "s2", moderator: { id: "mod-support", username: "ania", permissions: ["support"] } };
    res = await registerRoute.GET(req("GET", "/api/admin/push/register"));
    expect((await res.json()).devices).toEqual([]);
    res = await registerRoute.DELETE(req("DELETE", "/api/admin/push/register", { token: TOKEN("f") }));
    expect((await res.json()).removed).toBe(false);

    identity = { sessionId: "s1", moderator: null };
    res = await registerRoute.DELETE(req("DELETE", `/api/admin/push/register?token=${TOKEN("f")}`));
    expect((await res.json()).removed).toBe(true);
    res = await registerRoute.POST(req("POST", "/api/admin/push/register", { token: "nie-hex" }));
    expect(res.status).toBe(400);
  });

  it("test: tylko urzadzenia zalogowanej osoby", async () => {
    await register(TOKEN("1"));
    identity = { sessionId: "s2", moderator: { id: "mod-support", username: "ania", permissions: ["support"] } };
    await register(TOKEN("2"));
    const res = await testRoute.POST(req("POST", "/api/admin/push/test"));
    expect(await res.json()).toMatchObject({ ok: true, sent: 1 });
    expect(sent.map((s) => s.headers[":path"])).toEqual([`/3/device/${TOKEN("2")}`]);
  });
});

describe("Zdarzenia", () => {
  it("filtr events per urzadzenie + sekcje moderatora", async () => {
    await register(TOKEN("3"), { events: ["order_paid"] });
    await register(TOKEN("4"), { events: ["support_message", "order_paid"] });
    identity = { sessionId: "s2", moderator: { id: "mod-support", username: "ania", permissions: ["support"] } };
    await register(TOKEN("5")); // moderator czatu: wszystkie typy wlaczone, ale uprawnienia tylko "support"

    const chat = uniq("chat");
    await notifySupportMessage(chat, "klient@example.test", "Dzien dobry, gdzie moja paczka?", 1);
    expect(sent.map((s) => s.headers[":path"]).sort()).toEqual([`/3/device/${TOKEN("4")}`, `/3/device/${TOKEN("5")}`].sort());
    expect(sent[0].body).toMatchObject({ type: "support_message", chatId: chat, aps: { "thread-id": "support_message" } });
    // Ta sama wiadomosc drugi raz — bez pusha.
    sent.length = 0;
    expect((await notifySupportMessage(chat, "klient@example.test", "x", 1))?.skipped).toBe("duplicate");
    expect(sent).toHaveLength(0);

    const id = await seedOrder({ amount: 69900, status: "paid", stripePaymentIntentId: uniq("pi") });
    await notifyOrderPaid(id);
    // order_paid: 3 i 4; moderator czatu nie (brak sekcji orders/dashboard).
    expect(sent.map((s) => s.headers[":path"]).sort()).toEqual([`/3/device/${TOKEN("3")}`, `/3/device/${TOKEN("4")}`].sort());
  });

  it("order_paid z settleP24OrderPayment: tresc, orderId, idempotencja przy powtorce", async () => {
    await register(TOKEN("6"));
    const sessionId = uniq("sess");
    const id = await seedOrder({ amount: 69900, currency: "pln", p24SessionId: sessionId });
    await prisma.order.update({ where: { id }, data: { customerName: "Jan Kowalski", pickupPoint: "KRA01M" } });
    const r = await settleP24OrderPayment({ orderId: id, sessionId, p24OrderId: 1, amount: 69900, currency: "PLN", alreadyVerified: true, source: "webhook" });
    expect(r).toBe("settled");
    await waitFor(() => sent.length === 1);
    const order = await prisma.order.findUnique({ where: { id } });
    expect(sent[0].body).toMatchObject({
      type: "order_paid",
      orderId: id,
      aps: { alert: { title: "Nowe zamówienie", body: `${order!.orderNumber} · 699 zł · Jan K. · Paczkomat` }, "thread-id": "order_paid" },
    });
    // Powtorzone powiadomienie P24 / drugi webhook: ani settle, ani bezposrednie wywolanie nie wysle drugi raz.
    expect(await settleP24OrderPayment({ orderId: id, sessionId, p24OrderId: 1, amount: 69900, currency: "PLN", alreadyVerified: true, source: "webhook" })).toBe("already_paid");
    expect((await notifyOrderPaid(id))?.skipped).toBe("duplicate");
    await new Promise((r) => setTimeout(r, 50));
    expect(sent).toHaveLength(1);
  });

  it("payment_recovered: P24 oplacone po przypomnieniu; urzadzenie bez tego typu dostaje order_paid", async () => {
    await register(TOKEN("7"));                            // wszystkie typy
    await register(TOKEN("8"), { events: ["order_paid"] }); // tylko nowe zamowienia
    await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "PaymentReminder" ("orderId" TEXT PRIMARY KEY, "sentAt" TEXT NOT NULL)`);
    const id = await seedOrder({ amount: 69900, status: "paid", p24SessionId: uniq("sess") });
    await prisma.order.update({ where: { id }, data: { paidAt: new Date() } });
    await prisma.$executeRaw`INSERT INTO "PaymentReminder" ("orderId", "sentAt") VALUES (${id}, ${new Date(Date.now() - 3 * 3_600_000).toISOString()})`;
    await notifyOrderPaid(id);
    const byToken = Object.fromEntries(sent.map((s) => [String(s.headers[":path"]).split("/").pop(), s.body]));
    expect(byToken[TOKEN("7")]).toMatchObject({ type: "payment_recovered", orderId: id });
    expect(byToken[TOKEN("8")]).toMatchObject({ type: "order_paid", orderId: id });
  });

  it("order_stuck: zbiorczo, raz dziennie, nie w nocy", async () => {
    await register(TOKEN("9"), { events: ["order_stuck"] });
    const now = Date.UTC(2031, 0, 15, 10, 0, 0); // 11:00 w Warszawie
    await prisma.order.updateMany({ where: { status: "paid" }, data: { fulfillmentStatus: "shipped" } });
    for (const days of [5, 4, 1]) {
      const id = await seedOrder({ amount: 69900, status: "paid", stripePaymentIntentId: uniq("pi") });
      await prisma.order.update({ where: { id }, data: { paidAt: new Date(now - days * 86_400_000) } });
    }
    expect(await notifyStuckOrders(Date.UTC(2031, 0, 15, 3, 0, 0))).toBeNull(); // 04:00 — za wczesnie
    const r = await notifyStuckOrders(now);
    expect(r?.sent).toBe(1);
    expect(sent[0].body).toMatchObject({ type: "order_stuck", view: "to_ship", count: 2, aps: { alert: { title: "2 zamówienia czekają > 3 dni" } } });
    expect((await notifyStuckOrders(now + 3_600_000))?.skipped).toBe("duplicate");
  });
});

describe("GET /api/admin/mobile/summary", () => {
  it("zwraca sprzedaz, kolejke realizacji i konwersje", async () => {
    await prisma.order.updateMany({ where: { status: "paid" }, data: { fulfillmentStatus: "shipped" } });
    const now = Date.now();
    const mk = async (amount: number, currency: string, daysAgo: number, fs: string) => {
      const id = await seedOrder({ amount, currency, status: "paid", stripePaymentIntentId: uniq("pi"), fulfillmentStatus: fs });
      await prisma.order.update({ where: { id }, data: { paidAt: new Date(now - daysAgo * 86_400_000) } });
      return id;
    };
    const before = await (await summaryGET(req("GET", "/api/admin/mobile/summary"))).json();
    const oldest = await mk(69900, "pln", 10, "unfulfilled");
    await mk(7900, "eur", 2, "packing");
    await mk(69900, "pln", 0, "in_progress");

    const res = await summaryGET(req("GET", "/api/admin/mobile/summary"));
    expect(res.status).toBe(200);
    const s = await res.json();
    expect(s.sales.days30.orders - before.sales.days30.orders).toBe(3);
    expect(s.sales.days30.revenue.pln - before.sales.days30.revenue.pln).toBe(139800);
    expect(s.sales.days30.revenue.eur - before.sales.days30.revenue.eur).toBe(7900);
    expect(s.sales.days7.orders - before.sales.days7.orders).toBe(2);
    expect(s.sales.today.orders - before.sales.today.orders).toBeGreaterThanOrEqual(1);
    expect(s.toShip.total).toBe(3);
    expect(s.toShip.byStatus).toEqual({ unfulfilled: 1, in_progress: 1, packing: 1 });
    expect(s.toShip.oldestDays).toBe(10);
    expect(s.toShip.oldest[0].id).toBe(oldest);
    expect(s.conversion7d).toHaveProperty("startToPaidPct");
    expect(typeof s.recovered30d.orders).toBe("number");
    expect(s.recovered30d.revenue).toHaveProperty("pln");
    expect(s.push.configured).toBe(true);
  });
});
