import { prisma } from "@/lib/db";
import { randomBytes, randomUUID } from "crypto";
import { ensureCouponEmailColumns } from "@/lib/mailing/coupon";
import { normalizeEmail } from "@/lib/mailing/core";
import { verifyTransaction } from "@/lib/przelewy24";
import { alertAdmin, formatMinor } from "@/lib/checkoutPricing";
// Rejestracja flow gift-card-* — import tutaj gwarantuje, ze w bundlu webhooka
// flow jest w rejestrze (isFlowEnabled bierze defaultEnabled z rejestru).
import { sendGiftCardPurchaseConfirmation, deliverGiftCard } from "@/lib/mailing/flows/giftCards";

// ===========================================================================
// Karty podarunkowe (/karta-podarunkowa).
//
// Kupujacy placi (P24 albo Stripe, tylko PLN) -> webhook -> markGiftCardPaid():
//   - tworzy kod jako kupon kwotowy (Coupon type 'fixed', grosze, maxUses 1,
//     source 'gift-card', BEZ przypiecia do e-maila — obdarowany zamawia na
//     swoj adres), wazny 12 miesiecy od dnia doreczenia,
//   - wysyla kupujacemu potwierdzenie z kodem (flow gift-card-purchase-confirmation),
//   - jesli data wysylki juz nadeszla — od razu mail do obdarowanego,
//     inaczej robi to cron (flow gift-card-delivery, co godzine).
//
// Tabela GiftCard poza Prisma schema (raw SQL, tworzona leniwie).
// Wiersz powstaje PRZED platnoscia (pending: paidAt NULL, code NULL) — P24 nie
// ma metadata, webhook znajduje karte po paymentRef (sesja P24 / id PI Stripe).
// ===========================================================================

export const GIFT_CARD_PRESETS_CENTS = [10000, 20000, 30000, 40000] as const;
export const GIFT_CARD_MIN_CENTS = 5000;     // 50 zl
export const GIFT_CARD_MAX_CENTS = 200000;   // 2000 zl
export const GIFT_CARD_MESSAGE_MAX = 300;
export const GIFT_CARD_MAX_DAYS_AHEAD = 365;
export const GIFT_CARD_VALID_MONTHS = 12;
export const GIFT_CARD_SEND_HOUR = 9;        // godzina wysylki (czas warszawski)
export const GIFT_CARD_COUPON_SOURCE = "gift-card";
export const GIFT_CARD_P24_PREFIX = "km-gift-";

export const GIFT_CARD_LOCALES = ["pl", "en", "de"] as const;
export type GiftCardLocale = (typeof GIFT_CARD_LOCALES)[number];

export interface GiftCardRow {
  id: string;
  code: string | null;
  amountCents: number;
  buyerEmail: string;
  buyerName: string;
  recipientEmail: string;
  recipientName: string;
  message: string;
  sendAt: string;           // ISO UTC (data wysylki o 9:00 czasu warszawskiego)
  sentAt: string | null;
  paidAt: string | null;
  paymentRef: string | null;
  provider: string;         // 'p24' | 'stripe'
  locale: string;           // jezyk maila do obdarowanego
  expiresAt: string | null; // YYYY-MM-DD (jak Coupon.expiresAt)
  voidedAt: string | null;
  createdAt: string;
}

let _ready = false;
export async function ensureGiftCardTable(): Promise<void> {
  if (_ready) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "GiftCard" (
      "id"             TEXT PRIMARY KEY,
      "code"           TEXT UNIQUE,
      "amountCents"    INTEGER NOT NULL,
      "buyerEmail"     TEXT NOT NULL,
      "buyerName"      TEXT NOT NULL,
      "recipientEmail" TEXT NOT NULL,
      "recipientName"  TEXT NOT NULL,
      "message"        TEXT NOT NULL DEFAULT '',
      "sendAt"         TEXT NOT NULL,
      "sentAt"         TEXT,
      "paidAt"         TEXT,
      "paymentRef"     TEXT,
      "createdAt"      TEXT NOT NULL
    )`);
  // Kolumny dodane poza podstawowym schematem — idempotentnie.
  const cols = await prisma.$queryRawUnsafe<{ name: string }[]>(`PRAGMA table_info("GiftCard")`);
  const names = new Set(cols.map((c) => c.name));
  const extra: [string, string][] = [
    ["provider", `TEXT NOT NULL DEFAULT 'p24'`],
    ["locale", `TEXT NOT NULL DEFAULT 'pl'`],
    ["expiresAt", "TEXT"],
    ["voidedAt", "TEXT"],
  ];
  for (const [name, def] of extra) {
    if (!names.has(name)) await prisma.$executeRawUnsafe(`ALTER TABLE "GiftCard" ADD COLUMN "${name}" ${def}`);
  }
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "GiftCard_paymentRef" ON "GiftCard" ("paymentRef")`);
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "GiftCard_due" ON "GiftCard" ("sentAt", "sendAt")`);
  _ready = true;
}

// Test helper — po podmianie bazy w testach.
export function _resetGiftCardTableCache(): void {
  _ready = false;
}

function rowOut(r: GiftCardRow): GiftCardRow {
  return { ...r, amountCents: Number(r.amountCents) };
}

// === Daty (czas warszawski) ===

const WARSAW_DAY = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit" });
export function warsawToday(now: Date = new Date()): string {
  return WARSAW_DAY.format(now);
}

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number);
  // 29.02 + 12 mies. -> 28.02 (bez przeskoku na marzec).
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}

// Przesuniecie strefy Europe/Warsaw (ms) w danej chwili.
function warsawOffsetMs(at: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Warsaw", hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(at);
  const v = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(v("year"), v("month") - 1, v("day"), v("hour"), v("minute"), v("second"));
  return asUtc - Math.floor(at.getTime() / 1000) * 1000;
}

/** "YYYY-MM-DD" (data w Polsce) -> ISO UTC chwili GIFT_CARD_SEND_HOUR:00 tego dnia w Warszawie. */
export function sendAtFromDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d, GIFT_CARD_SEND_HOUR, 0, 0);
  return new Date(guess - warsawOffsetMs(new Date(guess))).toISOString();
}

export function sendDateOf(card: Pick<GiftCardRow, "sendAt">): string {
  return warsawToday(new Date(card.sendAt));
}

// === Walidacja formularza ===

export interface GiftCardInput {
  amountCents: number;
  buyerName: string;
  buyerEmail: string;
  recipientName: string;
  recipientEmail: string;
  message: string;
  sendDate: string;          // YYYY-MM-DD
  locale: GiftCardLocale;
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
// Imiona: bez znakow sterujacych i nawiasow ostrych (i tak escapujemy w mailach).
const cleanName = (v: unknown) => str(v, 80).replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ");

export function validateGiftCardInput(b: Record<string, unknown> | null | undefined, now: Date = new Date()):
  { ok: true; data: GiftCardInput } | { ok: false; error: string } {
  const body = b ?? {};
  // Kwota w zl (liczba lub string) albo amountCents.
  const rawCents = body.amountCents != null ? Number(body.amountCents) : Math.round(Number(body.amount) * 100);
  if (!Number.isFinite(rawCents) || !Number.isInteger(rawCents) || rawCents % 100 !== 0) {
    return { ok: false, error: "Podaj kwotę karty w pełnych złotych." };
  }
  if (rawCents < GIFT_CARD_MIN_CENTS || rawCents > GIFT_CARD_MAX_CENTS) {
    return { ok: false, error: `Kwota karty: od ${GIFT_CARD_MIN_CENTS / 100} do ${GIFT_CARD_MAX_CENTS / 100} zł.` };
  }
  const buyerName = cleanName(body.buyerName);
  const recipientName = cleanName(body.recipientName);
  const buyerEmail = normalizeEmail(str(body.buyerEmail, 200));
  const recipientEmail = normalizeEmail(str(body.recipientEmail, 200));
  if (buyerName.length < 2) return { ok: false, error: "Podaj swoje imię." };
  if (!buyerEmail) return { ok: false, error: "Podaj poprawny e-mail kupującego." };
  if (recipientName.length < 2) return { ok: false, error: "Podaj imię obdarowanego." };
  if (!recipientEmail) return { ok: false, error: "Podaj poprawny e-mail obdarowanego." };

  const rawMsg = typeof body.message === "string" ? body.message : "";
  const message = rawMsg.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "")
    .replace(/\n{3,}/g, "\n\n").trim();
  if ([...message].length > GIFT_CARD_MESSAGE_MAX) {
    return { ok: false, error: `Dedykacja może mieć maksymalnie ${GIFT_CARD_MESSAGE_MAX} znaków.` };
  }

  const today = warsawToday(now);
  const sendDate = str(body.sendDate, 10) || today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(sendDate) || addDays(sendDate, 0) !== sendDate) {
    return { ok: false, error: "Nieprawidłowa data wysyłki." };
  }
  if (sendDate < today || sendDate > addDays(today, GIFT_CARD_MAX_DAYS_AHEAD)) {
    return { ok: false, error: `Data wysyłki: od dziś do ${GIFT_CARD_MAX_DAYS_AHEAD} dni naprzód.` };
  }
  if (body.terms !== true) return { ok: false, error: "Zaakceptuj regulamin." };

  const locale = (GIFT_CARD_LOCALES as readonly string[]).includes(String(body.locale)) ? (body.locale as GiftCardLocale) : "pl";
  return { ok: true, data: { amountCents: rawCents, buyerName, buyerEmail, recipientName, recipientEmail, message, sendDate, locale } };
}

// === CRUD ===

export async function createPendingGiftCard(input: GiftCardInput & { provider: "p24" | "stripe"; paymentRef?: string | null }): Promise<GiftCardRow> {
  await ensureGiftCardTable();
  const id = randomUUID();
  const now = new Date().toISOString();
  const sendAt = sendAtFromDate(input.sendDate);
  await prisma.$executeRaw`
    INSERT INTO "GiftCard" ("id", "amountCents", "buyerEmail", "buyerName", "recipientEmail", "recipientName",
      "message", "sendAt", "paymentRef", "provider", "locale", "createdAt")
    VALUES (${id}, ${input.amountCents}, ${input.buyerEmail}, ${input.buyerName}, ${input.recipientEmail}, ${input.recipientName},
      ${input.message}, ${sendAt}, ${input.paymentRef ?? null}, ${input.provider}, ${input.locale}, ${now})`;
  return (await getGiftCard(id))!;
}

export async function setGiftCardPaymentRef(id: string, ref: string): Promise<void> {
  await ensureGiftCardTable();
  await prisma.$executeRaw`UPDATE "GiftCard" SET "paymentRef" = ${ref} WHERE "id" = ${id} AND "paidAt" IS NULL`;
}

export async function getGiftCard(id: string): Promise<GiftCardRow | null> {
  await ensureGiftCardTable();
  const rows = await prisma.$queryRaw<GiftCardRow[]>`SELECT * FROM "GiftCard" WHERE "id" = ${id} LIMIT 1`;
  return rows[0] ? rowOut(rows[0]) : null;
}

export async function findGiftCardByRef(ref: string): Promise<GiftCardRow | null> {
  if (!ref) return null;
  await ensureGiftCardTable();
  const rows = await prisma.$queryRaw<GiftCardRow[]>`SELECT * FROM "GiftCard" WHERE "paymentRef" = ${ref} LIMIT 1`;
  return rows[0] ? rowOut(rows[0]) : null;
}

export function isGiftCardP24Session(sessionId: string): boolean {
  return String(sessionId || "").startsWith(GIFT_CARD_P24_PREFIX);
}

// === Kod karty = kupon kwotowy ===

// Bez mylacych znakow (0/O, 1/I/L). 31^10 ~ 8e14 kombinacji.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
function randomChunk(n: number): string {
  const bytes = randomBytes(n);
  let s = "";
  for (let i = 0; i < n; i++) s += ALPHABET[bytes[i] % ALPHABET.length];
  return s;
}

async function issueGiftCardCode(card: GiftCardRow): Promise<string> {
  if (card.code) return card.code;
  await ensureCouponEmailColumns();
  // Waznosc liczona od dnia doreczenia (nie zakupu) — karta kupiona na
  // urodziny za 11 miesiecy nie moze wygasnac miesiac po otrzymaniu.
  const expiresAt = addMonths(sendDateOf(card), GIFT_CARD_VALID_MONTHS);
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = `KARTA-${randomChunk(5)}-${randomChunk(5)}`;
    const couponId = randomUUID();
    const ins = await prisma.$executeRaw`
      INSERT OR IGNORE INTO "Coupon" ("id", "code", "type", "value", "active", "maxUses", "usedCount", "expiresAt", "createdAt", "email", "source")
      VALUES (${couponId}, ${code}, 'fixed', ${card.amountCents}, 1, 1, 0, ${expiresAt}, ${new Date().toISOString()}, ${null}, ${GIFT_CARD_COUPON_SOURCE})`;
    if (Number(ins) !== 1) continue;
    const set = await prisma.$executeRaw`
      UPDATE "GiftCard" SET "code" = ${code}, "expiresAt" = ${expiresAt} WHERE "id" = ${card.id} AND "code" IS NULL`;
    if (Number(set) === 1) return code;
    // Rownolegly webhook byl szybszy — nasz kupon jest zbedny.
    await prisma.$executeRaw`DELETE FROM "Coupon" WHERE "id" = ${couponId}`;
    const fresh = await getGiftCard(card.id);
    if (fresh?.code) return fresh.code;
  }
  throw new Error("issueGiftCardCode: nie udalo sie wygenerowac unikalnego kodu");
}

// === Oplacenie (wolane z webhookow) ===

export type GiftCardPaidResult = "paid" | "already_paid" | "not_found" | "amount_mismatch";

/**
 * Idempotentne: powtorzony webhook nie tworzy drugiego kodu ani drugiego maila
 * (UPDATE ... WHERE paidAt IS NULL + dedup sendFlowMail po id karty). Gdy
 * poprzednia proba padla w polowie (np. po oznaczeniu jako oplacona, przed
 * kodem) — ponowienie dokancza brakujace kroki.
 */
export async function markGiftCardPaid(opts: {
  giftCardId?: string | null;
  paymentRef: string;
  amountCents: number;
  currency: string;
}): Promise<GiftCardPaidResult> {
  await ensureGiftCardTable();
  let card = (opts.giftCardId ? await getGiftCard(opts.giftCardId) : null) ?? (await findGiftCardByRef(opts.paymentRef));
  if (!card) {
    await alertAdmin("Karta podarunkowa: płatność bez karty", [
      `Płatność ${opts.paymentRef} (${formatMinor(opts.amountCents, opts.currency)}) — nie znaleziono karty ${opts.giftCardId ?? ""}.`,
    ]);
    return "not_found";
  }
  const already = !!card.paidAt;
  if (!already) {
    if (Number(opts.amountCents) !== card.amountCents || String(opts.currency).toLowerCase() !== "pln") {
      await alertAdmin("Karta podarunkowa: niezgodna kwota", [
        `Karta ${card.id} (${card.buyerEmail} -> ${card.recipientEmail}), płatność ${opts.paymentRef}`,
        `Zapłacono ${formatMinor(opts.amountCents, opts.currency)}, oczekiwano ${formatMinor(card.amountCents, "pln")}.`,
        `Kodu NIE wydano — sprawdź płatność i ewentualnie zwróć środki.`,
      ]);
      return "amount_mismatch";
    }
    await prisma.$executeRaw`
      UPDATE "GiftCard" SET "paidAt" = ${new Date().toISOString()}, "paymentRef" = ${opts.paymentRef}
      WHERE "id" = ${card.id} AND "paidAt" IS NULL`;
    card = (await getGiftCard(card.id))!;
  }
  if (card.voidedAt) return already ? "already_paid" : "paid";

  await issueGiftCardCode(card);
  card = (await getGiftCard(card.id))!;

  // Maile: bledy nie cofaja oplacenia (kod juz jest; cron dowiezie mail do
  // obdarowanego, potwierdzenie mozna wyslac ponownie z panelu/webhooka).
  try {
    await sendGiftCardPurchaseConfirmation(card);
  } catch (e) {
    console.error("[giftCards] purchase confirmation failed:", card.id, e);
  }
  if (!card.sentAt && new Date(card.sendAt).getTime() <= Date.now()) {
    try {
      if (await deliverGiftCard(card)) await markGiftCardSent(card.id);
    } catch (e) {
      console.error("[giftCards] immediate delivery failed:", card.id, e);
    }
  }
  return already ? "already_paid" : "paid";
}

export type GiftCardP24Result = GiftCardPaidResult | "verify_failed";

/** Webhook P24 (sesja km-gift-*): kwota -> verify -> markGiftCardPaid. */
export async function settleGiftCardP24(n: {
  sessionId: string; p24OrderId: number; amount: number; currency: string;
}): Promise<GiftCardP24Result> {
  const card = await findGiftCardByRef(n.sessionId);
  if (!card) {
    console.error("[giftCards] P24: brak karty dla sesji", n.sessionId);
    return "not_found";
  }
  if (card.paidAt) return "already_paid";
  if (Number(n.amount) !== card.amountCents || String(n.currency).toUpperCase() !== "PLN") {
    await alertAdmin("P24: niezgodna kwota karty podarunkowej", [
      `Karta ${card.id}, sesja ${n.sessionId}`,
      `P24: ${formatMinor(n.amount, n.currency)}, oczekiwane: ${formatMinor(card.amountCents, "pln")}`,
      `Płatności NIE zweryfikowano (P24 zwróci środki).`,
    ]);
    return "amount_mismatch";
  }
  try {
    await verifyTransaction({ sessionId: n.sessionId, orderId: n.p24OrderId, amount: n.amount, currency: "PLN" });
  } catch (e) {
    console.error("[giftCards] P24 verify failed:", e);
    return "verify_failed";
  }
  return markGiftCardPaid({ giftCardId: card.id, paymentRef: n.sessionId, amountCents: n.amount, currency: "pln" });
}

// === Wysylka do obdarowanego (cron) ===

export async function dueGiftCards(now: Date = new Date(), limit = 100): Promise<GiftCardRow[]> {
  await ensureGiftCardTable();
  const rows = await prisma.$queryRaw<GiftCardRow[]>`
    SELECT * FROM "GiftCard"
    WHERE "paidAt" IS NOT NULL AND "code" IS NOT NULL AND "sentAt" IS NULL AND "voidedAt" IS NULL
      AND "sendAt" <= ${now.toISOString()}
    ORDER BY "sendAt" ASC LIMIT ${limit}`;
  return rows.map(rowOut);
}

export async function markGiftCardSent(id: string): Promise<void> {
  await ensureGiftCardTable();
  await prisma.$executeRaw`UPDATE "GiftCard" SET "sentAt" = ${new Date().toISOString()} WHERE "id" = ${id} AND "sentAt" IS NULL`;
}

// === Panel ===

export interface GiftCardAdminRow extends GiftCardRow {
  status: "pending" | "paid" | "sent" | "used" | "voided";
  couponUsed: boolean;
}

export async function listGiftCards(opts: { includePending?: boolean; limit?: number } = {}): Promise<GiftCardAdminRow[]> {
  await ensureGiftCardTable();
  await ensureCouponEmailColumns();
  const limit = Math.max(1, Math.min(1000, opts.limit ?? 300));
  const pending = opts.includePending ? 1 : 0;
  const rows = await prisma.$queryRaw<(GiftCardRow & { usedCount: number | bigint | null })[]>`
    SELECT g.*, c."usedCount" AS usedCount
    FROM "GiftCard" g LEFT JOIN "Coupon" c ON c."code" = g."code"
    WHERE (${pending} = 1 OR g."paidAt" IS NOT NULL)
    ORDER BY g."createdAt" DESC LIMIT ${limit}`;
  return rows.map(({ usedCount, ...r }) => {
    const card = rowOut(r as GiftCardRow);
    const couponUsed = Number(usedCount ?? 0) > 0;
    const status: GiftCardAdminRow["status"] = card.voidedAt ? "voided"
      : !card.paidAt ? "pending"
      : couponUsed ? "used"
      : card.sentAt ? "sent" : "paid";
    return { ...card, status, couponUsed };
  });
}

/** Uniewaznienie (np. zwrot platnosci): kupon nieaktywny, mail nie pojdzie. */
export async function voidGiftCard(id: string): Promise<boolean> {
  await ensureGiftCardTable();
  const card = await getGiftCard(id);
  if (!card || card.voidedAt) return false;
  await prisma.$executeRaw`UPDATE "GiftCard" SET "voidedAt" = ${new Date().toISOString()} WHERE "id" = ${id}`;
  if (card.code) await prisma.$executeRaw`UPDATE "Coupon" SET "active" = 0 WHERE "code" = ${card.code}`;
  return true;
}
