import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as checkGET } from "@/app/api/device/firmware/check/route";
import { GET as changelogGET } from "@/app/api/firmware/changelog/route";
import {
  betaDevices, clearBeta, compareVersions, getBetaRelease, listAvailableBuilds, parseChannel, publishBeta, setBetaRelease,
} from "@/lib/firmwareChannels";
import { isOutdated } from "@/lib/fwUpdateNotice";
import { prisma } from "./helpers/db";

const KEY = "test-device-key";
let dir: string;

function put(name: string, content = "x") {
  fs.writeFileSync(path.join(dir, name), content);
}

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "kalkmate-fw-"));
  process.env.CALCULATOR_FIRMWARE_DIR = dir;
  process.env.CALCULATOR_API_KEY = KEY;
  process.env.FIRMWARE_LATEST_VERSION = "2.1.8";
  process.env.FIRMWARE_LATEST_NOTES = "stabilna";
  put("v2.1.8.bin", "stable-bin");
  put("v2.1.8.sig", "SIGSTABLE");
  put("v2.2.0.bin", "beta-bin-longer");
  put("v2.2.0.sig", "SIGBETA");
  put("v2.3.0.bin", "nosig");
  put("v2.0.0.bin", "old");
  put("v2.0.0.sig", "old");
  put("releases.json", JSON.stringify({
    latest: "2.2.0",
    releases: [
      { v: "2.2.0", date: "2026-12-20", notes: "beta", beta: true },
      { v: "2.1.8", date: "2026-12-01", notes: "stabilna" },
    ],
  }));
});

beforeEach(async () => {
  await clearBeta();
});

async function check(q: Record<string, string> = {}, headers: Record<string, string> = {}) {
  const qs = new URLSearchParams(q).toString();
  const req = new NextRequest(`http://localhost/api/device/firmware/check${qs ? `?${qs}` : ""}`, {
    headers: { "x-api-key": KEY, "x-fw-version": q.current ?? "2.1.8", ...headers },
  });
  const res = await checkGET(req);
  return { status: res.status, body: await res.json() };
}

const b64 = (s: string) => Buffer.from(s).toString("base64");

describe("helpers", () => {
  it("compareVersions / parseChannel", () => {
    expect(compareVersions("2.2.0", "2.1.8")).toBeGreaterThan(0);
    expect(compareVersions("2.1.10", "2.1.9")).toBeGreaterThan(0);
    expect(compareVersions("2.1.8", "2.1.8")).toBe(0);
    expect(compareVersions("bad", "2.1.8")).toBeLessThan(0);
    expect(parseChannel("beta", null)).toEqual({ channel: "beta", explicit: true });
    expect(parseChannel(null, "BETA")).toEqual({ channel: "beta", explicit: true });
    expect(parseChannel("nightly", null)).toEqual({ channel: "stable", explicit: true });
    expect(parseChannel(null, null)).toEqual({ channel: "stable", explicit: false });
  });

  it("listAvailableBuilds: newest first, sig flag and size", async () => {
    const builds = await listAvailableBuilds();
    expect(builds.map((b) => b.version)).toEqual(["2.3.0", "2.2.0", "2.1.8", "2.0.0"]);
    const beta = builds.find((b) => b.version === "2.2.0")!;
    expect(beta).toMatchObject({ hasSig: true, size: "beta-bin-longer".length });
    expect(builds.find((b) => b.version === "2.3.0")!.hasSig).toBe(false);
  });
});

describe("check route — kanaly", () => {
  it("stable (stary firmware bez kanalu): odpowiedz jak dotad + channel=stable", async () => {
    const { status, body } = await check({ current: "2.1.0" });
    expect(status).toBe(200);
    expect(body).toMatchObject({ ok: true, version: "2.1.8", notes: "stabilna", sig: b64("SIGSTABLE"), current: "2.1.0", channel: "stable" });
    expect(body.url).toMatch(/\/api\/device\/firmware\/download\/2\.1\.8$/);
    expect(body.downgrade).toBeUndefined();
  });

  it("beta ustawiona: kanal beta dostaje bete, stable — stabilna", async () => {
    await setBetaRelease("2.2.0", "nowosci beta");
    const beta = await check({ current: "2.1.8", channel: "beta" });
    expect(beta.body).toMatchObject({ version: "2.2.0", notes: "nowosci beta", sig: b64("SIGBETA"), channel: "beta" });
    expect(beta.body.url).toMatch(/\/download\/2\.2\.0$/);
    const viaHeader = await check({ current: "2.1.8" }, { "x-fw-channel": "beta" });
    expect(viaHeader.body.version).toBe("2.2.0");
    const stable = await check({ current: "2.1.8", channel: "stable" });
    expect(stable.body).toMatchObject({ version: "2.1.8", channel: "stable" });
  });

  it("kanal beta bez ustawionej bety -> stabilna", async () => {
    const { body } = await check({ current: "2.1.8", channel: "beta" });
    expect(body).toMatchObject({ version: "2.1.8", channel: "stable" });
  });

  it("beta nizsza/rowna stabilnej -> stabilna", async () => {
    await setBetaRelease("2.0.0", "stara");
    expect((await check({ channel: "beta" })).body).toMatchObject({ version: "2.1.8", channel: "stable" });
    await setBetaRelease("2.1.8", "ta sama");
    expect((await check({ channel: "beta" })).body).toMatchObject({ version: "2.1.8", channel: "stable" });
  });

  it("brak .bin bety -> stabilna", async () => {
    await setBetaRelease("2.9.9", "nie ma pliku");
    expect((await check({ channel: "beta" })).body).toMatchObject({ version: "2.1.8", channel: "stable" });
  });

  it("stable z current > stabilna -> downgrade: true", async () => {
    await setBetaRelease("2.2.0", "b");
    const { body } = await check({ current: "2.2.0", channel: "stable" });
    expect(body).toMatchObject({ version: "2.1.8", channel: "stable", downgrade: true });
    // current == stabilna -> bez flagi
    expect((await check({ current: "2.1.8", channel: "stable" })).body.downgrade).toBeUndefined();
    // beta: urzadzenie na becie dostaje bete, bez flagi
    expect((await check({ current: "2.2.0", channel: "beta" })).body.downgrade).toBeUndefined();
  });

  it("bez x-api-key -> 401", async () => {
    const res = await checkGET(new NextRequest("http://localhost/api/device/firmware/check?channel=beta"));
    expect(res.status).toBe(401);
  });
});

describe("otaChannel urzadzenia", () => {
  it("zapisywany przy jawnym kanale, nienadpisywany przez check bez kanalu", async () => {
    const deviceId = "A1B2C3D4E5F6";
    await prisma.device.create({ data: { deviceId } });
    const read = async () =>
      (await prisma.$queryRaw<{ otaChannel: string | null; firmwareVersion: string | null }[]>`
        SELECT "otaChannel", "firmwareVersion" FROM "Device" WHERE "deviceId" = ${deviceId}`)[0];

    await check({ current: "2.2.0", channel: "beta" }, { "x-device-id": deviceId });
    await vi.waitFor(async () => expect(await read()).toEqual({ otaChannel: "beta", firmwareVersion: "2.2.0" }));

    const bd = await betaDevices();
    expect(bd.count).toBe(1);
    expect(bd.devices[0]).toMatchObject({ deviceId, firmwareVersion: "2.2.0" });

    // check bez kanalu (np. auth_request nginx) — kanal zostaje
    await check({ current: "2.2.0" }, { "x-device-id": deviceId });
    await new Promise((r) => setTimeout(r, 100));
    expect((await read())!.otaChannel).toBe("beta");

    await check({ current: "2.2.0", channel: "stable" }, { "x-device-id": deviceId });
    await vi.waitFor(async () => expect((await read())!.otaChannel).toBe("stable"));
    expect((await betaDevices()).count).toBe(0);
  });
});

describe("publishBeta (admin setBeta)", () => {
  it("walidacja: format, > stabilnej, .bin i .sig", async () => {
    expect(await publishBeta("2.2", "")).toMatchObject({ ok: false });
    expect(await publishBeta("2.2.0-beta", "")).toMatchObject({ ok: false });
    expect(await publishBeta("2.0.0", "")).toMatchObject({ ok: false, error: expect.stringContaining("wyższa") });
    expect(await publishBeta("2.1.8", "")).toMatchObject({ ok: false });
    expect(await publishBeta("2.9.9", "")).toMatchObject({ ok: false, error: expect.stringContaining(".bin") });
    expect(await publishBeta("2.3.0", "")).toMatchObject({ ok: false, error: expect.stringContaining(".sig") });
    expect(await getBetaRelease()).toBeNull();
  });

  it("poprawna beta zapisana, clearBeta ja usuwa", async () => {
    const r = await publishBeta("v2.2.0", "  test  ");
    expect(r).toMatchObject({ ok: true, beta: { version: "2.2.0", notes: "test" } });
    expect(await getBetaRelease()).toMatchObject({ version: "2.2.0", notes: "test" });
    // nadpisanie
    await setBetaRelease("2.2.0", "nowe");
    expect((await getBetaRelease())!.notes).toBe("nowe");
    expect(await clearBeta()).toBe(true);
    expect(await getBetaRelease()).toBeNull();
  });
});

describe("kampanie i changelog", () => {
  it("urzadzenie na becie (wyzsza wersja) nie jest nieaktualne", () => {
    expect(isOutdated("2.2.0", "2.1.8")).toBe(false);
  });

  it("changelog pomija wpisy beta i nie podaje bety jako latest", async () => {
    const body = await (await changelogGET()).json();
    expect(body.latest).toBe("2.1.8");
    expect(body.releases.map((r: { v: string }) => r.v)).toEqual(["2.1.8"]);
  });
});
