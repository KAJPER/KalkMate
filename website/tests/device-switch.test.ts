// Blokada przerzucania kalkulatora miedzy kontami (lib/deviceSwitch.ts):
// parowanie, licencja, reset fabryczny, usuniecie konta, wypozyczalnia, admin,
// wyscigi i migracja starej bazy.
import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma, uniq } from "./helpers/db";

let sessionEmail: string | null = null;
vi.mock("next-auth/next", () => ({ getServerSession: async () => (sessionEmail ? { user: { email: sessionEmail } } : null) }));
vi.mock("@/lib/admin-auth", async (orig) => ({ ...(await orig<object>()), requireAdminAuth: async () => null }));

const DAY = 86_400_000;
const CODE = "4321";

async function user() {
  const id = uniq("usr");
  const email = `${id}@example.test`;
  await prisma.user.create({ data: { id, email, emailVerified: new Date() } });
  return { id, email };
}

async function device(extra: { licenseCode?: string } = {}) {
  const deviceId = uniq("DEV").toUpperCase();
  const d = await prisma.device.create({ data: { deviceId, unlockCode: CODE, ...extra } });
  return { id: d.id, deviceId };
}

async function row(deviceId: string) {
  const [r] = await prisma.$queryRaw<{ userId: string | null; pairAccountId: string | null; pairChangedAt: string | null }[]>`
    SELECT "userId", "pairAccountId", "pairChangedAt" FROM "Device" WHERE "deviceId" = ${deviceId}`;
  return r;
}

let ipSeq = 0;
async function pair(userId: string, deviceId: string, code = CODE) {
  const { pairUserDevice } = await import("@/lib/userDevices");
  return pairUserDevice(userId, deviceId, code, `10.9.${Math.floor(++ipSeq / 200)}.${ipSeq % 200}`);
}
async function unpair(userId: string, deviceId: string) {
  const { unpairUserDevice } = await import("@/lib/userDevices");
  expect((await unpairUserDevice(userId, deviceId)).ok).toBe(true);
}
async function age(deviceId: string, days: number) {
  await prisma.$executeRaw`UPDATE "Device" SET "pairChangedAt" = ${new Date(Date.now() - days * DAY).toISOString()} WHERE "deviceId" = ${deviceId}`;
}
/** Kalkulator po jednej zmianie konta (a -> b), odpiety od b: blokada aktywna. */
async function locked(extra: { licenseCode?: string } = {}) {
  const [a, b] = [await user(), await user()];
  const d = await device(extra);
  expect((await pair(a.id, d.deviceId)).ok).toBe(true);
  await unpair(a.id, d.deviceId);
  if (extra.licenseCode) await prisma.device.update({ where: { id: d.id }, data: extra });
  expect((await pair(b.id, d.deviceId)).ok).toBe(true);
  await unpair(b.id, d.deviceId);
  if (extra.licenseCode) await prisma.device.update({ where: { id: d.id }, data: extra });
  return { a, b, ...d };
}

describe("parowanie", () => {
  it("odsprzedaz: pierwsza zmiana od razu, kolejna po 30 dniach, powrot na ostatnie konto zawsze", async () => {
    const { a, b, deviceId } = await locked();
    const c = await user();
    for (const u of [a, c]) {
      const r = await pair(u.id, deviceId);
      expect(r).toMatchObject({ ok: false, status: 409, code: "device_switch_locked" });
      if (r.ok) throw new Error("sparowano");
      expect(new Date(r.availableAt!).getTime()).toBeGreaterThan(Date.now() + 29 * DAY);
      expect(r.error).toContain("kontakt@kalkmate.pl");
      expect(r.error).toMatch(/od \d{2}\.\d{2}\.\d{4}/);
    }
    const before = (await row(deviceId)).pairChangedAt;
    expect((await pair(b.id, deviceId)).ok).toBe(true); // ostatnie konto
    expect((await row(deviceId)).pairChangedAt).toBe(before);
    await unpair(b.id, deviceId);

    await age(deviceId, 29.9);
    expect((await pair(c.id, deviceId)).ok).toBe(false);
    await age(deviceId, 30.01);
    expect((await pair(c.id, deviceId)).ok).toBe(true);
    await unpair(c.id, deviceId);
    expect((await pair(a.id, deviceId)).ok).toBe(false); // licznik ruszyl od nowa
  });

  it("prezent: wielokrotne odpinanie na jednym koncie nie zuzywa zmiany", async () => {
    const [a, b] = [await user(), await user()];
    const { deviceId } = await device();
    for (let i = 0; i < 3; i++) {
      expect((await pair(a.id, deviceId)).ok).toBe(true);
      await unpair(a.id, deviceId);
    }
    expect((await pair(b.id, deviceId)).ok).toBe(true);
  });

  it("bez poprawnego kodu blokada nie jest ujawniana; zajety = odpowiedz ogolna", async () => {
    const { b, deviceId } = await locked();
    const c = await user();
    const wrong = await pair(c.id, deviceId, "0000");
    expect(wrong).toMatchObject({ ok: false, status: 403 });
    expect(wrong).not.toHaveProperty("code");
    expect((await pair(b.id, deviceId)).ok).toBe(true);
    const busy = await pair(c.id, deviceId);
    expect(busy).toMatchObject({ ok: false, status: 403 });
    expect(busy).not.toHaveProperty("code");
  });

  it("trasa www i mobilna oddaja kod i date", async () => {
    const { deviceId } = await locked();
    const c = await user();
    sessionEmail = c.email;
    const { POST } = await import("@/app/api/user/devices/route");
    const res = await POST(new NextRequest("http://x/api/user/devices", {
      method: "POST", headers: { "x-real-ip": "10.8.0.1" }, body: JSON.stringify({ deviceId, unlockCode: CODE }),
    }));
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ ok: false, code: "device_switch_locked", availableAt: expect.any(String) });

    const { issueMobileSession } = await import("@/lib/mobileSession");
    const { accessToken } = await issueMobileSession(c.id, { method: "password" });
    const mobile = await import("@/app/api/mobile/devices/route");
    const m = await mobile.POST(new NextRequest("http://x/api/mobile/devices", {
      method: "POST", headers: { "x-real-ip": "10.8.0.2", authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ deviceId, unlockCode: CODE }),
    }));
    expect(m.status).toBe(409);
    expect(await m.json()).toMatchObject({ code: "device_switch_locked", availableAt: expect.any(String) });
  });

  it("wyscig: z wielu kont wygrywa jedno, a zmiana liczy sie raz", async () => {
    const a = await user();
    const { deviceId, id } = await device();
    await pair(a.id, deviceId);
    await unpair(a.id, deviceId);
    const users = await Promise.all(Array.from({ length: 6 }, () => user()));
    const { claimDeviceForAccount } = await import("@/lib/deviceSwitch");
    const res = await Promise.all(users.map((u) => claimDeviceForAccount(id, u.id)));
    expect(res.filter((r) => r.ok)).toHaveLength(1);
    const winner = users[res.findIndex((r) => r.ok)];
    expect(await row(deviceId)).toMatchObject({ userId: winner.id, pairAccountId: winner.id, pairChangedAt: expect.any(String) });
    // Rownolegle odpinanie i parowanie dwoch kont — po zliczonej zmianie juz nikt inny.
    await unpair(winner.id, deviceId);
    const again = await Promise.all(users.filter((u) => u !== winner).map((u) => claimDeviceForAccount(id, u.id)));
    expect(again.every((r) => !r.ok && r.reason === "locked")).toBe(true);
  });
});

describe("proby obejscia", () => {
  it("reset fabryczny odpina, ale blokada zostaje", async () => {
    const { b, deviceId } = await locked();
    await pair(b.id, deviceId);
    await prisma.device.update({ where: { deviceId }, data: { deviceToken: "tok-reset" } });
    await prisma.$executeRaw`UPDATE "Device" SET "deviceTokenHash" = NULL WHERE "deviceId" = ${deviceId}`;
    // MAC wymagany przez /register — podmien Device ID na poprawny.
    const mac = Array.from({ length: 12 }, () => "0123456789ABCDEF"[Math.floor(Math.random() * 16)]).join("");
    await prisma.device.update({ where: { deviceId }, data: { deviceId: mac } });
    vi.stubEnv("CALCULATOR_API_KEY", "test-key");
    vi.resetModules();
    const { POST } = await import("@/app/api/device/register/route");
    const res = await POST(new NextRequest("http://x/api/device/register", {
      method: "POST",
      headers: { "x-api-key": "test-key", "x-device-token": "tok-reset", "x-factory-reset": "1", "x-real-ip": "10.8.1.1" },
      body: JSON.stringify({ deviceId: mac, unlockCode: CODE }),
    }));
    expect(await res.json()).toMatchObject({ ok: true, factoryReset: true });
    expect((await row(mac)).userId).toBeNull();
    expect(await pair((await user()).id, mac)).toMatchObject({ code: "device_switch_locked" });
    expect((await pair(b.id, mac)).ok).toBe(true);
  });

  it("usuniecie konta: blokada zostaje, identyfikator konta znika", async () => {
    const { deleteUserAccount } = await import("@/lib/auth");
    // Konto usuniete PO odpieciu i przed zmiana: nastepne liczy sie jako inne.
    const a = await user();
    const d = await device();
    await pair(a.id, d.deviceId);
    await unpair(a.id, d.deviceId);
    await deleteUserAccount(a.id);
    expect(await row(d.deviceId)).toEqual({ userId: null, pairAccountId: "", pairChangedAt: null });
    const b = await user();
    expect((await pair(b.id, d.deviceId)).ok).toBe(true);
    const changedAt = (await row(d.deviceId)).pairChangedAt;
    expect(changedAt).toBeTruthy();
    // Konto usuniete z podpietym kalkulatorem: nowe konto dalej czeka.
    await deleteUserAccount(b.id);
    expect(await row(d.deviceId)).toEqual({ userId: null, pairAccountId: "", pairChangedAt: changedAt });
    expect(await pair((await user()).id, d.deviceId)).toMatchObject({ code: "device_switch_locked" });
  });

  it("aktywacja licencji daje tokeny, ale nie przejmuje zablokowanego kalkulatora", async () => {
    const code = uniq("lic").toLowerCase();
    await prisma.license.create({ data: { id: uniq("licid"), code } });
    const { b, deviceId } = await locked({ licenseCode: code });
    await prisma.device.update({ where: { deviceId }, data: { userId: b.id } });
    const c = await user();
    sessionEmail = c.email;
    const { POST } = await import("@/app/api/user/license/claim/route");
    const claim = async (ip: string) => (await POST(new NextRequest("http://x/api/user/license/claim", {
      method: "POST", headers: { "x-real-ip": ip }, body: JSON.stringify({ code }),
    }))).json();
    const j = await claim("10.8.2.1");
    expect(j).toMatchObject({ ok: true, tokensGranted: 2_000_000, deviceSwitchLockedUntil: expect.any(String) });
    expect((await row(deviceId)).userId).toBe(b.id);
    // Po 30 dniach ponowny claim przypisuje i liczy zmiane.
    await age(deviceId, 31);
    expect(await claim("10.8.2.2")).toMatchObject({ ok: true, tokensGranted: 0 });
    const r = await row(deviceId);
    expect(r).toMatchObject({ userId: c.id, pairAccountId: c.id });
    expect(Date.now() - new Date(r.pairChangedAt!).getTime()).toBeLessThan(DAY);
  });
});

describe("retencja (cron)", () => {
  it("data i identyfikator znikaja po 30 dniach, wolna pierwsza zmiana nie wraca", async () => {
    const { purgeDeviceSwitchData } = await import("@/lib/deviceSwitch");
    const at = (days: number) => new Date(Date.now() + days * DAY);
    const { b, deviceId } = await locked();
    const paired = await device();
    const owner = await user();
    await pair(owner.id, paired.deviceId);

    await purgeDeviceSwitchData(); // widzi odpiecie
    await purgeDeviceSwitchData(at(29));
    expect(await row(deviceId)).toMatchObject({ pairAccountId: b.id, pairChangedAt: expect.any(String) });
    await purgeDeviceSwitchData(at(30.1));
    expect(await row(deviceId)).toEqual({ userId: null, pairAccountId: "", pairChangedAt: null });
    expect((await row(paired.deviceId)).pairAccountId).toBe(owner.id); // sparowany — zostaje

    const c = await user();
    expect((await pair(c.id, deviceId)).ok).toBe(true); // okno minelo
    expect((await row(deviceId)).pairChangedAt).toBeTruthy(); // ale to zliczona zmiana
    await unpair(c.id, deviceId);
    expect(await pair((await user()).id, deviceId)).toMatchObject({ code: "device_switch_locked" });
  });

  it("ponowne sparowanie zeruje odliczanie", async () => {
    const { purgeDeviceSwitchData } = await import("@/lib/deviceSwitch");
    const a = await user();
    const { deviceId } = await device();
    await pair(a.id, deviceId);
    await unpair(a.id, deviceId);
    await purgeDeviceSwitchData();
    await pair(a.id, deviceId);
    await unpair(a.id, deviceId);
    await purgeDeviceSwitchData(new Date(Date.now() + 40 * DAY));
    expect((await row(deviceId)).pairAccountId).toBe(a.id);
  });
});

describe("sklep", () => {
  async function rental(deviceId: string | null) {
    const { ensureRentalTable, getRental } = await import("@/lib/rentals");
    await ensureRentalTable();
    const id = uniq("rent");
    const cols = await prisma.$queryRawUnsafe<{ name: string; type: string; notnull: bigint; dflt_value: string | null }[]>(`PRAGMA table_info("Rental")`);
    const vals: Record<string, unknown> = { id, rentalNumber: id, status: "paid", days: 7, deviceId };
    for (const c of cols) {
      if (Number(c.notnull) && c.dflt_value == null && !(c.name in vals)) vals[c.name] = /INT/i.test(c.type) ? 0 : uniq("x");
    }
    const keys = Object.keys(vals);
    await prisma.$executeRawUnsafe(
      `INSERT INTO "Rental" (${keys.map((k) => `"${k}"`).join(",")}) VALUES (${keys.map(() => "?").join(",")})`, ...keys.map((k) => vals[k]));
    return (await getRental(id))!;
  }

  it("wypozyczenie omija blokade, a zwrot i anulowanie ja zeruja", async () => {
    const { assignRentalDevice, markRentalReturned, cancelRental } = await import("@/lib/rentals");
    const { deviceId } = await locked();
    const r1 = await assignRentalDevice(await rental(null), deviceId);
    const renter = await user();
    expect((await pair(renter.id, deviceId)).ok).toBe(true);
    await unpair(renter.id, deviceId);
    expect((await pair((await user()).id, deviceId)).ok).toBe(true); // najem: zmiana jak przy nowym
    await markRentalReturned(r1);
    expect(await row(deviceId)).toEqual({ userId: null, pairAccountId: null, pairChangedAt: null });
    expect((await pair((await user()).id, deviceId)).ok).toBe(true);

    const other = await locked();
    const r2 = await assignRentalDevice(await rental(null), other.deviceId);
    await age(other.deviceId, 1);
    await cancelRental(r2, "test");
    expect((await row(other.deviceId)).pairChangedAt).toBeNull();
  });

  it("admin widzi blokade; samo odpiecie jej nie zdejmuje, unlock_switch tak — na jedna zmiane", async () => {
    const { GET, PATCH } = await import("@/app/api/admin/devices/route");
    const { deviceId } = await locked();
    const list = async () => (await (await GET(new NextRequest(`http://x/api/admin/devices?q=${deviceId}`))).json()).devices[0];
    const patch = (qs: string) => PATCH(new NextRequest(`http://x/api/admin/devices?deviceId=${deviceId}${qs}`, { method: "PATCH" }));
    const c = await user();

    expect((await list()).switchLockedUntil).toEqual(expect.any(String));
    expect(await list()).not.toHaveProperty("pairAccountId");
    expect((await patch("")).status).toBe(200);
    expect((await pair(c.id, deviceId)).ok).toBe(false);

    expect(await (await patch("&action=unlock_switch")).json()).toMatchObject({ ok: true, action: "switch_unlocked" });
    expect((await list()).switchLockedUntil).toBeNull();
    expect((await pair(c.id, deviceId)).ok).toBe(true);
    await unpair(c.id, deviceId);
    expect((await pair((await user()).id, deviceId)).ok).toBe(false);
  });
});

describe("migracja istniejacej bazy", () => {
  it("dodaje kolumny, obecne konto = ostatnie bez zliczonej zmiany, powtorzenie nic nie psuje", async () => {
    const [a, b, c] = [await user(), await user(), await user()];
    const paired = await device();
    const free = await device();
    await prisma.device.update({ where: { id: paired.id }, data: { userId: a.id } });
    await prisma.$executeRawUnsafe(`ALTER TABLE "Device" DROP COLUMN "pairAccountId"`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "Device" DROP COLUMN "pairChangedAt"`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "Device" DROP COLUMN "pairUnpairedAt"`);

    vi.resetModules(); // swiezy proces
    const fresh = await import("@/lib/deviceSwitch");
    await Promise.all([fresh.ensureDeviceSwitchColumns(), fresh.ensureDeviceSwitchColumns()]);
    expect(await row(paired.deviceId)).toEqual({ userId: a.id, pairAccountId: a.id, pairChangedAt: null });
    expect(await row(free.deviceId)).toEqual({ userId: null, pairAccountId: null, pairChangedAt: null });

    await unpair(a.id, paired.deviceId);
    expect((await pair(b.id, paired.deviceId)).ok).toBe(true); // nikt nie jest zablokowany po wdrozeniu
    const before = await row(paired.deviceId);
    vi.resetModules();
    await (await import("@/lib/deviceSwitch")).ensureDeviceSwitchColumns();
    expect(await row(paired.deviceId)).toEqual(before);
    await unpair(b.id, paired.deviceId);
    expect((await pair(c.id, paired.deviceId)).ok).toBe(false);
  });
});

it("komunikat w kazdym jezyku ma date i adres", async () => {
  const { deviceSwitchLockedText } = await import("@/lib/deviceSwitchText");
  const { faqs } = await import("@/lib/content/faq");
  for (const lang of Object.keys(faqs) as (keyof typeof faqs)[]) {
    const s = deviceSwitchLockedText(lang, "2027-01-21T12:00:30.000Z", "Europe/Warsaw");
    expect(s).toContain("2027");
    expect(s).toContain("13:01"); // w gore do minuty
    expect(s).toContain("kontakt@kalkmate.pl");
  }
});
