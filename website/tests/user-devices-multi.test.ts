// Kilka kalkulatorow na jednym koncie w panelu: lista, nazwy, historia i zdjecia per urzadzenie.
import { expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma, uniq } from "./helpers/db";

let email: string | null = null;
vi.mock("next-auth/next", () => ({ getServerSession: async () => (email ? { user: { email } } : null) }));

const CODE = "4321";
const req = (path: string, init?: { method: string; body: string }) => new NextRequest(`http://localhost${path}`, init);

async function user() {
  const id = uniq("usr");
  await prisma.user.create({ data: { id, email: `${id}@example.test`, emailVerified: new Date() } });
  return { id, email: `${id}@example.test` };
}
let ip = 0;
async function pair(userId: string, deviceId: string) {
  const { pairUserDevice } = await import("@/lib/userDevices");
  expect((await pairUserDevice(userId, deviceId, CODE, `10.8.0.${++ip}`)).ok).toBe(true);
}
async function device(userId?: string) {
  const deviceId = uniq("DEV").toUpperCase();
  await prisma.device.create({ data: { deviceId, unlockCode: CODE } });
  if (userId) await pair(userId, deviceId);
  return deviceId;
}
async function rename(deviceId: string, name: unknown) {
  const { PATCH } = await import("@/app/api/user/devices/route");
  return PATCH(req(`/api/user/devices?deviceId=${deviceId}`, { method: "PATCH", body: JSON.stringify({ name }) }));
}
async function panel() {
  const { GET } = await import("@/app/api/user/license/claim/route");
  const j = await (await GET()).json();
  return j.devices as { deviceId: string; name: string | null; beta: boolean; paired: boolean }[];
}

it("panel dostaje wszystkie kalkulatory konta z nazwami, bez sekretow", async () => {
  const u = await user();
  email = u.email;
  expect(await panel()).toEqual([]);
  const [a, b] = [await device(u.id), await device(u.id)];
  await prisma.$executeRaw`UPDATE "Device" SET "otaChannel" = 'beta' WHERE "deviceId" = ${b}`;
  expect((await rename(a, "  Szkolny\n\u0000 1 ")).status).toBe(200);

  const list = await panel();
  expect(list.map((d) => d.deviceId).sort()).toEqual([a, b].sort());
  expect(list.find((d) => d.deviceId === a)).toMatchObject({ name: "Szkolny 1", beta: false, paired: true });
  expect(list.find((d) => d.deviceId === b)).toMatchObject({ name: null, beta: true });
  expect(JSON.stringify(list)).not.toMatch(/unlockCode|deviceToken|lastIp|userId/);

  expect((await rename(a, "")).status).toBe(200);
  expect((await panel()).find((d) => d.deviceId === a)?.name).toBeNull();
});

it("nazwa: limit dlugosci, zly typ, cudze urzadzenie", async () => {
  const [u, other] = [await user(), await user()];
  const [mine, theirs] = [await device(u.id), await device(other.id)];
  email = u.email;
  expect((await rename(mine, "x".repeat(25))).status).toBe(400);
  expect((await rename(mine, 5)).status).toBe(400);
  expect((await rename(theirs, "moje")).status).toBe(404);
  email = other.email;
  expect((await panel())[0].name).toBeNull();
});

it("nazwa zostaje po powrocie na to samo konto, a znika przy zmianie konta", async () => {
  const [u, next] = [await user(), await user()];
  const d = await device(u.id);
  const { unpairUserDevice } = await import("@/lib/userDevices");
  email = u.email;
  await rename(d, "Jan");
  await unpairUserDevice(u.id, d);
  await pair(u.id, d);
  expect((await panel())[0].name).toBe("Jan");
  await unpairUserDevice(u.id, d);
  await pair(next.id, d);
  email = next.email;
  expect((await panel())[0].name).toBeNull();
});

it("historia i zdjecia: razem albo z jednego kalkulatora, nigdy cudze", async () => {
  const [u, other] = [await user(), await user()];
  const [a, b, theirs] = [await device(u.id), await device(u.id), await device(other.id)];
  const { ensureCaptureTable } = await import("@/lib/captures");
  await ensureCaptureTable();
  for (const [deviceId, userId] of [[a, u.id], [b, u.id], [theirs, other.id]]) {
    await prisma.deviceSolve.create({ data: { deviceId, userId, question: `q-${deviceId}`, answer: "a" } });
    await prisma.$executeRaw`
      INSERT INTO "Capture" ("filename", "deviceId", "userId", "createdAt") VALUES (${`${deviceId}.jpg`}, ${deviceId}, ${userId}, ${Date.now()})`;
  }
  email = u.email;
  const conv = await import("@/app/api/user/conversations/route");
  const caps = await import("@/app/api/user/captures/route");
  const both = async (q: string) =>
    Promise.all(
      [conv.GET(req(`/api/user/conversations?limit=50${q}`)), caps.GET(req(`/api/user/captures?limit=50${q}`))].map(async (r) =>
        ((await (await r).json()).items as { deviceId: string }[]).map((i) => i.deviceId).sort()
      )
    );
  expect(await both("")).toEqual([[a, b].sort(), [a, b].sort()]);
  expect(await both(`&deviceId=${a}`)).toEqual([[a], [a]]);
  expect(await both(`&deviceId=${theirs}`)).toEqual([[], []]);
});
