import { prisma } from "@/lib/db";

// Preferencje maili programu partnerskiego (panel -> Partner).
// Na razie jedna flaga: `summaries` = tygodniowe + miesieczne podsumowania
// (flows affiliate-weekly-digest / affiliate-monthly-summary). Brak wiersza =
// wlaczone. Pozostale maile partnera (pierwsza prowizja, awans, wyplata) sa
// serwisowe i ida zawsze (o ile flow wlaczony w adminie).

let _ready = false;
export async function ensureAffiliateMailPrefsTable(): Promise<void> {
  if (_ready) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "AffiliateMailPrefs" (
      "userId"    TEXT PRIMARY KEY,
      "summaries" INTEGER NOT NULL DEFAULT 1,
      "updatedAt" TEXT NOT NULL
    )`);
  _ready = true;
}

export interface AffiliateMailPrefs {
  summaries: boolean;
}

export async function getAffiliateMailPrefs(userId: string): Promise<AffiliateMailPrefs> {
  await ensureAffiliateMailPrefsTable();
  const rows = await prisma.$queryRaw<{ summaries: number | bigint }[]>`
    SELECT "summaries" FROM "AffiliateMailPrefs" WHERE "userId" = ${userId} LIMIT 1`;
  return { summaries: rows.length ? Number(rows[0].summaries) === 1 : true };
}

export async function setAffiliateMailPrefs(userId: string, prefs: AffiliateMailPrefs): Promise<void> {
  await ensureAffiliateMailPrefsTable();
  const now = new Date().toISOString();
  await prisma.$executeRaw`
    INSERT INTO "AffiliateMailPrefs" ("userId", "summaries", "updatedAt") VALUES (${userId}, ${prefs.summaries ? 1 : 0}, ${now})
    ON CONFLICT("userId") DO UPDATE SET "summaries" = excluded."summaries", "updatedAt" = excluded."updatedAt"`;
}

/** userId-y, ktore WYLACZYLY podsumowania (do filtrowania w cronie). */
export async function summariesOptedOut(): Promise<Set<string>> {
  await ensureAffiliateMailPrefsTable();
  const rows = await prisma.$queryRaw<{ userId: string }[]>`
    SELECT "userId" FROM "AffiliateMailPrefs" WHERE "summaries" = 0`;
  return new Set(rows.map((r) => r.userId));
}
