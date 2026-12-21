// "Internet przez telefon" (BLE relay) — zmiany serwera z docs/ble-protocol.md
// rozdz. 17.1 (x-transport / x-relay-app, statystyki, limity per deviceId)
// i 17.3 (zapis notatek przez urzadzenie).
import { NextRequest } from "next/server";
import { beforeAll, describe, expect, it } from "vitest";
import { POST as registerPOST } from "@/app/api/device/register/route";
import {
  DELETE as notesDELETE,
  GET as notesGET,
  POST as notesPOST,
  PUT as notesPUT,
} from "@/app/api/device/notes/route";
import { hashDeviceToken } from "@/lib/device-auth";
import {
  bleRelayStats,
  ensureTransportColumns,
  parseTransport,
  recordDeviceTransport,
  recordSolveTransport,
} from "@/lib/deviceTransport";
import { NOTE_MAX_CONTENT_LEN, NOTE_MAX_PER_USER } from "@/lib/notes";
import { prisma, uniq } from "./helpers/db";

const KEY = "test-device-key";

beforeAll(() => {
  process.env.CALCULATOR_API_KEY = KEY;
  delete process.env.DEVICE_AUTH_STRICT;
});

let macSeq = 0x100000;
function mac(): string {
  return (0x68fe71000000 + ++macSeq).toString(16).toUpperCase().padStart(12, "0");
}

async function seedDevice(opts: { token?: string | null; userId?: string | null } = {}) {
  const deviceId = mac();
  await prisma.device.create({ data: { deviceId, unlockCode: "1234", userId: opts.userId ?? null } });
  if (opts.token) {
    await prisma.$executeRaw`UPDATE "Device" SET "deviceTokenHash" = ${hashDeviceToken(opts.token)} WHERE "deviceId" = ${deviceId}`;
  }
  return deviceId;
}

async function seedUser() {
  return prisma.user.create({ data: { email: `${uniq("u")}@example.test`, updatedAt: new Date() } });
}

function hdr(o: Record<string, string | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(o)) if (v !== undefined) out[k] = v;
  return out;
}

describe("parseTransport", () => {
  const p = (h: Record<string, string>) => parseTransport(new NextRequest("http://x/", { headers: h }));
  it("ble + poprawna aplikacja", () => {
    expect(p({ "x-transport": "BLE", "x-relay-app": "ios/1.0.0" })).toEqual({ transport: "ble", relayApp: "ios/1.0.0" });
  });
  it("wifi, brak, smieci — nigdy blad", () => {
    expect(p({ "x-transport": "wifi", "x-relay-app": "ios/1.0.0" })).toEqual({ transport: "wifi", relayApp: null });
    expect(p({})).toEqual({ transport: null, relayApp: null });
    expect(p({ "x-transport": "lora" })).toEqual({ transport: null, relayApp: null });
  });
  it("x-relay-app: max 32 znaki [A-Za-z0-9./_-]", () => {
    expect(p({ "x-transport": "ble", "x-relay-app": "a".repeat(33) }).relayApp).toBeNull();
    expect(p({ "x-transport": "ble", "x-relay-app": "ios/1.0 beta" }).relayApp).toBeNull();
    expect(p({ "x-transport": "ble", "x-relay-app": "android/1.2.3_rc-1" }).relayApp).toBe("android/1.2.3_rc-1");
  });
});

describe("register — limit IP a relay przez telefon (CGNAT)", () => {
  async function register(deviceId: string, h: Record<string, string | undefined>) {
    const req = new NextRequest("http://localhost/api/device/register", {
      method: "POST",
      headers: hdr({ "x-api-key": KEY, "content-type": "application/json", ...h }),
      body: JSON.stringify({ deviceId, unlockCode: "1234", firmwareVersion: "3.0.0" }),
    });
    const res = await registerPOST(req);
    return { status: res.status, body: await res.json() };
  }

  it("relay z poprawnym tokenem nie liczy sie do limitu IP (60/10 min); Wi-Fi tak", async () => {
    const ip = "100.64.0.1";
    // 61 roznych kalkulatorow za jednym IP operatora komorkowego.
    for (let i = 0; i < 61; i++) {
      const token = `tok-${i}-${uniq()}`;
      const id = await seedDevice({ token });
      const r = await register(id, { "x-real-ip": ip, "x-transport": "ble", "x-relay-app": "ios/1.0.0", "x-device-token": token });
      expect(r.status, `relay #${i}`).toBe(200);
    }
    // Ten sam IP bez relay: limit 60 per IP nadal dziala.
    const ip2 = "100.64.0.2";
    let last = 0;
    for (let i = 0; i < 61; i++) {
      const token = `w-${i}-${uniq()}`;
      const id = await seedDevice({ token });
      last = (await register(id, { "x-real-ip": ip2, "x-device-token": token })).status;
      if (i < 60) expect(last).toBe(200);
    }
    expect(last).toBe(429);
  });

  it("sam naglowek x-transport: ble ze zlym tokenem nie omija limitu IP", async () => {
    const ip = "100.64.0.3";
    let last = 0;
    for (let i = 0; i < 61; i++) {
      const id = await seedDevice({ token: `good-${i}-${uniq()}` });
      last = (await register(id, { "x-real-ip": ip, "x-transport": "ble", "x-device-token": "zly-token" })).status;
      if (i < 60) expect(last).toBe(401);
    }
    expect(last).toBe(429);
  });

  it("zapisuje lastTransport / lastBleRelayAt / lastRelayApp", async () => {
    const token = `t-${uniq()}`;
    const id = await seedDevice({ token });
    const r = await register(id, { "x-real-ip": "10.0.0.9", "x-transport": "ble", "x-relay-app": "android/1.0.0", "x-device-token": token });
    expect(r.status).toBe(200);
    const [row] = await prisma.$queryRaw<{ lastTransport: string; lastBleRelayAt: bigint | number; lastRelayApp: string }[]>`
      SELECT "lastTransport", "lastBleRelayAt", "lastRelayApp" FROM "Device" WHERE "deviceId" = ${id}`;
    expect(row.lastTransport).toBe("ble");
    expect(Number(row.lastBleRelayAt)).toBeGreaterThan(Date.now() - 60_000);
    expect(row.lastRelayApp).toBe("android/1.0.0");

    // Pozniej przez Wi-Fi: transport sie zmienia, czas ostatniego relay zostaje.
    await register(id, { "x-real-ip": "10.0.0.9", "x-transport": "wifi", "x-device-token": token });
    const [row2] = await prisma.$queryRaw<{ lastTransport: string; lastBleRelayAt: bigint | number }[]>`
      SELECT "lastTransport", "lastBleRelayAt" FROM "Device" WHERE "deviceId" = ${id}`;
    expect(row2.lastTransport).toBe("wifi");
    expect(Number(row2.lastBleRelayAt)).toBe(Number(row.lastBleRelayAt));
  });
});

describe("statystyki relay (panel admina)", () => {
  it("udzial ble w rozwiazaniach i lista urzadzen", async () => {
    await ensureTransportColumns();
    const user = await seedUser();
    const a = await seedDevice({ userId: user.id });
    const b = await seedDevice({ userId: user.id });
    const before = await bleRelayStats();
    const mk = async (deviceId: string) =>
      (await prisma.deviceSolve.create({ data: { deviceId, userId: user.id, mode: "text", question: "q", answer: "a" }, select: { id: true } })).id;
    await recordSolveTransport(await mk(a), { transport: "ble", relayApp: "ios/1.0.0" });
    await recordSolveTransport(await mk(a), { transport: "ble", relayApp: "ios/1.0.0" });
    await recordSolveTransport(await mk(b), { transport: "wifi", relayApp: null });
    await mk(b); // stary firmware: brak naglowka = NULL
    await recordDeviceTransport(a, { transport: "ble", relayApp: "ios/1.0.0" });

    const s = await bleRelayStats();
    expect(s.day.total - before.day.total).toBe(4);
    expect(s.day.ble - before.day.ble).toBe(2);
    expect(s.week.ble - before.week.ble).toBe(2);
    expect(s.apps.find((x) => x.relayApp === "ios/1.0.0")?.count).toBeGreaterThanOrEqual(2);
    expect(s.devices[0].deviceId).toBe(a);
    expect(s.devices.some((d) => d.deviceId === b)).toBe(false);
  });
});

describe("notatki zapisywane przez urzadzenie (17.3)", () => {
  async function call(
    fn: (r: NextRequest) => Promise<Response>,
    method: string,
    dev: { id: string; token?: string },
    body?: unknown,
    query = "",
    extra: Record<string, string> = {},
  ) {
    const req = new NextRequest(`http://localhost/api/device/notes${query}`, {
      method,
      headers: hdr({ "x-api-key": KEY, "x-device-id": dev.id, "x-device-token": dev.token, "content-type": "application/json", ...extra }),
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    });
    const res = await fn(req);
    return { status: res.status, body: await res.json() };
  }

  async function claimed() {
    const user = await seedUser();
    const token = `n-${uniq()}`;
    const id = await seedDevice({ token, userId: user.id });
    return { user, dev: { id, token } };
  }

  it("POST/PUT/DELETE i GET (stary firmware widzi to samo)", async () => {
    const { dev } = await claimed();
    const c = await call(notesPOST, "POST", dev, { title: "Wzory ąę", content: "a²+b²=c²" }, "", { "x-transport": "ble", "x-relay-app": "ios/1.0.0" });
    expect(c.status).toBe(200);
    expect(c.body.note).toMatchObject({ title: "Wzory ąę", content: "a²+b²=c²", position: 0 });
    expect(Object.keys(c.body.note).sort()).toEqual(["content", "id", "position", "title", "updatedAt"]);
    const id = c.body.note.id;

    const u = await call(notesPUT, "PUT", dev, { id, content: "nowa" });
    expect(u.status).toBe(200);
    expect(u.body.note).toMatchObject({ id, title: "Wzory ąę", content: "nowa" });

    const g = await call(notesGET, "GET", dev);
    expect(g.body.userClaimed).toBe(true);
    expect(g.body.notes.map((n: { id: string }) => n.id)).toEqual([id]);

    const d = await call(notesDELETE, "DELETE", dev, undefined, `?id=${id}`);
    expect(d).toEqual({ status: 200, body: { ok: true } });
    expect((await call(notesGET, "GET", dev)).body.notes).toEqual([]);
  });

  it("409 gdy urzadzenie nie jest polaczone z kontem", async () => {
    const token = `x-${uniq()}`;
    const id = await seedDevice({ token });
    const r = await call(notesPOST, "POST", { id, token }, { title: "t", content: "c" });
    expect(r.status).toBe(409);
    expect(r.body.error).toBe("Urzadzenie niepolaczone z kontem");
    expect(r.body.error.length).toBeLessThan(64);
    expect(/^[\x20-\x7e]*$/.test(r.body.error)).toBe(true);
    expect((await call(notesDELETE, "DELETE", { id, token }, undefined, "?id=abc")).status).toBe(409);
  });

  it("token wymagany zawsze (bez trybu przejsciowego i bez x-license-key)", async () => {
    const user = await seedUser();
    const id = await seedDevice({ userId: user.id }); // stare urzadzenie bez tokenu w bazie
    const r = await call(notesPOST, "POST", { id }, { title: "t", content: "c" }, "", { "x-license-key": "abc" });
    expect(r.status).toBe(401);
    const { dev } = await claimed();
    expect((await call(notesPOST, "POST", { id: dev.id, token: "zly" }, { title: "t" })).status).toBe(401);
  });

  it("cudza / nieistniejaca notatka -> 404", async () => {
    const a = await claimed();
    const b = await claimed();
    const note = await call(notesPOST, "POST", a.dev, { title: "a", content: "a" });
    expect((await call(notesPUT, "PUT", b.dev, { id: note.body.note.id, title: "x" })).status).toBe(404);
    expect((await call(notesDELETE, "DELETE", b.dev, undefined, `?id=${note.body.note.id}`)).status).toBe(404);
    expect((await call(notesPUT, "PUT", a.dev, { id: "nie-ma", title: "x" })).status).toBe(404);
  });

  it("limity jak panel: za dlugie pola 400 (bez przycinania), 50 notatek, 50 KB", async () => {
    const { user, dev } = await claimed();
    expect((await call(notesPOST, "POST", dev, { title: "t".repeat(61), content: "" })).status).toBe(400);
    expect((await call(notesPOST, "POST", dev, { title: "t", content: "c".repeat(NOTE_MAX_CONTENT_LEN + 1) })).status).toBe(400);
    expect((await call(notesPOST, "POST", dev, { title: 5 })).status).toBe(400);
    expect((await call(notesPOST, "POST", dev, "{zly json")).status).toBe(400);

    // 12 x 4000 = 48 000 jednostek; 13. przekroczy 50 KB (51 200).
    for (let i = 0; i < 12; i++) {
      expect((await call(notesPOST, "POST", dev, { title: "", content: "c".repeat(4000) })).status).toBe(200);
    }
    const big = await call(notesPOST, "POST", dev, { title: "", content: "c".repeat(4000) });
    expect(big.status).toBe(400);
    expect(big.body.error).toMatch(/KB/);

    await prisma.note.deleteMany({ where: { userId: user.id } });
    await prisma.note.createMany({
      data: Array.from({ length: NOTE_MAX_PER_USER }, (_, i) => ({ userId: user.id, title: `n${i}`, content: "", position: i, updatedAt: new Date() })),
    });
    const r = await call(notesPOST, "POST", dev, { title: "51", content: "" });
    expect(r.status).toBe(400);
    expect(r.body.error).toBe("Limit 50 notatek osiagniety");
  });

  it("PUT bez id -> 400, DELETE bez id -> 400", async () => {
    const { dev } = await claimed();
    expect((await call(notesPUT, "PUT", dev, { title: "x" })).status).toBe(400);
    expect((await call(notesDELETE, "DELETE", dev)).status).toBe(400);
  });
});
