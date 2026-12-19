import { prisma } from "@/lib/db";
import { randomUUID } from "crypto";
import { STOCK_ID } from "@/lib/inventory";
import { PRODUCT_ID } from "@/lib/content/shop";
import { normalizeEmail } from "@/lib/mailing/core";
import { isEmailLocale, type EmailLocale } from "@/lib/email-templates/locale";

// ===========================================================================
// "Powiadom mnie, gdy bedzie dostepny" (back-in-stock).
//
// Zapis = zgoda na JEDEN mail serwisowy o dostepnosci (nie marketing).
// Adres usuwamy po wysylce albo po 180 dniach (purgeBackInStock, wolane
// z flow `back-in-stock` co godzine). Wysylka: lib/mailing/flows/backInStock.ts.
//
// Tabela tylko runtime (raw SQL, jak Coupon/Inventory) — NIE ma jej w Prisma.
// "confirmed" — na razie zawsze 1 (zapis z formularza); kolumna zostawiona
// pod ewentualny double opt-in.
// ===========================================================================

export const BACK_IN_STOCK_RETENTION_DAYS = 180;

// Klucz produktu (jak w sklepie) -> wiersz Inventory, z ktorego czyta /api/stock.
export const STOCK_NOTIFY_PRODUCTS: Readonly<Record<string, string>> = {
  [PRODUCT_ID]: STOCK_ID,
};

export function isNotifyProduct(key: unknown): key is string {
  return typeof key === "string" && Object.prototype.hasOwnProperty.call(STOCK_NOTIFY_PRODUCTS, key);
}

export interface StockNotifyRow {
  id: string;
  email: string;
  productKey: string;
  locale: EmailLocale;
  createdAt: string;
}

let _ready = false;
export async function ensureStockNotifyTable(): Promise<void> {
  if (_ready) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "StockNotify" (
      "id"         TEXT PRIMARY KEY,
      "email"      TEXT NOT NULL,
      "productKey" TEXT NOT NULL,
      "locale"     TEXT NOT NULL,
      "createdAt"  TEXT NOT NULL,
      "notifiedAt" TEXT,
      "confirmed"  INTEGER NOT NULL DEFAULT 1
    )`);
  // Jeden oczekujacy zapis na (email, produkt) — ponowny zapis po wysylce mozliwy.
  await prisma.$executeRawUnsafe(
    `CREATE UNIQUE INDEX IF NOT EXISTS "StockNotify_pending" ON "StockNotify" ("email", "productKey") WHERE "notifiedAt" IS NULL`);
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "StockNotify_queue" ON "StockNotify" ("productKey", "notifiedAt", "createdAt")`);
  _ready = true;
}

export function _resetStockNotifyCache(): void {
  _ready = false;
}

/** Zapis na powiadomienie. Duplikat (juz czeka) = ok, bez nowego wiersza. */
export async function subscribeBackInStock(input: {
  email: string; productKey: string; locale: string;
}): Promise<{ ok: true; created: boolean } | { ok: false; error: "invalid_email" | "invalid_product" }> {
  const email = normalizeEmail(input.email);
  if (!email || email.length > 254) return { ok: false, error: "invalid_email" };
  if (!isNotifyProduct(input.productKey)) return { ok: false, error: "invalid_product" };
  const locale: EmailLocale = isEmailLocale(input.locale) ? input.locale : "en";
  await ensureStockNotifyTable();
  const n = await prisma.$executeRaw`
    INSERT OR IGNORE INTO "StockNotify" ("id", "email", "productKey", "locale", "createdAt", "notifiedAt", "confirmed")
    VALUES (${randomUUID()}, ${email}, ${input.productKey}, ${locale}, ${new Date().toISOString()}, NULL, 1)`;
  return { ok: true, created: Number(n) === 1 };
}

/** Aktualny stan magazynu produktu; null = nie wiemy (brak wiersza / tabeli). */
export async function productStock(productKey: string): Promise<number | null> {
  const invId = STOCK_NOTIFY_PRODUCTS[productKey];
  if (!invId) return null;
  try {
    const rows = await prisma.$queryRaw<{ count: number | bigint | null }[]>`
      SELECT "count" FROM "Inventory" WHERE "id" = ${invId} LIMIT 1`;
    if (!rows.length || rows[0].count === null) return null;
    const n = Number(rows[0].count);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

/** Oczekujacy (FIFO — kto pierwszy sie zapisal, pierwszy dostaje). */
export async function pendingBackInStock(productKey: string, limit: number): Promise<StockNotifyRow[]> {
  await ensureStockNotifyTable();
  const n = Math.max(1, Math.min(1000, Math.floor(limit)));
  const rows = await prisma.$queryRaw<{ id: string; email: string; productKey: string; locale: string; createdAt: string }[]>`
    SELECT "id", "email", "productKey", "locale", "createdAt" FROM "StockNotify"
    WHERE "productKey" = ${productKey} AND "notifiedAt" IS NULL AND "confirmed" = 1
    ORDER BY "createdAt" ASC, "rowid" ASC LIMIT ${n}`;
  return rows.map((r) => ({ ...r, locale: isEmailLocale(r.locale) ? r.locale : "en" }));
}

export async function markBackInStockNotified(id: string): Promise<void> {
  await ensureStockNotifyTable();
  await prisma.$executeRaw`
    UPDATE "StockNotify" SET "notifiedAt" = ${new Date().toISOString()} WHERE "id" = ${id} AND "notifiedAt" IS NULL`;
}

/** Usuwa adresy po wysylce i zapisy starsze niz 180 dni. Zwraca liczbe usunietych. */
export async function purgeBackInStock(now: Date = new Date()): Promise<number> {
  await ensureStockNotifyTable();
  const cutoff = new Date(now.getTime() - BACK_IN_STOCK_RETENTION_DAYS * 86400_000).toISOString();
  const n = await prisma.$executeRaw`
    DELETE FROM "StockNotify" WHERE "notifiedAt" IS NOT NULL OR "createdAt" < ${cutoff}`;
  return Number(n);
}

/** Liczba oczekujacych per produkt (panel admina). */
export async function pendingCounts(): Promise<{ productKey: string; pending: number; oldestAt: string | null }[]> {
  await ensureStockNotifyTable();
  const rows = await prisma.$queryRaw<{ productKey: string; n: number | bigint; oldestAt: string | null }[]>`
    SELECT "productKey", COUNT(*) AS n, MIN("createdAt") AS oldestAt FROM "StockNotify"
    WHERE "notifiedAt" IS NULL AND "confirmed" = 1 GROUP BY "productKey" ORDER BY "productKey"`;
  return rows.map((r) => ({ productKey: r.productKey, pending: Number(r.n), oldestAt: r.oldestAt }));
}
