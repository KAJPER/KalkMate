// Tokeny z pudelka (lib/boxLicense.ts): powiazanie licencji z kalkulatorem przy
// programowaniu i jednorazowe przyznanie przy przypieciu do konta.
import { beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma, seedOrder, uniq } from "./helpers/db";
import { LICENSE_TOKENS } from "@/lib/tokenGrants";

let sessionEmail: string | null = null;
let admin = true;
vi.mock("next-auth/next", () => ({ getServerSession: async () => (sessionEmail ? { user: { email: sessionEmail } } : null) }));
vi.mock("@/lib/admin-auth", async (orig) => ({
  ...(await orig<object>()),
  requireAdminAuth: async () => (admin ? null : new Response("{}", { status: 401 })),
}));

const CODE = "4827";
const API_KEY = "test-api-key";
beforeAll(() => { process.env.CALCULATOR_API_KEY = API_KEY; });

let seq = Math.floor(Math.random() * 0xffff) * 0x10000;
const mac = () => (0xa00000000000 + ++seq).toString(16).toUpperCase().padStart(12, "0");
const ip = () => `10.${20 + (++seq % 200)}.${(seq >> 8) % 250}.${seq % 250}`;

async function user() {
  const id = uniq("usr");
  const email = `${id}@example.test`;
  await prisma.user.create({ data: { id, email, emailVerified: new Date() } });
  await prisma.$executeRaw`UPDATE "User" SET "tokenBalance" = 0 WHERE "id" = ${id}`;
  return { id, email };
}
async function balance(id: string) {
  const [r] = await prisma.$queryRaw<{ b: number | bigint }[]>`SELECT "tokenBalance" AS b FROM "User" WHERE "id" = ${id}`;
  return Number(r.b);
}
async function order(codes = [CODE], status = "paid") {
  const { setOrderUnits } = await import("@/lib/orderPersonalization");
  const id = await seedOrder({ amount: 39900, status });
  await setOrderUnits(id, codes.length, codes.map((code) => ({ code, name: "Ola" })));
  return id;
}
async function card() {
  const { generateLicenseCode } = await import("@/lib/licenseCode");
  const code = generateLicenseCode();
  await prisma.license.create({ data: { id: uniq("lic"), code, description: "kartka" } });
  return code;
}
async function link(orderId: string, deviceId: string, extra: { unit?: number; code?: string } = {}) {
  const { POST } = await import("@/app/api/admin/orders/[id]/box-license/route");
  const res = await POST(
    new NextRequest("http://x/", { method: "POST", body: JSON.stringify({ deviceId, unit: 0, ...extra }) }),
    { params: Promise.resolve({ id: orderId }) },
  );
  return { status: res.status, body: await res.json() };
}
async function unlink(orderId: string, unit = 0) {
  const { DELETE } = await import("@/app/api/admin/orders/[id]/box-license/route");
  return (await DELETE(new NextRequest(`http://x/?unit=${unit}`), { params: Promise.resolve({ id: orderId }) })).status;
}
async function register(deviceId: string, unlockCode = CODE, headers: Record<string, string> = {}) {
  const { POST } = await import("@/app/api/device/register/route");
  const res = await POST(new NextRequest("http://x/", {
    method: "POST",
    headers: { "x-api-key": API_KEY, "x-real-ip": ip(), ...headers },
    body: JSON.stringify({ deviceId, unlockCode }),
  }));
  return { status: res.status, token: (await res.json()).deviceToken as string };
}
async function pair(userId: string, deviceId: string, code = CODE) {
  const { pairUserDevice } = await import("@/lib/userDevices");
  return pairUserDevice(userId, deviceId, code, ip());
}
async function unpair(userId: string, deviceId: string) {
  const { unpairUserDevice } = await import("@/lib/userDevices");
  expect((await unpairUserDevice(userId, deviceId)).ok).toBe(true);
}
async function licenses(orderId: string) {
  return prisma.$queryRaw<{ code: string; boxDeviceId: string | null; isUsed: unknown }[]>`
    SELECT "code", "boxDeviceId", "isUsed" FROM "License" WHERE "boxOrderId" = ${orderId}`;
}
/** Zaprogramowany, powiazany i wlaczony kalkulator. */
async function boxed() {
  const [orderId, deviceId] = [await order(), mac()];
  expect((await link(orderId, deviceId)).body).toMatchObject({ ok: true, linked: true });
  const { token } = await register(deviceId);
  return { orderId, deviceId, token };
}

describe("przyznanie przy przypieciu", () => {
  it("dodaje tokeny dokladnie raz: ponowne przypiecie i inne konto nic nie daja", async () => {
    const { deviceId } = await boxed();
    const [a, b] = [await user(), await user()];
    expect(await pair(a.id, deviceId)).toMatchObject({ ok: true, tokensGranted: LICENSE_TOKENS, tokenBalance: LICENSE_TOKENS });
    expect(await pair(a.id, deviceId)).toMatchObject({ ok: true, tokensGranted: 0 });
    await unpair(a.id, deviceId);
    expect(await pair(a.id, deviceId)).toMatchObject({ ok: true, tokensGranted: 0 });
    await unpair(a.id, deviceId);
    expect(await pair(b.id, deviceId)).toMatchObject({ ok: true, tokensGranted: 0 });
    expect([await balance(a.id), await balance(b.id)]).toEqual([LICENSE_TOKENS, 0]);
  });

  it("rownolegle przypiecia: jedno przyznanie", async () => {
    const { deviceId } = await boxed();
    const u = await user();
    const r = await Promise.all([1, 2, 3, 4].map(() => pair(u.id, deviceId)));
    expect(r.filter((x) => x.ok && x.tokensGranted > 0)).toHaveLength(1);
    expect(await balance(u.id)).toBe(LICENSE_TOKENS);
  });

  it("www i mobile oddaja tokensGranted", async () => {
    const { deviceId } = await boxed();
    const u = await user();
    sessionEmail = u.email;
    const www = await import("@/app/api/user/devices/route");
    const body = JSON.stringify({ deviceId, unlockCode: CODE });
    const w = await www.POST(new NextRequest("http://x/", { method: "POST", headers: { "x-real-ip": ip() }, body }));
    expect(await w.json()).toMatchObject({ ok: true, action: "paired", tokensGranted: LICENSE_TOKENS, tokenBalance: LICENSE_TOKENS });
    const { issueMobileSession } = await import("@/lib/mobileSession");
    const { accessToken } = await issueMobileSession(u.id, { method: "password" });
    const mobile = await import("@/app/api/mobile/devices/route");
    const m = await mobile.POST(new NextRequest("http://x/", {
      method: "POST", headers: { "x-real-ip": ip(), authorization: `Bearer ${accessToken}` }, body,
    }));
    const mj = await m.json();
    expect(mj).toMatchObject({ ok: true, action: "paired", tokensGranted: 0 });
    expect(mj).not.toHaveProperty("tokenBalance");
  });

  it("kalkulator bez powiazania przypina sie jak dotad", async () => {
    const [d, u] = [mac(), await user()];
    await register(d);
    expect(await pair(u.id, d)).toMatchObject({ ok: true, tokensGranted: 0 });
  });

  it("blad przyznania nie psuje przypiecia, a ponowna proba dodaje tokeny", async () => {
    const { deviceId } = await boxed();
    const u = await user();
    // Bez vi.spyOn: klient Prisma to Proxy i mockRestore() kasowal $transaction
    // dla wszystkich kolejnych testow w pliku.
    const original = prisma.$transaction;
    const failing = vi.fn().mockRejectedValue(new Error("database is locked"));
    prisma.$transaction = failing as unknown as typeof prisma.$transaction;
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await pair(u.id, deviceId)).toMatchObject({ ok: true, tokensGranted: 0 });
      expect(failing).toHaveBeenCalledTimes(1);
      expect(log).toHaveBeenCalled();
    } finally {
      prisma.$transaction = original;
      log.mockRestore();
    }
    expect(await pair(u.id, deviceId)).toMatchObject({ ok: true, tokensGranted: LICENSE_TOKENS });
  });

  it("reczne wpisanie kodu dziala, a potem przypiecie nie dodaje drugi raz", async () => {
    const { orderId, deviceId } = await boxed();
    const u = await user();
    const { activateLicenseForTokens } = await import("@/lib/licenseTokens");
    const [lic] = await licenses(orderId);
    expect(await activateLicenseForTokens(u.id, lic.code)).toMatchObject({ ok: true, tokensGranted: LICENSE_TOKENS });
    expect(await pair(u.id, deviceId)).toMatchObject({ ok: true, tokensGranted: 0 });
    expect(await balance(u.id)).toBe(LICENSE_TOKENS);
  });
});

describe("kiedy tokenow nie ma", () => {
  it.each(["refunded", "cancelled", "fulfillment"])("zamowienie zwrocone/anulowane: %s", async (how) => {
    const { orderId, deviceId } = await boxed();
    const u = await user();
    await prisma.order.update({ where: { id: orderId }, data: how === "fulfillment" ? { fulfillmentStatus: "cancelled" } : { status: how } });
    expect(await pair(u.id, deviceId)).toMatchObject({ ok: true, tokensGranted: 0 });
    expect(Number((await licenses(orderId))[0].isUsed)).toBe(0);
  });

  it("wypozyczenie: brak powiazania i brak tokenow", async () => {
    const { ensureRentalTable } = await import("@/lib/rentals");
    await ensureRentalTable();
    const rent = (orderId: string | null, deviceId: string | null) => prisma.$executeRaw`
      INSERT INTO "Rental" ("id","rentalNumber","sessionId","status","planId","days","feeGrosze","depositGrosze","customerName","customerEmail","customerPhone","addressStreet","addressPostcode","addressCity","pickupPoint","pickupPointAddress","orderId","deviceId","createdAt")
      VALUES (${uniq("r")},${uniq("rn")},${uniq("rs")},'active','p',7,1,1,'a','a@example.test','1','a','a','a','','',${orderId},${deviceId},${new Date().toISOString()})`;
    const o = await order();
    await rent(o, null);
    expect((await link(o, mac())).body).toMatchObject({ ok: true, linked: false, reason: "rental" });
    expect(await licenses(o)).toHaveLength(0);

    const { deviceId } = await boxed();
    await rent(null, deviceId);
    expect(await pair((await user()).id, deviceId)).toMatchObject({ ok: true, tokensGranted: 0 });
  });

  it("obcy zna Device ID: rejestracja z wlasnym kodem nie daje tokenow ani drugiej proby", async () => {
    const [o, d, thief] = [await order(), mac(), await user()];
    await link(o, d);
    const { token } = await register(d, "9999");
    expect(await pair(thief.id, d, "9999")).toMatchObject({ ok: true, tokensGranted: 0 });
    await unpair(thief.id, d);
    // Zgadywanie dalej z tym samym tokenem.
    await register(d, CODE, { "x-device-token": token });
    expect(await pair(thief.id, d, CODE)).toMatchObject({ ok: true, tokensGranted: 0 });
    expect(await balance(thief.id)).toBe(0);
  });

  it("kod fabryczny 1111 niczego nie dowodzi, ale nie zuzywa proby", async () => {
    const [o, d, u] = [await order(), mac(), await user()];
    await link(o, d);
    const { token } = await register(d, "1111");
    await register(d, CODE, { "x-device-token": token });
    expect(await pair(u.id, d)).toMatchObject({ ok: true, tokensGranted: LICENSE_TOKENS });
  });

  it("zmiana kodu AI po pierwszej rejestracji nie szkodzi; nowy token po resecie wymaga nowego dowodu", async () => {
    const a = await boxed();
    await register(a.deviceId, "7331", { "x-device-token": a.token });
    expect(await pair((await user()).id, a.deviceId, "7331")).toMatchObject({ ok: true, tokensGranted: LICENSE_TOKENS });

    const b = await boxed();
    await prisma.$executeRaw`UPDATE "Device" SET "deviceToken" = NULL, "deviceTokenHash" = NULL WHERE "deviceId" = ${b.deviceId}`;
    await register(b.deviceId, "9999");
    expect(await pair((await user()).id, b.deviceId, "9999")).toMatchObject({ ok: true, tokensGranted: 0 });
  });
});

describe("powiazanie przy programowaniu", () => {
  it("wymaga admina i poprawnych danych; MAC moze miec dwukropki", async () => {
    const o = await order();
    admin = false;
    expect((await link(o, mac())).status).toBe(401);
    admin = true;
    expect((await link(o, "ZZ")).status).toBe(400);
    expect((await link(o, mac(), { unit: 1 })).status).toBe(400);
    expect((await link(o, mac(), { unit: -1 })).status).toBe(400);
    expect((await link("nie-ma", mac())).status).toBe(404);
    expect((await link(await order([CODE], "pending"), mac())).body).toMatchObject({ code: "order_not_paid" });
    const d = mac();
    const r = await link(o, d.match(/../g)!.join(":"));
    expect(r.body.link).toMatchObject({ deviceId: d, unit: 0, auto: true, used: false });
    expect(JSON.stringify(r.body)).not.toContain((await licenses(o))[0].code);
  });

  it("ponowienie nic nie tworzy, inny egzemplarz przejmuje sztuke", async () => {
    const [o, d1, d2] = [await order(), mac(), mac()];
    await link(o, d1);
    const [first] = await licenses(o);
    await link(o, d1);
    await link(o, d2);
    expect(await licenses(o)).toMatchObject([{ code: first.code, boxDeviceId: d2 }]);
    const u = await user();
    await register(d1);
    expect(await pair(u.id, d1)).toMatchObject({ tokensGranted: 0 });
  });

  it("rownolegle powiazania tej samej sztuki i tego samego kalkulatora: jedna licencja", async () => {
    const [o, d] = [await order(), mac()];
    const r = await Promise.all([1, 2, 3].map(() => link(o, d)));
    expect(r.some((x) => x.status === 200)).toBe(true);
    expect(await licenses(o)).toHaveLength(1);
  });

  it("kod z kartki zastepuje automatyczny i nie trafi do dwoch kalkulatorow", async () => {
    const [o, d1, d2, code] = [await order([CODE, "5555"]), mac(), mac(), await card()];
    await link(o, d1);
    const [auto] = await licenses(o);
    const printed = code.toUpperCase().replace(/(.{4})(?=.)/g, "$1 ");
    expect((await link(o, d1, { code: printed })).body.link).toMatchObject({ auto: false });
    expect(await licenses(o)).toMatchObject([{ code, boxDeviceId: d1 }]);
    expect(await prisma.license.findUnique({ where: { code: auto.code } })).toBeNull();
    expect((await link(o, d2, { unit: 1, code })).body).toMatchObject({ ok: false, code: "code_linked" });
    expect((await link(o, d2, { unit: 1, code: "zzzz" })).body).toMatchObject({ ok: false, code: "code_not_found" });
    const { activateLicenseForTokens } = await import("@/lib/licenseTokens");
    const used = await card();
    await activateLicenseForTokens((await user()).id, used);
    expect((await link(o, d2, { unit: 1, code: used })).body).toMatchObject({ ok: false, code: "code_used" });
  });

  it("cofniecie: kod z kartki wraca do puli; po odebraniu tokenow niemozliwe", async () => {
    const [o, d, code] = [await order(), mac(), await card()];
    await link(o, d, { code });
    expect(await unlink(o)).toBe(200);
    expect(await unlink(o)).toBe(404);
    expect((await link(o, d, { code })).body).toMatchObject({ linked: true });
    await register(d);
    await pair((await user()).id, d);
    expect(await unlink(o)).toBe(409);
  });

  it("wymiana gwarancyjna: sztuka z odebranymi tokenami nie dostaje nowych", async () => {
    const { orderId, deviceId } = await boxed();
    await pair((await user()).id, deviceId);
    const spare = mac();
    expect((await link(orderId, spare)).body).toMatchObject({ linked: false, reason: "already_used" });
    await register(spare);
    expect(await pair((await user()).id, spare)).toMatchObject({ ok: true, tokensGranted: 0 });
  });

  it("zwrocony kalkulator w nowym zamowieniu: najpierw odpiecie, potem nowe tokeny dla nowego klienta", async () => {
    const { deviceId, token } = await boxed();
    const [old, next] = [await user(), await user()];
    await pair(old.id, deviceId);
    const o2 = await order(["6420"]);
    expect((await link(o2, deviceId)).body).toMatchObject({ ok: false, code: "device_paired" });
    await unpair(old.id, deviceId);
    expect((await link(o2, deviceId)).body).toMatchObject({ linked: true });
    await register(deviceId, "6420", { "x-device-token": token });
    expect(await pair(next.id, deviceId, "6420")).toMatchObject({ tokensGranted: LICENSE_TOKENS });
  });
});
