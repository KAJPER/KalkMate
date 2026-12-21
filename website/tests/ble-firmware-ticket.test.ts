// Aktualizacja firmware przez telefon — bilet pobrania i pobieranie przez
// aplikacje (docs/ble-protocol.md 11.2 i 17.2).
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { POST as ticketPOST } from "@/app/api/device/firmware/ticket/route";
import { GET as fileGET, HEAD as fileHEAD } from "@/app/api/app/firmware/[file]/route";
import { GET as authGET } from "@/app/api/app/firmware/auth/route";
import { hashDeviceToken } from "@/lib/device-auth";
import { clearBeta, setBetaRelease } from "@/lib/firmwareChannels";
import { parseRange, signTicket, verifyTicket } from "@/lib/firmwareTicket";
import { prisma } from "./helpers/db";

const KEY = "test-device-key";
const SECRET = "s".repeat(32);
const TOKEN = "device-token-123";
const DEV = "68FE71E43B94";
let dir: string;
const STABLE_BIN = Buffer.from(Array.from({ length: 5000 }, (_, i) => i % 251));
const BETA_BIN = Buffer.from("beta-binary-content");
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "kalkmate-fwt-"));
  process.env.CALCULATOR_FIRMWARE_DIR = dir;
  process.env.CALCULATOR_API_KEY = KEY;
  process.env.FIRMWARE_LATEST_VERSION = "3.0.0";
  process.env.FIRMWARE_LATEST_NOTES = "stabilna";
  process.env.FW_TICKET_SECRET = SECRET;
  fs.writeFileSync(path.join(dir, "v3.0.0.bin"), STABLE_BIN);
  fs.writeFileSync(path.join(dir, "v3.0.0.sig"), Buffer.from([0x30, 0x45, 0x02]));
  fs.writeFileSync(path.join(dir, "v3.1.0.bin"), BETA_BIN);
  fs.writeFileSync(path.join(dir, "v3.1.0.sig"), Buffer.from([0x30, 0x44]));
  fs.writeFileSync(path.join(dir, "v3.2.0.bin"), "nosig");
  await prisma.device.create({ data: { deviceId: DEV, unlockCode: "1234" } });
  await prisma.$executeRaw`UPDATE "Device" SET "deviceTokenHash" = ${hashDeviceToken(TOKEN)} WHERE "deviceId" = ${DEV}`;
  await prisma.device.create({ data: { deviceId: "68FE71E43B95", unlockCode: "1234" } }); // bez tokenu
});

beforeEach(async () => {
  process.env.FW_TICKET_SECRET = SECRET;
  await clearBeta();
});

async function ticket(h: Record<string, string> = {}, deviceId = DEV) {
  const req = new NextRequest("http://localhost/api/device/firmware/ticket", {
    method: "POST",
    headers: { "x-api-key": KEY, "x-device-id": deviceId, "x-device-token": TOKEN, "x-fw-version": "2.4.0", host: "api.kalkmate.pl", ...h },
  });
  const res = await ticketPOST(req);
  return { status: res.status, body: await res.json(), res };
}

function fileReq(url: string, h: Record<string, string> = {}, method = "GET") {
  return new NextRequest(`http://localhost${url}`, { method, headers: { "x-real-ip": "198.51.100.7", ...h } });
}

async function download(url: string, h: Record<string, string> = {}) {
  const u = new URL(`http://localhost${url}`);
  const file = u.pathname.split("/").pop()!;
  const res = await fileGET(fileReq(url, h), { params: Promise.resolve({ file }) });
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, headers: res.headers, buf };
}

// Bilety wydane w tej samej sekundzie sa identyczne ({d,v,e}) — testy limitu
// "na bilet" dostaja wlasny bilet z unikalnym e.
let eSeq = 0;
function freshTicket(v = "3.0.0") {
  return signTicket({ d: DEV, v, e: Math.floor(Date.now() / 1000) + 3600 + ++eSeq }, Buffer.from(SECRET));
}

const pathOf = (url: string) => new URL(url).pathname + new URL(url).search;

describe("bilet — podpis i weryfikacja", () => {
  const secret = Buffer.from(SECRET);
  const now = 1_766_300_000;
  it("poprawny bilet", () => {
    const t = signTicket({ d: DEV, v: "3.0.1", e: now + 100 }, secret);
    expect(verifyTicket(t, secret, now)).toEqual({ ok: true, payload: { d: DEV, v: "3.0.1", e: now + 100 } });
  });
  it("wygasly, podrobiony, zly sekret, smieci", () => {
    const t = signTicket({ d: DEV, v: "3.0.1", e: now + 100 }, secret);
    expect(verifyTicket(t, secret, now + 100)).toMatchObject({ ok: false, reason: "expired" });
    expect(verifyTicket(t, Buffer.from("x".repeat(32)), now)).toMatchObject({ ok: false, reason: "signature" });
    const [p, s] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ d: DEV, v: "9.9.9", e: now + 100 })).toString("base64url");
    expect(verifyTicket(`${forged}.${s}`, secret, now)).toMatchObject({ ok: false, reason: "signature" });
    expect(verifyTicket(`${p}.${s.slice(0, -1)}A`, secret, now).ok).toBe(false);
    expect(verifyTicket("abc", secret, now)).toMatchObject({ ok: false, reason: "format" });
    expect(verifyTicket(null, secret, now).ok).toBe(false);
  });
  it("podpisana, ale niepoprawna tresc (path traversal w v) -> odrzucony", () => {
    const t = signTicket({ d: DEV, v: "../../etc", e: now + 100 }, secret);
    expect(verifyTicket(t, secret, now)).toMatchObject({ ok: false, reason: "payload" });
  });
  it("parseRange", () => {
    expect(parseRange(null, 100)).toEqual({ kind: "full" });
    expect(parseRange("bytes=0-", 100)).toEqual({ kind: "partial", start: 0, end: 99 });
    expect(parseRange("bytes=10-19", 100)).toEqual({ kind: "partial", start: 10, end: 19 });
    expect(parseRange("bytes=90-500", 100)).toEqual({ kind: "partial", start: 90, end: 99 });
    expect(parseRange("bytes=-10", 100)).toEqual({ kind: "partial", start: 90, end: 99 });
    expect(parseRange("bytes=100-", 100)).toEqual({ kind: "unsatisfiable" });
    expect(parseRange("bytes=0-1,5-6", 100)).toEqual({ kind: "full" });
    expect(parseRange("items=0-1", 100)).toEqual({ kind: "full" });
    expect(parseRange("bytes=5-1", 100)).toEqual({ kind: "full" });
  });
});

describe("POST /api/device/firmware/ticket", () => {
  it("stable: pola, rozmiar i sha256 z pliku, url na api.kalkmate.pl", async () => {
    const r = await ticket();
    expect(r.status).toBe(200);
    expect(r.res.headers.get("cache-control")).toBe("no-store");
    expect(r.body).toMatchObject({
      ok: true, version: "3.0.0", channel: "stable", downgrade: false, newer: true, notes: "stabilna",
      size: STABLE_BIN.length, sha256: sha(STABLE_BIN), sig: Buffer.from([0x30, 0x45, 0x02]).toString("base64"),
    });
    expect(r.body.url).toMatch(/^https:\/\/api\.kalkmate\.pl\/api\/app\/firmware\/v3\.0\.0\.bin\?t=[A-Za-z0-9_.-]+$/);
    const now = Math.floor(Date.now() / 1000);
    expect(r.body.expiresAt).toBeGreaterThan(now + 24 * 3600 - 60);
    expect(r.body.expiresAt).toBeLessThanOrEqual(now + 24 * 3600 + 1);
  });

  it("beta respektuje kanal, zapisuje otaChannel; powrot na stable = downgrade", async () => {
    await setBetaRelease("3.1.0", "beta!");
    const b = await ticket({ "x-fw-channel": "beta", "x-fw-version": "3.0.0" });
    expect(b.body).toMatchObject({ version: "3.1.0", channel: "beta", downgrade: false, newer: true, size: BETA_BIN.length });
    const [row] = await prisma.$queryRaw<{ otaChannel: string }[]>`SELECT "otaChannel" FROM "Device" WHERE "deviceId" = ${DEV}`;
    expect(row.otaChannel).toBe("beta");

    const s = await ticket({ "x-fw-channel": "stable", "x-fw-version": "3.1.0" });
    expect(s.body).toMatchObject({ version: "3.0.0", channel: "stable", downgrade: true, newer: true });

    const same = await ticket({ "x-fw-channel": "beta", "x-fw-version": "3.1.0" });
    expect(same.body).toMatchObject({ version: "3.1.0", newer: false, downgrade: false });
  });

  it("brak .sig -> 409, brak .bin -> 404", async () => {
    await setBetaRelease("3.2.0", "");
    const r = await ticket({ "x-fw-channel": "beta" });
    expect(r.status).toBe(409);
    expect(r.body.error).toBe("Brak podpisu");
    const prev = process.env.FIRMWARE_LATEST_VERSION;
    process.env.FIRMWARE_LATEST_VERSION = "3.9.9";
    try {
      expect((await ticket({ "x-fw-channel": "stable" })).status).toBe(404);
    } finally {
      process.env.FIRMWARE_LATEST_VERSION = prev;
    }
  });

  it("auth: token wymagany zawsze; zly klucz/token -> 401", async () => {
    expect((await ticket({}, "68FE71E43B95")).status).toBe(401); // urzadzenie bez tokenu (tryb przejsciowy)
    expect((await ticket({ "x-device-token": "zly" })).status).toBe(401);
    expect((await ticket({ "x-api-key": "zly" })).status).toBe(401);
  });

  it("brak FW_TICKET_SECRET -> 503", async () => {
    process.env.FW_TICKET_SECRET = "za-krotki";
    expect((await ticket()).status).toBe(503);
  });
});

describe("GET /api/app/firmware/v<X.Y.Z>.bin?t=", () => {
  it("caly plik: ETag = sha256, Accept-Ranges, no-store", async () => {
    const t = await ticket();
    const r = await download(pathOf(t.body.url));
    expect(r.status).toBe(200);
    expect(r.buf.equals(STABLE_BIN)).toBe(true);
    expect(r.headers.get("etag")).toBe(`"${sha(STABLE_BIN)}"`);
    expect(r.headers.get("accept-ranges")).toBe("bytes");
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.get("content-type")).toBe("application/octet-stream");
    expect(r.headers.get("x-fw-size")).toBe(String(STABLE_BIN.length));
  });

  it("Range -> 206 z Content-Range; poza plikiem -> 416; If-Range inny -> 200", async () => {
    const url = pathOf((await ticket()).body.url);
    const p = await download(url, { range: "bytes=1000-1999" });
    expect(p.status).toBe(206);
    expect(p.headers.get("content-range")).toBe(`bytes 1000-1999/${STABLE_BIN.length}`);
    expect(p.buf.equals(STABLE_BIN.subarray(1000, 2000))).toBe(true);

    const tail = await download(url, { range: "bytes=4990-" });
    expect(tail.status).toBe(206);
    expect(tail.buf.equals(STABLE_BIN.subarray(4990))).toBe(true);

    const bad = await download(url, { range: `bytes=${STABLE_BIN.length}-` });
    expect(bad.status).toBe(416);
    expect(bad.headers.get("content-range")).toBe(`bytes */${STABLE_BIN.length}`);

    const ok = await download(url, { range: "bytes=10-19", "if-range": `"${sha(STABLE_BIN)}"` });
    expect(ok.status).toBe(206);
    const stale = await download(url, { range: "bytes=10-19", "if-range": '"inny"' });
    expect(stale.status).toBe(200);
    expect(stale.buf.length).toBe(STABLE_BIN.length);
  });

  it("HEAD bez tresci", async () => {
    const url = pathOf((await ticket()).body.url);
    const res = await fileHEAD(fileReq(url, {}, "HEAD"), { params: Promise.resolve({ file: "v3.0.0.bin" }) });
    expect(res.status).toBe(200);
    expect(res.headers.get("etag")).toBe(`"${sha(STABLE_BIN)}"`);
    expect((await res.arrayBuffer()).byteLength).toBe(0);
  });

  it("zly bilet / inna wersja / wygasly / path traversal -> 403 albo 404", async () => {
    const t = new URL((await ticket()).body.url).searchParams.get("t")!;
    expect((await download(`/api/app/firmware/v3.0.0.bin?t=xyz`)).status).toBe(403);
    expect((await download(`/api/app/firmware/v3.0.0.bin`)).status).toBe(403);
    expect((await download(`/api/app/firmware/v3.1.0.bin?t=${t}`)).status).toBe(403);
    const expired = signTicket({ d: DEV, v: "3.0.0", e: Math.floor(Date.now() / 1000) - 1 }, Buffer.from(SECRET));
    expect((await download(`/api/app/firmware/v3.0.0.bin?t=${expired}`)).status).toBe(403);
    const trav = await fileGET(fileReq(`/api/app/firmware/x?t=${t}`), { params: Promise.resolve({ file: "v../../etc.bin" }) });
    expect(trav.status).toBe(404);
  });

  it("limit: 10 nowych pobran na bilet / dobe; wznowienia (Range > 0) dalej dzialaja", async () => {
    const url = `/api/app/firmware/v3.0.0.bin?t=${freshTicket()}`;
    for (let i = 0; i < 10; i++) expect((await download(url, { "x-real-ip": `203.0.113.${i}` })).status).toBe(200);
    expect((await download(url)).status).toBe(429);
    expect((await download(url, { range: "bytes=0-99" })).status).toBe(429);
    expect((await download(url, { range: "bytes=100-199" })).status).toBe(206);
  });
});

describe("GET /api/app/firmware/auth (auth_request edge-nginx)", () => {
  async function auth(q: string, h: Record<string, string> = {}) {
    return authGET(fileReq(`/api/app/firmware/auth?${q}`, h));
  }
  it("200 + X-Fw-Sha256/X-Fw-Size dla poprawnego biletu", async () => {
    const t = new URL((await ticket({ "x-fw-version": "2.4.2" })).body.url).searchParams.get("t")!;
    const r = await auth(`v=3.0.0&t=${encodeURIComponent(t)}`);
    expect(r.status).toBe(200);
    expect(r.headers.get("x-fw-sha256")).toBe(sha(STABLE_BIN));
    expect(r.headers.get("x-fw-size")).toBe(String(STABLE_BIN.length));
  });
  it("odmowa = 403 z X-Fw-Deny (nginx rozumie tylko 2xx/401/403)", async () => {
    const r = await auth("v=3.0.0&t=zly");
    expect(r.status).toBe(403);
    expect(r.headers.get("x-fw-deny")).toBe("ticket");
    const t = new URL((await ticket({ "x-fw-version": "2.4.3" })).body.url).searchParams.get("t")!;
    expect((await auth(`v=3.1.0&t=${t}`)).headers.get("x-fw-deny")).toBe("ticket");
    process.env.FW_TICKET_SECRET = "";
    expect((await auth(`v=3.0.0&t=${t}`)).headers.get("x-fw-deny")).toBe("unavailable");
  });
  it("limit per bilet -> X-Fw-Deny: rate", async () => {
    const t = freshTicket();
    for (let i = 0; i < 10; i++) expect((await auth(`v=3.0.0&t=${t}`)).status).toBe(200);
    const r = await auth(`v=3.0.0&t=${t}`);
    expect(r.status).toBe(403);
    expect(r.headers.get("x-fw-deny")).toBe("rate");
    expect((await auth(`v=3.0.0&t=${t}`, { range: "bytes=500-" })).status).toBe(200);
  });
});
