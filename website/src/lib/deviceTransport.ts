// Transport zadan kalkulatora: Wi-Fi albo "Internet przez telefon" (tunel TLS
// przez BLE i aplikacje mobilna KalkMate — docs/ble-protocol.md rozdz. 3 i 17.1).
//
// Firmware >= 3.0.0 dokleja do KAZDEGO zadania api/device/** naglowki:
//   x-transport: wifi|ble          (brak = Wi-Fi / stary firmware)
//   x-relay-app: <platforma>/<wersja aplikacji>, np. "ios/1.0.0" (tylko przy ble)
// Naglowki sa wylacznie informacyjne — NIE wplywaja na uwierzytelnienie
// (tunel jest przezroczysty, TLS konczy sie w kalkulatorze). Uzywamy ich do:
//  - statystyk (DeviceSolve.transport/relayApp, Device.lastTransport/
//    lastBleRelayAt/lastRelayApp, panel admina),
//  - limitow: ruch relay przychodzi z sieci komorkowych za CGNAT (wielu
//    uzytkownikow z jednego IP), wiec dla zadan z tokenem urzadzenia limit
//    liczymy per deviceId zamiast per IP (api/device/register; nowe
//    endpointy — notatki, bilet firmware — maja limity tylko per deviceId).
//
// Kolumny poza Prisma schema (raw SQL, jak Device.otaChannel) — dodawane
// idempotentnie przy starcie (dbInit.ts RAW_COLUMNS) i leniwie tutaj.

import { prisma } from "@/lib/db";

export type DeviceTransport = "wifi" | "ble";

export interface TransportInfo {
  transport: DeviceTransport | null; // null = brak / niepoprawny naglowek (= Wi-Fi)
  relayApp: string | null;           // tylko przy transport = "ble"
}

const RELAY_APP_RE = /^[A-Za-z0-9./_-]{1,32}$/;

// Nieznane / niepoprawne wartosci sa ignorowane (nigdy blad) — naglowki nie
// moga zepsuc zadania starego ani przyszlego firmware.
export function parseTransport(req: { headers: Headers }): TransportInfo {
  const raw = (req.headers.get("x-transport") || "").trim().toLowerCase();
  const transport: DeviceTransport | null = raw === "ble" ? "ble" : raw === "wifi" ? "wifi" : null;
  const appRaw = (req.headers.get("x-relay-app") || "").trim();
  const relayApp = transport === "ble" && RELAY_APP_RE.test(appRaw) ? appRaw : null;
  return { transport, relayApp };
}

export function isBleRelay(req: { headers: Headers }): boolean {
  return parseTransport(req).transport === "ble";
}

// === Kolumny ===

const DEVICE_COLS: [string, string][] = [
  ["lastTransport", "TEXT"],    // "wifi" | "ble" — ostatni zgloszony transport
  ["lastBleRelayAt", "BIGINT"], // ms — ostatnie zadanie przez telefon
  ["lastRelayApp", "TEXT"],     // np. "android/1.0.0"
];
const SOLVE_COLS: [string, string][] = [
  ["transport", "TEXT"], // "wifi" | "ble" | NULL (= Wi-Fi, stary firmware)
  ["relayApp", "TEXT"],
];

async function addMissing(table: string, cols: [string, string][]): Promise<void> {
  const existing = await prisma.$queryRawUnsafe<{ name: string }[]>(`PRAGMA table_info("${table}")`);
  if (!existing.length) return; // tabela nie istnieje (np. bardzo stara kopia bazy)
  const have = new Set(existing.map((c) => c.name));
  for (const [name, ddl] of cols) {
    if (have.has(name)) continue;
    await prisma.$executeRawUnsafe(`ALTER TABLE "${table}" ADD COLUMN "${name}" ${ddl}`).catch(() => {});
  }
}

let _colsReady = false;
export async function ensureTransportColumns(): Promise<void> {
  if (_colsReady) return;
  await addMissing("Device", DEVICE_COLS);
  await addMissing("DeviceSolve", SOLVE_COLS);
  _colsReady = true;
}

// Zapis "ostatniego transportu" urzadzenia. Wywolywane po udanym
// uwierzytelnieniu (register, solve, notatki, bilet firmware). Brak naglowka
// = nic nie zapisujemy (stary firmware nie nadpisuje wartosci).
export async function recordDeviceTransport(deviceId: string, t: TransportInfo, now = Date.now()): Promise<void> {
  if (!t.transport) return;
  await ensureTransportColumns();
  if (t.transport === "ble") {
    await prisma.$executeRaw`
      UPDATE "Device" SET "lastTransport" = 'ble', "lastBleRelayAt" = ${now}, "lastRelayApp" = ${t.relayApp}
      WHERE "deviceId" = ${deviceId}`;
  } else {
    await prisma.$executeRaw`UPDATE "Device" SET "lastTransport" = 'wifi' WHERE "deviceId" = ${deviceId}`;
  }
}

export async function recordSolveTransport(solveId: string, t: TransportInfo): Promise<void> {
  if (!t.transport) return;
  await ensureTransportColumns();
  await prisma.$executeRaw`
    UPDATE "DeviceSolve" SET "transport" = ${t.transport}, "relayApp" = ${t.relayApp} WHERE "id" = ${solveId}`;
}

// === Statystyki (panel admina) ===

export interface TransportShare {
  total: number;
  ble: number;
}

export interface BleRelayDevice {
  deviceId: string;
  userId: string | null;
  firmwareVersion: string | null;
  lastBleRelayAt: number;
  lastRelayApp: string | null;
  lastTransport: string | null;
}

export interface BleRelayStats {
  day: TransportShare;
  week: TransportShare;
  apps: { relayApp: string; count: number }[]; // rozwiazania przez telefon w ostatnim tygodniu wg aplikacji
  devices: BleRelayDevice[];                   // ostatnio przez telefon (od najnowszego)
  relayDevicesWeek: number;                    // urzadzenia z relay w ostatnim tygodniu
}

const n = (v: bigint | number | null | undefined) => Number(v ?? 0);

async function share(since: number): Promise<TransportShare> {
  const rows = await prisma.$queryRaw<{ total: bigint | number | null; ble: bigint | number | null }[]>`
    SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN "transport" = 'ble' THEN 1 ELSE 0 END), 0) AS ble
    FROM "DeviceSolve" WHERE "createdAt" >= ${since}`;
  return { total: n(rows[0]?.total), ble: n(rows[0]?.ble) };
}

export async function bleRelayStats(limit = 50, now = Date.now()): Promise<BleRelayStats> {
  await ensureTransportColumns();
  const DAY = 24 * 60 * 60_000;
  const weekAgo = now - 7 * DAY;
  const [day, week, apps, devices, cnt] = await Promise.all([
    share(now - DAY),
    share(weekAgo),
    prisma.$queryRaw<{ relayApp: string | null; count: bigint | number }[]>`
      SELECT "relayApp", COUNT(*) AS count FROM "DeviceSolve"
      WHERE "createdAt" >= ${weekAgo} AND "transport" = 'ble'
      GROUP BY "relayApp" ORDER BY count DESC LIMIT 20`,
    prisma.$queryRaw<{
      deviceId: string; userId: string | null; firmwareVersion: string | null;
      lastBleRelayAt: bigint | number; lastRelayApp: string | null; lastTransport: string | null;
    }[]>`
      SELECT "deviceId", "userId", "firmwareVersion", "lastBleRelayAt", "lastRelayApp", "lastTransport"
      FROM "Device" WHERE "lastBleRelayAt" IS NOT NULL
      ORDER BY "lastBleRelayAt" DESC LIMIT ${limit}`,
    prisma.$queryRaw<{ n: bigint | number }[]>`
      SELECT COUNT(*) AS n FROM "Device" WHERE "lastBleRelayAt" >= ${weekAgo}`,
  ]);
  return {
    day,
    week,
    apps: apps.map((a) => ({ relayApp: a.relayApp ?? "(nieznana)", count: n(a.count) })),
    devices: devices.map((d) => ({
      deviceId: d.deviceId,
      userId: d.userId,
      firmwareVersion: d.firmwareVersion,
      lastBleRelayAt: n(d.lastBleRelayAt),
      lastRelayApp: d.lastRelayApp,
      lastTransport: d.lastTransport,
    })),
    relayDevicesWeek: n(cnt[0]?.n),
  };
}
