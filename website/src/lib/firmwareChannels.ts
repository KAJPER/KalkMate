// Kanaly aktualizacji OTA: "stable" (env FIRMWARE_LATEST_VERSION, jak dotad)
// i "beta" (wersja wybrana w panelu admina, tabela FirmwareChannel).
//
// Wersja beta to ZWYKLE X.Y.Z wyzsze od stabilnej (bez sufiksow "-beta"):
// pobieranie (edge-nginx + download/[version]) akceptuje tylko \d+.\d+.\d+,
// a plik v<X.Y.Z>.bin + .sig lezy w tym samym firmware-private co stabilne.
//
// Urzadzenie wybiera kanal w Ustawieniach (nowy firmware wysyla w checku
// ?channel=stable|beta i naglowek x-fw-channel). Stary firmware nie wysyla
// nic = stable. Kanal zapisujemy w Device.otaChannel (NULL = stable).
//
// Tabela poza Prisma (raw SQL, tworzona leniwie — jak Coupon). updatedAt w ms
// jako BIGINT.

import { readdir, stat, access } from "fs/promises";
import path from "path";
import { prisma } from "@/lib/db";

export type OtaChannel = "stable" | "beta";

export function firmwareDir(): string {
  return process.env.CALCULATOR_FIRMWARE_DIR || path.join(process.cwd(), "..", "firmware-private");
}

// === Wersje X.Y.Z ===

const STRICT_RE = /^(\d{1,4})\.(\d{1,4})\.(\d{1,4})$/;

export function isStrictVersion(v: unknown): v is string {
  return typeof v === "string" && STRICT_RE.test(v);
}

function parseStrict(v: string | null | undefined): [number, number, number] | null {
  const m = STRICT_RE.exec((v || "").trim().replace(/^v/, ""));
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

// <0 gdy a < b. Niepoprawna wersja = najstarsza.
export function compareVersions(a: string | null | undefined, b: string | null | undefined): number {
  const pa = parseStrict(a);
  const pb = parseStrict(b);
  if (!pa && !pb) return 0;
  if (!pa) return -1;
  if (!pb) return 1;
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
  return 0;
}

// Kanal z query (?channel=) albo naglowka x-fw-channel. Inne wartosci = stable.
// explicit=false gdy klient nic nie przyslal (stary firmware) — wtedy NIE
// nadpisujemy zapisanego kanalu (patrz check route).
export function parseChannel(query: string | null, header: string | null): { channel: OtaChannel; explicit: boolean } {
  const raw = (query ?? header ?? "").trim().toLowerCase();
  if (!raw) return { channel: "stable", explicit: false };
  return { channel: raw === "beta" ? "beta" : "stable", explicit: true };
}

// === Stabilna (env) ===

export interface StableRelease {
  version: string;
  notes: string;
}

export function getStableRelease(): StableRelease {
  return {
    version: (process.env.FIRMWARE_LATEST_VERSION || "0.1.0").trim(),
    notes: process.env.FIRMWARE_LATEST_NOTES || "",
  };
}

// === Beta (tabela) ===

let _ready = false;
export async function ensureFirmwareChannelTable(): Promise<void> {
  if (_ready) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "FirmwareChannel" (
      "channel"   TEXT PRIMARY KEY,
      "version"   TEXT NOT NULL,
      "notes"     TEXT NOT NULL DEFAULT '',
      "updatedAt" BIGINT NOT NULL
    )`);
  _ready = true;
}

export interface BetaRelease {
  version: string;
  notes: string;
  updatedAt: number;
}

export async function getBetaRelease(): Promise<BetaRelease | null> {
  await ensureFirmwareChannelTable();
  const rows = await prisma.$queryRaw<{ version: string; notes: string | null; updatedAt: bigint | number }[]>`
    SELECT "version", "notes", "updatedAt" FROM "FirmwareChannel" WHERE "channel" = 'beta' LIMIT 1`;
  const r = rows[0];
  if (!r) return null;
  return { version: r.version, notes: r.notes ?? "", updatedAt: Number(r.updatedAt) };
}

export async function setBetaRelease(version: string, notes: string): Promise<BetaRelease> {
  await ensureFirmwareChannelTable();
  const now = Date.now();
  await prisma.$executeRaw`
    INSERT INTO "FirmwareChannel" ("channel", "version", "notes", "updatedAt")
    VALUES ('beta', ${version}, ${notes}, ${now})
    ON CONFLICT("channel") DO UPDATE SET
      "version" = excluded."version", "notes" = excluded."notes", "updatedAt" = excluded."updatedAt"`;
  return { version, notes, updatedAt: now };
}

export async function clearBeta(): Promise<boolean> {
  await ensureFirmwareChannelTable();
  const n = await prisma.$executeRaw`DELETE FROM "FirmwareChannel" WHERE "channel" = 'beta'`;
  return Number(n) > 0;
}

// === Pliki w firmware-private ===

export interface FirmwareBuild {
  version: string;
  size: number;   // bajty .bin
  hasSig: boolean;
  mtime: number;  // ms
}

async function exists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

export function binPath(version: string): string {
  return path.join(firmwareDir(), `v${version}.bin`);
}

export async function hasBuild(version: string): Promise<boolean> {
  return isStrictVersion(version) && exists(binPath(version));
}

// Pliki v<X.Y.Z>.bin w FIRMWARE_DIR, od najnowszej wersji.
export async function listAvailableBuilds(): Promise<FirmwareBuild[]> {
  const dir = firmwareDir();
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return [];
  }
  const set = new Set(names);
  const out: FirmwareBuild[] = [];
  for (const name of names) {
    const m = /^v(\d{1,4}\.\d{1,4}\.\d{1,4})\.bin$/.exec(name);
    if (!m) continue;
    try {
      const st = await stat(path.join(dir, name));
      if (!st.isFile()) continue;
      out.push({ version: m[1], size: st.size, hasSig: set.has(`v${m[1]}.sig`), mtime: st.mtimeMs });
    } catch {
      // plik zniknal w miedzyczasie
    }
  }
  return out.sort((a, b) => compareVersions(b.version, a.version));
}

// === Wybor wersji dla checku ===

export interface ResolvedRelease {
  channel: OtaChannel; // kanal faktycznie zwroconej wersji
  version: string;
  notes: string;
}

// Beta tylko gdy ustawiona, wyzsza od stabilnej i jej .bin istnieje — inaczej stabilna.
export async function resolveRelease(channel: OtaChannel): Promise<ResolvedRelease> {
  const stable = getStableRelease();
  if (channel === "beta") {
    try {
      const beta = await getBetaRelease();
      if (beta && compareVersions(beta.version, stable.version) > 0 && (await hasBuild(beta.version))) {
        return { channel: "beta", version: beta.version, notes: beta.notes };
      }
    } catch (e) {
      console.error("[firmwareChannels] beta lookup fail:", e);
    }
  }
  return { channel: "stable", version: stable.version, notes: stable.notes };
}

// === Publikacja bety (panel admina) ===

export async function publishBeta(
  versionRaw: unknown,
  notesRaw: unknown,
): Promise<{ ok: true; beta: BetaRelease } | { ok: false; error: string }> {
  const version = typeof versionRaw === "string" ? versionRaw.trim().replace(/^v/, "") : "";
  if (!isStrictVersion(version)) return { ok: false, error: "Wersja w formacie X.Y.Z (np. 2.2.0)." };
  const notes = typeof notesRaw === "string" ? notesRaw.trim().slice(0, 2000) : "";
  const stable = getStableRelease().version;
  if (compareVersions(version, stable) <= 0) {
    return { ok: false, error: `Beta musi być wyższa niż wersja stabilna (${stable}).` };
  }
  const dir = firmwareDir();
  if (!(await exists(path.join(dir, `v${version}.bin`)))) {
    return { ok: false, error: `Brak pliku v${version}.bin na serwerze.` };
  }
  if (!(await exists(path.join(dir, `v${version}.sig`)))) {
    return { ok: false, error: `Brak podpisu v${version}.sig — firmware odrzuci niepodpisaną binarkę.` };
  }
  return { ok: true, beta: await setBetaRelease(version, notes) };
}

// === Urzadzenia na becie ===

let _colReady = false;
export async function ensureOtaChannelColumn(): Promise<void> {
  if (_colReady) return;
  const cols = await prisma.$queryRawUnsafe<{ name: string }[]>(`PRAGMA table_info("Device")`);
  if (cols.length && !cols.some((c) => c.name === "otaChannel")) {
    await prisma.$executeRawUnsafe(`ALTER TABLE "Device" ADD COLUMN "otaChannel" TEXT`).catch(() => {});
  }
  _colReady = true;
}

export interface BetaDevice {
  deviceId: string;
  firmwareVersion: string | null;
  lastSeen: number | null;
}

function toMs(v: Date | string | number | bigint | null | undefined): number | null {
  if (v == null) return null;
  const t = v instanceof Date ? v.getTime() : typeof v === "bigint" ? Number(v) : new Date(v as string | number).getTime();
  return Number.isFinite(t) ? t : null;
}

export async function betaDevices(limit = 50): Promise<{ count: number; devices: BetaDevice[] }> {
  await ensureOtaChannelColumn();
  const cnt = await prisma.$queryRaw<{ n: bigint | number }[]>`
    SELECT COUNT(*) AS n FROM "Device" WHERE "otaChannel" = 'beta'`;
  const rows = await prisma.$queryRaw<{ deviceId: string; firmwareVersion: string | null; lastSeen: Date | string | number | bigint | null }[]>`
    SELECT "deviceId", "firmwareVersion", "lastSeen" FROM "Device"
    WHERE "otaChannel" = 'beta' ORDER BY "lastSeen" DESC LIMIT ${limit}`;
  return {
    count: Number(cnt[0]?.n ?? 0),
    devices: rows.map((r) => ({ deviceId: r.deviceId, firmwareVersion: r.firmwareVersion, lastSeen: toMs(r.lastSeen) })),
  };
}
