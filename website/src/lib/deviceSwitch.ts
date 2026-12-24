// Blokada przerzucania kalkulatora miedzy kontami klientow.
//
// Zasada: kalkulator moze przejsc na INNE konto najwyzej raz na 30 dni.
// Pierwsze parowanie jest wolne, pierwsza zmiana konta — od razu, kolejna
// dopiero po 30 dniach od poprzedniej. Powrot na konto, na ktorym byl
// ostatnio, zawsze dozwolony i nie liczy sie jako zmiana. Sprawdzane przy
// parowaniu, nigdy przy odpinaniu (odpiecie, reset fabryczny i usuniecie konta
// niczego tu nie zeruja).
//
// Kolumny Device poza Prisma schema (raw SQL):
//   pairAccountId — ostatnie konto; NULL = nigdy nie sparowany;
//                   '' = tamto konto usunieto (nastepne liczy sie jako inne,
//                   a po usunietym koncie nie zostaje zaden identyfikator)
//   pairChangedAt — ISO ostatniej ZLICZONEJ zmiany konta (NULL = brak)
//   pairUnpairedAt — ISO, kiedy cron zauwazyl odpiecie (do retencji nizej)
//   nickname      — nazwa nadana w panelu przez pairAccountId; znika przy zmianie
//                   konta, zeby nastepny wlasciciel jej nie zobaczyl
//
// Retencja (polityka prywatnosci §5): purgeDeviceSwitchData w cronie.
//
// Kazdy zapis Device.userId innego niz NULL MUSI isc przez claimDeviceForAccount.

import { prisma } from "@/lib/db";

export const DEVICE_SWITCH_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;

let _ready: Promise<void> | null = null;

/** Kolumny + uzupelnienie istniejacych urzadzen. Idempotentne, raz na proces. */
export function ensureDeviceSwitchColumns(): Promise<void> {
  _ready ??= runEnsure().catch((e) => {
    _ready = null;
    throw e;
  });
  return _ready;
}

async function runEnsure(): Promise<void> {
  const columns = async () =>
    new Set((await prisma.$queryRawUnsafe<{ name: string }[]>(`PRAGMA table_info("Device")`)).map((c) => c.name));
  const have = await columns();
  for (const col of ["pairAccountId", "pairChangedAt", "pairUnpairedAt", "nickname"]) {
    if (have.has(col)) continue;
    try {
      await prisma.$executeRawUnsafe(`ALTER TABLE "Device" ADD COLUMN "${col}" TEXT`);
    } catch (e) {
      // Rownolegly proces mogl dodac kolumne pierwszy.
      if (!(await columns()).has(col)) throw e;
    }
  }
  // Sparowane bez wpisu (sprzed tej funkcji): obecne konto = ostatnie konto,
  // bez zliczonej zmiany — wdrozenie nikogo nie blokuje.
  await prisma.$executeRaw`
    UPDATE "Device" SET "pairAccountId" = "userId"
    WHERE "pairAccountId" IS NULL AND "userId" IS NOT NULL AND "userId" <> ''
  `;
}

/** Do kiedy (ISO) blokada zmiany konta albo null. */
export function switchLockedUntil(pairAccountId: string | null, pairChangedAt: string | null): string | null {
  if (pairAccountId == null || !pairChangedAt) return null;
  const until = new Date(pairChangedAt).getTime() + DEVICE_SWITCH_COOLDOWN_MS;
  return until > Date.now() ? new Date(until).toISOString() : null;
}

export type DeviceClaim = { ok: true } | { ok: false; reason: "taken" } | { ok: false; reason: "locked"; until: string };

/**
 * Przypisuje kalkulator do konta z zachowaniem zasady powyzej — jeden warunkowy
 * UPDATE, wiec rownolegle proby nie obejda blokady. `expectedOwner` = wlasciciel
 * odczytany wczesniej (null = wolny); gdy zdazyl sie zmienic: "taken".
 */
export async function claimDeviceForAccount(
  id: string,
  userId: string,
  expectedOwner: string | null = null,
): Promise<DeviceClaim> {
  await ensureDeviceSwitchColumns();
  const now = new Date();
  const cutoff = new Date(now.getTime() - DEVICE_SWITCH_COOLDOWN_MS).toISOString();
  // W SET prawa strona widzi stare wartosci wiersza.
  const changed = await prisma.$executeRaw`
    UPDATE "Device" SET
      "userId" = ${userId},
      "pairChangedAt" = CASE WHEN "pairAccountId" IS NULL OR "pairAccountId" = ${userId}
                             THEN "pairChangedAt" ELSE ${now.toISOString()} END,
      "nickname" = CASE WHEN "pairAccountId" = ${userId} THEN "nickname" ELSE NULL END,
      "pairAccountId" = ${userId},
      "pairUnpairedAt" = NULL,
      "failedPairs" = 0, "lockedUntil" = NULL
    WHERE "id" = ${id}
      AND ("userId" IS ${expectedOwner} OR "userId" = ${userId})
      AND ("pairAccountId" IS NULL OR "pairAccountId" = ${userId}
           OR "pairChangedAt" IS NULL OR "pairChangedAt" <= ${cutoff})
  `;
  if (changed === 1) return { ok: true };
  const [row] = await prisma.$queryRaw<{ userId: string | null; pairAccountId: string | null; pairChangedAt: string | null }[]>`
    SELECT "userId", "pairAccountId", "pairChangedAt" FROM "Device" WHERE "id" = ${id} LIMIT 1
  `;
  if (!row || (row.userId ?? null) !== expectedOwner) return { ok: false, reason: "taken" };
  const until = switchLockedUntil(row.pairAccountId, row.pairChangedAt);
  return until ? { ok: false, reason: "locked", until } : { ok: false, reason: "taken" };
}

/** Admin: nastepna zmiana konta dozwolona od razu (i znow liczona od nowa). */
export async function liftDeviceSwitchLock(deviceId: string): Promise<void> {
  await ensureDeviceSwitchColumns();
  await prisma.$executeRaw`UPDATE "Device" SET "pairChangedAt" = NULL WHERE "deviceId" = ${deviceId}`;
}

/** Wypozyczalnia: egzemplarz sklepu idzie do nastepnego klienta — historia od zera. */
export async function resetDeviceSwitchHistory(deviceId: string): Promise<void> {
  await ensureDeviceSwitchColumns();
  await prisma.$executeRaw`
    UPDATE "Device" SET "pairAccountId" = "userId", "pairChangedAt" = NULL, "pairUnpairedAt" = NULL WHERE "deviceId" = ${deviceId}
  `;
}

/**
 * Cron: kasuje to, czego zasada juz nie potrzebuje.
 * - data zmiany starsza niz 30 dni — nie blokuje, wiec znika;
 * - identyfikator konta 30 dni po odpieciu -> '' (kalkulator dalej nie jest
 *   "nowy", wiec wolna pierwsza zmiana nie wraca; powrot tego samego konta po
 *   tym czasie dziala od razu, ale liczy sie jako zmiana).
 */
export async function purgeDeviceSwitchData(now = new Date()): Promise<{ dates: number; accounts: number }> {
  await ensureDeviceSwitchColumns();
  const cutoff = new Date(now.getTime() - DEVICE_SWITCH_COOLDOWN_MS).toISOString();
  const dates = await prisma.$executeRaw`UPDATE "Device" SET "pairChangedAt" = NULL WHERE "pairChangedAt" <= ${cutoff}`;
  await prisma.$executeRaw`
    UPDATE "Device" SET "pairUnpairedAt" = ${now.toISOString()}
    WHERE "userId" IS NULL AND "pairAccountId" <> '' AND "pairUnpairedAt" IS NULL
  `;
  const accounts = await prisma.$executeRaw`
    UPDATE "Device" SET "pairAccountId" = '', "pairUnpairedAt" = NULL, "nickname" = NULL
    WHERE "userId" IS NULL AND "pairAccountId" <> '' AND "pairUnpairedAt" <= ${cutoff}
  `;
  return { dates, accounts };
}
