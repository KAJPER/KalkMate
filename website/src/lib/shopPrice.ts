// Cena kalkulatora (PLN i EUR) edytowana przez wlasciciela w aplikacji
// admina (GET/PUT /api/admin/shop/price). JEDYNE zrodlo ceny po stronie
// serwera — checkoutPricing.ts (wycena platnosci, webhooki), coupons/validate,
// strona (Hero, JSON-LD, meta description) i klient (ShopPriceProvider w root
// layoucie) biora ja stad.
//
// Przechowywanie (raw SQL, bez prisma migrate — jak lib/funnel.ts):
//   "AppSetting" (wspolna tabela klucz/wartosc, lib/productSerial.ts):
//     key = "productCents", value = JSON {"pln":69900,"eur":16900}
//   "ShopPriceHistory": kazda zmiana (kto/kiedy/stara/nowa/powod).
// Brak wpisu = ceny domyslne DEFAULT_PRODUCT_CENTS.
//
// Platnosci w locie: cena jednostkowa jest ZAMRAZANA przy tworzeniu platnosci
// (Stripe: metadata unit_cents; P24: kwota i unitCents w wierszu "Order").
// Webhook Stripe przyjmuje zamrozona cene tylko, jesli to cena aktualna albo
// cena obowiazujaca w chwili utworzenia PaymentIntentu wg historii (najwyzej
// FROZEN_PRICE_MAX_AGE_MS wstecz) — klient nie wstrzyknie dowolnej kwoty
// (a metadata i tak ustawia serwer).
//
// Cache: w pamieci procesu (globalThis — wspolny dla wszystkich kopii modulu
// w Next), PRICE_CACHE_MS; zapis z panelu uniewaznia go od razu.

import { randomUUID } from "crypto";
import { prisma } from "@/lib/db";
import { amountText, priceLabelEur, priceLabelPln } from "@/lib/content/shop";

export { priceLabelEur, priceLabelPln };

export type PriceCurrency = "pln" | "eur";
export type ProductCents = Record<PriceCurrency, number>;

export const DEFAULT_PRODUCT_CENTS: Readonly<ProductCents> = Object.freeze({ pln: 69900, eur: 16900 });

/** Dozwolony zakres ceny (grosze/centy): 1,00 – 10 000,00. */
export const MIN_PRICE_CENTS = 100;
export const MAX_PRICE_CENTS = 1_000_000;

const SETTING_KEY = "productCents";
const PRICE_CACHE_MS = 30_000;
/** Jak dlugo wstecz zamrozona cena z platnosci moze byc przyjeta (Klarna/3DS potrafia trwac). */
export const FROZEN_PRICE_MAX_AGE_MS = 30 * 24 * 60 * 60_000;
/** Zapas na cache w innych procesach/workerach (cena zmieniona chwile przed platnoscia). */
const FROZEN_PRICE_MARGIN_MS = 5 * 60_000;

interface PriceCache { value: ProductCents; at: number }
const g = globalThis as unknown as { __kmPriceCache?: PriceCache | null; __kmPriceTables?: Promise<void> | null };

export function invalidateProductPriceCache(): void {
  g.__kmPriceCache = null;
}

export function isValidPriceCents(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= MIN_PRICE_CENTS && v <= MAX_PRICE_CENTS;
}

export function ensureShopPriceTables(): Promise<void> {
  if (!g.__kmPriceTables) {
    g.__kmPriceTables = (async () => {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "AppSetting" (
          "key"   TEXT PRIMARY KEY,
          "value" TEXT NOT NULL
        )`);
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "ShopPriceHistory" (
          "id"        TEXT PRIMARY KEY,
          "changedAt" BIGINT NOT NULL,
          "oldPln"    INTEGER NOT NULL,
          "oldEur"    INTEGER NOT NULL,
          "newPln"    INTEGER NOT NULL,
          "newEur"    INTEGER NOT NULL,
          "actor"     TEXT NOT NULL DEFAULT '',
          "reason"    TEXT NOT NULL DEFAULT ''
        )`);
      await prisma.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS "ShopPriceHistory_changedAt_idx" ON "ShopPriceHistory" ("changedAt")`);
      // Zamrozona cena sztuki w zamowieniu (P24 przy tworzeniu, Stripe w webhooku).
      const cols = await prisma.$queryRawUnsafe<{ name: string }[]>(`PRAGMA table_info("Order")`);
      if (cols.length && !cols.some((c) => c.name === "unitCents")) {
        await prisma.$executeRawUnsafe(`ALTER TABLE "Order" ADD COLUMN "unitCents" INTEGER`).catch(() => {});
      }
    })().catch((e) => {
      g.__kmPriceTables = null;
      throw e;
    });
  }
  return g.__kmPriceTables;
}

function parseStored(raw: string | null | undefined): ProductCents | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as { pln?: unknown; eur?: unknown };
    if (isValidPriceCents(v.pln) && isValidPriceCents(v.eur)) return { pln: v.pln, eur: v.eur };
  } catch {
    /* uszkodzony wpis = domyslne */
  }
  return null;
}

async function readStored(): Promise<ProductCents | null> {
  await ensureShopPriceTables();
  const rows = await prisma.$queryRaw<{ value: string }[]>`
    SELECT "value" FROM "AppSetting" WHERE "key" = ${SETTING_KEY} LIMIT 1`;
  return parseStored(rows[0]?.value);
}

/** Aktualna cena (grosze/centy). Blad bazy = ceny domyslne (strona nie moze paść). */
export async function getProductCents(): Promise<ProductCents> {
  const c = g.__kmPriceCache;
  if (c && Date.now() - c.at < PRICE_CACHE_MS) return { ...c.value };
  let value: ProductCents;
  try {
    value = (await readStored()) ?? { ...DEFAULT_PRODUCT_CENTS };
  } catch (e) {
    console.error("[shopPrice] read failed, using defaults:", e);
    return { ...DEFAULT_PRODUCT_CENTS };
  }
  g.__kmPriceCache = { value, at: Date.now() };
  return { ...value };
}

export interface PriceHistoryEntry {
  id: string;
  changedAt: number;
  old: ProductCents;
  new: ProductCents;
  actor: string;
  reason: string;
}

type HistoryRow = {
  id: string; changedAt: bigint | number; oldPln: bigint | number; oldEur: bigint | number;
  newPln: bigint | number; newEur: bigint | number; actor: string; reason: string;
};

function toEntry(r: HistoryRow): PriceHistoryEntry {
  return {
    id: r.id,
    changedAt: Number(r.changedAt),
    old: { pln: Number(r.oldPln), eur: Number(r.oldEur) },
    new: { pln: Number(r.newPln), eur: Number(r.newEur) },
    actor: r.actor || "",
    reason: r.reason || "",
  };
}

/** Historia zmian, najnowsze pierwsze. */
export async function getPriceHistory(limit = 50): Promise<PriceHistoryEntry[]> {
  await ensureShopPriceTables();
  const n = Math.max(1, Math.min(500, Math.floor(limit)));
  const rows = await prisma.$queryRaw<HistoryRow[]>`
    SELECT * FROM "ShopPriceHistory" ORDER BY "changedAt" DESC LIMIT ${n}`;
  return rows.map(toEntry);
}

/**
 * Zmiana ceny (obie waluty naraz) + wpis w historii, w jednej transakcji.
 * Zwraca null, gdy nic sie nie zmienilo (brak wpisu w historii).
 */
export async function setProductCents(
  next: ProductCents,
  meta: { actor: string; reason?: string; now?: number },
): Promise<PriceHistoryEntry | null> {
  if (!isValidPriceCents(next.pln) || !isValidPriceCents(next.eur)) {
    throw new RangeError(`Cena poza zakresem ${MIN_PRICE_CENTS}-${MAX_PRICE_CENTS}`);
  }
  await ensureShopPriceTables();
  const now = meta.now ?? Date.now();
  const entry = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ value: string }[]>`
      SELECT "value" FROM "AppSetting" WHERE "key" = ${SETTING_KEY} LIMIT 1`;
    const old = parseStored(rows[0]?.value) ?? { ...DEFAULT_PRODUCT_CENTS };
    if (old.pln === next.pln && old.eur === next.eur) return null;
    const value = JSON.stringify({ pln: next.pln, eur: next.eur });
    await tx.$executeRaw`
      INSERT INTO "AppSetting" ("key", "value") VALUES (${SETTING_KEY}, ${value})
      ON CONFLICT ("key") DO UPDATE SET "value" = excluded."value"`;
    const id = randomUUID();
    const actor = String(meta.actor || "").slice(0, 120);
    const reason = String(meta.reason || "").trim().slice(0, 300);
    await tx.$executeRaw`
      INSERT INTO "ShopPriceHistory" ("id", "changedAt", "oldPln", "oldEur", "newPln", "newEur", "actor", "reason")
      VALUES (${id}, ${now}, ${old.pln}, ${old.eur}, ${next.pln}, ${next.eur}, ${actor}, ${reason})`;
    return { id, changedAt: now, old, new: { ...next }, actor, reason } satisfies PriceHistoryEntry;
  });
  invalidateProductPriceCache();
  return entry;
}

/**
 * Ceny jednostkowe, ktore webhook moze przyjac dla platnosci utworzonej
 * w chwili `createdAtMs`: aktualna + ceny z historii zmian dokonanych PO
 * utworzeniu platnosci (z zapasem FROZEN_PRICE_MARGIN_MS) — czyli cena
 * obowiazujaca przy tworzeniu i kazda pozniejsza. Platnosc starsza niz
 * FROZEN_PRICE_MAX_AGE_MS: tylko aktualna cena.
 */
export async function allowedFrozenUnitCents(
  currency: PriceCurrency,
  createdAtMs: number,
  now = Date.now(),
): Promise<Set<number>> {
  const current = await getProductCents();
  const allowed = new Set<number>([current[currency]]);
  if (!Number.isFinite(createdAtMs) || createdAtMs < now - FROZEN_PRICE_MAX_AGE_MS) return allowed;
  try {
    await ensureShopPriceTables();
    const since = Math.max(createdAtMs - FROZEN_PRICE_MARGIN_MS, now - FROZEN_PRICE_MAX_AGE_MS);
    const rows = await prisma.$queryRaw<HistoryRow[]>`
      SELECT * FROM "ShopPriceHistory" WHERE "changedAt" >= ${since} ORDER BY "changedAt" ASC LIMIT 200`;
    for (const r of rows.map(toEntry)) {
      allowed.add(r.old[currency]);
      allowed.add(r.new[currency]);
    }
  } catch (e) {
    console.error("[shopPrice] history read failed:", e);
  }
  return allowed;
}

/**
 * Omnibus: najnizsza cena z ostatnich 30 dni (aktualna + ceny obowiazujace
 * w tym oknie wg historii zmian). Pokazywana przy cenie w BuyNow.
 */
export async function getLowestPrice30d(now = Date.now()): Promise<ProductCents> {
  const current = await getProductCents();
  const low = { ...current };
  try {
    await ensureShopPriceTables();
    const since = now - 30 * 24 * 60 * 60_000;
    const rows = await prisma.$queryRaw<HistoryRow[]>`
      SELECT * FROM "ShopPriceHistory" WHERE "changedAt" >= ${since} LIMIT 500`;
    for (const e of rows.map(toEntry)) {
      for (const c of ["pln", "eur"] as const) low[c] = Math.min(low[c], e.old[c], e.new[c]);
    }
  } catch (e) {
    console.error("[shopPrice] lowest30d failed:", e);
  }
  return low;
}

/** Cena dla strony (root layout -> ShopPriceProvider): aktualna + najnizsza z 30 dni. */
export async function getPublicShopPrice(): Promise<{ cents: ProductCents; lowest30d: ProductCents }> {
  const [cents, lowest30d] = await Promise.all([getProductCents(), getLowestPrice30d()]);
  return { cents, lowest30d };
}

/** Zamrozona cena sztuki z metadata ("69900") -> liczba albo null (brak/smieci). */
export function parseUnitCents(raw: unknown): number | null {
  if (typeof raw === "number") return isValidPriceCents(raw) ? raw : null;
  if (typeof raw !== "string" || !/^\d{1,7}$/.test(raw.trim())) return null;
  const n = Number(raw.trim());
  return isValidPriceCents(n) ? n : null;
}

/** Zapis zamrozonej ceny sztuki w zamowieniu (kolumna "unitCents"). */
export async function setOrderUnitCents(orderId: string, unitCents: number): Promise<void> {
  await ensureShopPriceTables();
  await prisma.$executeRaw`UPDATE "Order" SET "unitCents" = ${unitCents} WHERE id = ${orderId}`;
}

/** Zamrozona cena sztuki zamowienia (null = stare zamowienie bez kolumny/wartosci). */
export async function getOrderUnitCents(orderId: string): Promise<number | null> {
  try {
    await ensureShopPriceTables();
    const rows = await prisma.$queryRaw<{ unitCents: bigint | number | null }[]>`
      SELECT "unitCents" FROM "Order" WHERE id = ${orderId} LIMIT 1`;
    const v = rows[0]?.unitCents;
    return v == null ? null : Number(v);
  } catch {
    return null;
  }
}

// --- Teksty z cena (meta description, opisy) -------------------------------
// Kopie marketingowe maja wpisane "699 zł" / "169 EUR" — podmieniamy na
// aktualna cene przy renderowaniu.


const DEFAULT_PLN_RE = /\b699(?: zł| PLN)/g;
const DEFAULT_EUR_RE = /\b169 EUR\b/g;

/** "… 699 zł …" / "… 169 EUR …" -> aktualne ceny. */
export function applyPriceToText(s: string, cents: ProductCents): string {
  return s
    .replace(DEFAULT_PLN_RE, (m) => (m.endsWith("PLN") ? `${amountText(cents.pln, false)} PLN` : priceLabelPln(cents.pln)))
    .replace(DEFAULT_EUR_RE, priceLabelEur(cents.eur));
}

function deepApply<T>(v: T, cents: ProductCents): T {
  if (typeof v === "string") return applyPriceToText(v, cents) as T;
  if (Array.isArray(v)) return v.map((x) => deepApply(x, cents)) as T;
  if (v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) out[k] = deepApply(x, cents);
    return out as T;
  }
  return v; // URL, Date itp. bez zmian
}

/** Metadata strony z aktualna cena w opisach (generateMetadata). */
export async function withCurrentPrice<T extends object>(meta: T): Promise<T> {
  return deepApply(meta, await getProductCents());
}
