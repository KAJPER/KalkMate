// Kalkulatory przypisane do konta klienta — wspolne dla panelu www
// (/api/user/devices) i aplikacji mobilnej (/api/mobile/devices).

import { createHash, timingSafeEqual } from "crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { grantBoxTokens } from "@/lib/boxLicense";
import { claimDeviceForAccount, ensureDeviceSwitchColumns } from "@/lib/deviceSwitch";
import { ensureOtaChannelColumn } from "@/lib/firmwareChannels";
import { DEVICE_SWITCH_LOCKED, deviceSwitchLockedText } from "@/lib/deviceSwitchText";

// K11: przegladarka NIGDY nie dostaje deviceToken (sekret urzadzenia),
// unlockCode (kod AI) ani lastIp — tylko pola potrzebne w panelu.
export const DEVICE_PUBLIC_SELECT = {
  id: true,
  deviceId: true,
  userId: true,
  licenseCode: true,
  firstSeen: true,
  lastSeen: true,
  requestCount: true,
  firmwareVersion: true,
} as const;

const PAIR_LOCK_THRESHOLD = 5;
const PAIR_LOCK_MS = 15 * 60 * 1000;
// Kod fabryczny z firmware (settings_screen.h). Znaja go wszyscy, wiec nie
// moze sluzyc za dowod posiadania urzadzenia.
const DEFAULT_UNLOCK_CODE = "1111";
// Jedna odpowiedz dla: brak urzadzenia / zly kod / sparowane z innym kontem
// — inaczej endpoint zdradza, ktore Device ID istnieja i ktore sa wolne.
const PAIR_GENERIC_ERROR =
  "Nieprawidlowe urzadzenie lub kod (albo urzadzenie jest juz sparowane z innym kontem).";

function codesEqual(a: string, b: string): boolean {
  const x = createHash("sha256").update(a).digest();
  const y = createHash("sha256").update(b).digest();
  return timingSafeEqual(x, y);
}

export type DeviceResult<T = unknown> =
  | ({ ok: true } & T)
  | { ok: false; status: number; error: string; code?: string; availableAt?: string };

export const DEVICE_NAME_MAX = 24;

/** Nazwa i kanal OTA (kolumny poza Prisma schema) dolaczone do listy urzadzen. */
export async function withDeviceNames<T extends { deviceId: string }>(devices: T[]) {
  if (!devices.length) return [];
  await Promise.all([ensureDeviceSwitchColumns(), ensureOtaChannelColumn()]);
  const rows = await prisma.$queryRaw<{ deviceId: string; nickname: string | null; otaChannel: string | null }[]>`
    SELECT "deviceId", "nickname", "otaChannel" FROM "Device"
    WHERE "deviceId" IN (${Prisma.join(devices.map((d) => d.deviceId))})`;
  const extra = new Map(rows.map((r) => [r.deviceId, r]));
  return devices.map((d) => ({
    ...d,
    name: extra.get(d.deviceId)?.nickname || null,
    beta: extra.get(d.deviceId)?.otaChannel === "beta",
  }));
}

/** Nazwa kalkulatora widoczna w panelu; pusta = z powrotem domyslna. */
export async function renameUserDevice(
  userId: string,
  rawDeviceId: unknown,
  rawName: unknown,
): Promise<DeviceResult<{ name: string | null }>> {
  if (typeof rawName !== "string") return { ok: false, status: 400, error: "Nieprawidlowa nazwa" };
  const name = rawName.replace(/[\p{C}\s]+/gu, " ").trim();
  if ([...name].length > DEVICE_NAME_MAX) {
    return { ok: false, status: 400, error: `Nazwa moze miec najwyzej ${DEVICE_NAME_MAX} znaki` };
  }
  const deviceId = String(rawDeviceId || "").trim().toUpperCase();
  await ensureDeviceSwitchColumns();
  // Tylko formalnie sparowane z tym kontem (warunek w UPDATE, bez wyscigu z odpieciem).
  const changed = await prisma.$executeRaw`
    UPDATE "Device" SET "nickname" = ${name || null} WHERE "deviceId" = ${deviceId} AND "userId" = ${userId}`;
  return changed === 1 ? { ok: true, name: name || null } : { ok: false, status: 404, error: "Nie znaleziono" };
}

// Lista sparowanych urzadzen + licencja konta.
export async function listUserDevices(userId: string) {
  const devices = await prisma.device.findMany({
    where: { userId },
    orderBy: { lastSeen: "desc" },
    select: DEVICE_PUBLIC_SELECT,
  });
  const license = await prisma.license.findFirst({ where: { claimedByUserId: userId } });
  // Model tokenowy (2026-10): licencja nie wygasa — to jednorazowe
  // doladowanie tokenow. "active" = aktywowana na tym koncie.
  return {
    devices: await withDeviceNames(devices),
    license: license ? { code: license.code, activatedAt: license.usedAt, status: "active" as const } : null,
  };
}

// Parowanie kalkulatora z kontem kodem AI (Device ID + kod odblokowania).
// `ip` — do limitu prob per IP. `tokensGranted` — tokeny z pudelka dodane teraz
// (0 = brak powiazanej licencji, juz odebrane albo blad; lib/boxLicense.ts).
export async function pairUserDevice(
  userId: string,
  rawDeviceId: unknown,
  rawUnlockCode: unknown,
  ip: string,
): Promise<DeviceResult<{ device: unknown; action: "paired"; tokensGranted: number; tokenBalance?: number }>> {
  const deviceId = String(rawDeviceId || "").trim().toUpperCase();
  const unlockCode = String(rawUnlockCode || "").trim();
  if (!deviceId || deviceId.length < 6 || deviceId.length > 64) {
    return { ok: false, status: 400, error: "Nieprawidlowy Device ID" };
  }
  if (!unlockCode || unlockCode.length > 16) {
    return {
      ok: false,
      status: 400,
      error: "Wpisz kod odblokowania (Ustawienia -> Bezpieczenstwo -> Kod AI w kalkulatorze)",
    };
  }

  // Audyt 2026-10-16: Device ID to MAC (sekwencyjny), a kod AI ma kilka cyfr —
  // bez limitow per konto/IP mozna bylo przechodzic po kolejnych urzadzeniach.
  const rlUser = rateLimit(`pair-user:${userId}`, 10, 60 * 60_000);
  const rlIp = rateLimit(`pair-ip:${ip}`, 10, 60 * 60_000);
  if (!rlUser.ok || !rlIp.ok) {
    const waitMs = Math.max(rlUser.ok ? 0 : rlUser.resetMs, rlIp.ok ? 0 : rlIp.resetMs);
    return {
      ok: false,
      status: 429,
      error: `Za duzo prob parowania. Sprobuj ponownie za ${Math.max(1, Math.ceil(waitMs / 60_000))} min.`,
    };
  }

  // Anty brute-force: unlockCode + failedPairs + lockedUntil (raw SQL, kolumn
  // nie ma w Prisma schemie).
  const rows = await prisma.$queryRaw<
    { id: string; userId: string | null; unlockCode: string | null; lockedUntil: string | null }[]
  >`
    SELECT "id", "userId", "unlockCode", "lockedUntil"
    FROM "Device" WHERE "deviceId" = ${deviceId} LIMIT 1
  `;
  const row = rows?.[0];
  if (!row) return { ok: false, status: 403, error: PAIR_GENERIC_ERROR };

  // Czy device jest zablokowany po 5 nieudanych probach?
  if (row.lockedUntil) {
    const lockedUntilTs = new Date(row.lockedUntil).getTime();
    if (lockedUntilTs > Date.now()) {
      const minsLeft = Math.ceil((lockedUntilTs - Date.now()) / 60_000);
      return { ok: false, status: 429, error: `Za duzo nieudanych prob. Sprobuj ponownie za ${minsLeft} min.` };
    }
  }

  // Sparowane z innym kontem — odmowa PRZED porownaniem kodu (bez wyroczni
  // "kod dobry, ale urzadzenie zajete") i z ta sama odpowiedzia co zly kod.
  if (row.userId && row.userId !== userId) {
    return { ok: false, status: 403, error: PAIR_GENERIC_ERROR };
  }

  const storedUnlock = row.unlockCode || null;
  if (!storedUnlock) {
    return {
      ok: false,
      status: 400,
      error: "Brak zapisanego kodu odblokowania. Zaktualizuj firmware kalkulatora i polacz z WiFi.",
    };
  }

  if (!codesEqual(storedUnlock, unlockCode)) {
    // Licznik ATOMOWO w bazie (wczesniej odczyt + zapis -> rownolegle proby
    // nie zwiekszaly licznika). Przy 5. nieudanej probie blokada na 15 min.
    const nowIso = new Date().toISOString();
    const lockedUntil = new Date(Date.now() + PAIR_LOCK_MS).toISOString();
    await prisma.$executeRaw`
      UPDATE "Device"
      SET "failedPairs" = COALESCE("failedPairs", 0) + 1,
          "lockedUntil" = CASE WHEN COALESCE("failedPairs", 0) + 1 >= ${PAIR_LOCK_THRESHOLD}
                               THEN ${lockedUntil} ELSE "lockedUntil" END
      WHERE "id" = ${row.id}
    `;
    const after = await prisma.$queryRaw<{ failedPairs: number | bigint | null; lockedUntil: string | null }[]>`
      SELECT "failedPairs", "lockedUntil" FROM "Device" WHERE "id" = ${row.id} LIMIT 1
    `;
    const fails = Number(after?.[0]?.failedPairs ?? 0);
    const lockedNow = after?.[0]?.lockedUntil && after[0].lockedUntil > nowIso;
    if (fails >= PAIR_LOCK_THRESHOLD || lockedNow) {
      // Po blokadzie licznik od zera (kolejna seria = kolejna blokada).
      await prisma.$executeRaw`UPDATE "Device" SET "failedPairs" = 0 WHERE "id" = ${row.id}`;
      console.warn(`[devices/pair] lockout deviceId=${deviceId} user=${userId}`);
      return {
        ok: false,
        status: 429,
        error: "Za duzo nieudanych prob. Parowanie tego urzadzenia zablokowane na 15 minut.",
      };
    }
    return { ok: false, status: 403, error: PAIR_GENERIC_ERROR };
  }

  // Juz sparowane z tym kontem — nic do zrobienia.
  if (row.userId === userId) {
    await prisma.$executeRaw`UPDATE "Device" SET "failedPairs" = 0, "lockedUntil" = NULL WHERE "id" = ${row.id}`;
    const device = await prisma.device.findUnique({ where: { id: row.id }, select: DEVICE_PUBLIC_SELECT });
    // Ponowna proba po ewentualnym bledzie przyznania; odebranych nie powtarza.
    return { ok: true, device, action: "paired", ...(await grantBoxTokens(userId, deviceId)) };
  }

  // Kod fabryczny = kazdy zna "kod" — parowanie tylko po ustawieniu wlasnego.
  // Kalkulator zglasza nowy kod przy otwarciu ekranu Konto / Device ID + QR
  // (accountRegister w firmware), wiec swieze urzadzenie da sie sparowac.
  if (storedUnlock === DEFAULT_UNLOCK_CODE) {
    return {
      ok: false,
      status: 400,
      code: "default_unlock_code",
      error:
        "Zmien kod AI na urzadzeniu (Ustawienia -> Bezpieczenstwo -> Kod AI) przed sparowaniem. Potem otworz na kalkulatorze Ustawienia -> WiFi i konto -> Status konta (polaczony z WiFi), zeby zglosil nowy kod, i sprobuj ponownie.",
    };
  }

  // Sukces — sparuj ATOMOWO (tylko jesli nadal wolne) i wyczysc licznik.
  // Zmiana konta najwyzej raz na 30 dni (lib/deviceSwitch.ts) — o blokadzie
  // mowimy dopiero tutaj, czyli po poprawnym kodzie.
  const claim = await claimDeviceForAccount(row.id, userId);
  if (!claim.ok) {
    if (claim.reason !== "locked") return { ok: false, status: 403, error: PAIR_GENERIC_ERROR };
    return {
      ok: false,
      status: 409,
      code: DEVICE_SWITCH_LOCKED,
      availableAt: claim.until,
      error: deviceSwitchLockedText("pl", claim.until, "Europe/Warsaw"),
    };
  }
  const updated = await prisma.device.findUnique({ where: { id: row.id }, select: DEVICE_PUBLIC_SELECT });
  return { ok: true, device: updated, action: "paired", ...(await grantBoxTokens(userId, deviceId)) };
}

// Wlasciciel urzadzenia: bezposrednio przez Device.userId, albo posrednio przez
// licencje (Device.licenseCode pasuje do licencji aktualnie zaclaimowanej przez
// usera) — to drugie pokrywa device'y wyswietlane w panelu przez fallback po
// licenseCode (urzadzenie rozwiazywalo na licencji usera, ale nie bylo
// formalnie sparowane).
export async function findOwnedDevice(userId: string, rawDeviceId: unknown) {
  const deviceId = String(rawDeviceId || "").trim().toUpperCase();
  if (!deviceId) return null;
  const device = await prisma.device.findUnique({
    where: { deviceId },
    select: { id: true, userId: true, licenseCode: true },
  });
  if (!device) return null;
  let owned = device.userId === userId;
  if (!owned && device.licenseCode) {
    const license = await prisma.license.findFirst({ where: { claimedByUserId: userId, code: device.licenseCode } });
    if (license) owned = true;
  }
  return owned ? device : null;
}

// Odpiecie urzadzenia od konta.
export async function unpairUserDevice(userId: string, rawDeviceId: unknown): Promise<DeviceResult> {
  if (!String(rawDeviceId || "").trim()) return { ok: false, status: 400, error: "Brak deviceId" };
  const device = await findOwnedDevice(userId, rawDeviceId);
  if (!device) return { ok: false, status: 404, error: "Nie znaleziono" };
  await prisma.device.update({
    where: { id: device.id },
    data: { userId: null, licenseCode: null },
    select: { id: true },
  });
  return { ok: true };
}
