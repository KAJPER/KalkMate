// Obciazenia najemcy za braki / uszkodzenia / opoznienie (/admin/rentals ->
// "Obciaz najemce"). Cennik: lib/content/rentalCharges.ts (ten sam co w
// regulaminie).
//
// Przeplyw:
//   1. Admin wybiera pozycje z cennika (albo wpisuje wlasna), dodaje opis i
//      zdjecia -> wiersz "RentalCharge" (status open) + notatka w najmie +
//      mail do klienta z rozpiska, zdjeciami i linkiem do zaplaty.
//   2. Link /api/rental/charge/pay?c=<id>&t=<token> rejestruje NOWA transakcje
//      P24 przy kazdym kliknieciu (token P24 wygasa, link w mailu nie).
//   3. Webhook P24 (api/webhooks/p24) -> paid (atomowo) + notatka + alert.
//   4. Admin moze anulowac obciazenie albo oznaczyc jako zaplacone recznie
//      (np. zwykly przelew na konto).
// Bez paragonu: to odszkodowanie / kara umowna, nie sprzedaz (jak kaucja).
// Tabele poza Prisma (raw SQL, tworzone leniwie) — jak Rental.

import { randomBytes, randomUUID } from "crypto";
import { prisma } from "@/lib/db";
import { appendRentalNote, formatPln, type RentalRow } from "@/lib/rentals";
import { RENTAL_CHARGES_CAP_GROSZE, rentalChargeItem } from "@/lib/content/rentalCharges";

export type RentalChargeStatus = "open" | "paid" | "cancelled";

export interface RentalChargeLine {
  itemId: string | null;   // pozycja cennika albo null = wlasna
  label: string;
  qty: number;
  unitGrosze: number;
}

export interface RentalCharge {
  id: string;
  rentalId: string;
  lines: RentalChargeLine[];
  note: string;
  amountGrosze: number;
  status: RentalChargeStatus;
  token: string;
  createdAt: string;
  emailedAt: string | null;
  paidAt: string | null;
  paidHow: string | null;
  cancelledAt: string | null;
}

/** Wersja bez sekretu linku — do panelu admina. */
export type RentalChargePublic = Omit<RentalCharge, "token">;

export const CHARGE_PAY_DAYS = 14;
const MAX_LINES = 20;
const MAX_PHOTOS = 8;
const MAX_PHOTO_BYTES = 3 * 1024 * 1024;

let _ready = false;
async function ensureTables(): Promise<void> {
  if (_ready) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "RentalCharge" (
      "id"           TEXT PRIMARY KEY,
      "rentalId"     TEXT NOT NULL,
      "linesJson"    TEXT NOT NULL,
      "note"         TEXT NOT NULL DEFAULT '',
      "amountGrosze" INTEGER NOT NULL,
      "status"       TEXT NOT NULL DEFAULT 'open',
      "token"        TEXT NOT NULL,
      "createdAt"    TEXT NOT NULL,
      "emailedAt"    TEXT,
      "paidAt"       TEXT,
      "paidHow"      TEXT,
      "cancelledAt"  TEXT
    )
  `);
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "RentalCharge_rental_idx" ON "RentalCharge"("rentalId")`);
  // Kazda rejestracja platnosci P24 za obciazenie (klik w link = nowa sesja).
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "RentalChargePaySession" (
      "sessionId" TEXT PRIMARY KEY,
      "chargeId"  TEXT NOT NULL,
      "amount"    INTEGER NOT NULL,
      "createdAt" TEXT NOT NULL
    )
  `);
  _ready = true;
}

type RawCharge = Omit<RentalCharge, "lines" | "amountGrosze"> & { linesJson: string; amountGrosze: number | bigint };
function toCharge(r: RawCharge): RentalCharge {
  let lines: RentalChargeLine[] = [];
  try { lines = JSON.parse(r.linesJson); } catch { /* uszkodzony JSON = pusta lista */ }
  const { linesJson: _lj, ...rest } = r;
  void _lj;
  return { ...rest, lines, amountGrosze: Number(r.amountGrosze) };
}
export function publicCharge(c: RentalCharge): RentalChargePublic {
  const { token: _t, ...rest } = c;
  void _t;
  return rest;
}

const nowIso = () => new Date().toISOString();

export async function getRentalCharge(id: string): Promise<RentalCharge | null> {
  await ensureTables();
  const rows = await prisma.$queryRaw<RawCharge[]>`SELECT * FROM "RentalCharge" WHERE "id" = ${id} LIMIT 1`;
  return rows[0] ? toCharge(rows[0]) : null;
}

export async function listChargesForRentals(rentalIds: string[]): Promise<Record<string, RentalChargePublic[]>> {
  await ensureTables();
  const out: Record<string, RentalChargePublic[]> = {};
  if (!rentalIds.length) return out;
  const placeholders = rentalIds.map(() => "?").join(",");
  const rows = await prisma.$queryRawUnsafe<RawCharge[]>(
    `SELECT * FROM "RentalCharge" WHERE "rentalId" IN (${placeholders}) ORDER BY "createdAt"`,
    ...rentalIds,
  );
  for (const r of rows) (out[r.rentalId] ??= []).push(publicCharge(toCharge(r)));
  return out;
}

/** Link do zaplaty z maila (bez logowania — sekret w linku). */
export function chargePayUrl(c: RentalCharge): string {
  const base = process.env.NEXT_PUBLIC_APP_URL || "https://kalkmate.pl";
  return `${base}/api/rental/charge/pay?c=${encodeURIComponent(c.id)}&t=${c.token}`;
}

export async function getChargeByAccess(id: unknown, token: unknown): Promise<RentalCharge | null> {
  if (typeof id !== "string" || typeof token !== "string" || !/^[0-9a-f-]{36}$/.test(id) || !/^[0-9a-f]{48}$/.test(token)) return null;
  const c = await getRentalCharge(id);
  return c && c.token === token ? c : null;
}

// --- walidacja wejscia z panelu ---

export interface ChargePhoto { filename: string; content: Buffer; contentType: string }

export function parseChargeLines(raw: unknown): RentalChargeLine[] {
  if (!Array.isArray(raw)) throw new Error("Brak pozycji.");
  const lines: RentalChargeLine[] = [];
  for (const x of raw.slice(0, MAX_LINES + 1)) {
    const o = (x ?? {}) as Record<string, unknown>;
    const qty = Math.floor(Number(o.qty ?? 1));
    if (!Number.isFinite(qty) || qty < 1 || qty > 365) throw new Error("Ilość: 1–365.");
    const item = typeof o.itemId === "string" ? rentalChargeItem(o.itemId) : undefined;
    if (item) {
      // Pozycja z cennika: cena z cennika (nie z przegladarki), ilosc tylko dla pozycji z jednostka.
      lines.push({ itemId: item.id, label: item.label, qty: item.unit ? qty : 1, unitGrosze: item.grosze });
      continue;
    }
    const label = typeof o.label === "string" ? o.label.trim().slice(0, 160) : "";
    const unitGrosze = Math.round(Number(o.unitGrosze));
    if (!label) throw new Error("Pozycja bez opisu.");
    if (!Number.isFinite(unitGrosze) || unitGrosze < 100 || unitGrosze > RENTAL_CHARGES_CAP_GROSZE) {
      throw new Error(`Kwota pozycji „${label}”: od 1 zł do ${formatPln(RENTAL_CHARGES_CAP_GROSZE)}.`);
    }
    lines.push({ itemId: null, label, qty, unitGrosze });
  }
  if (!lines.length) throw new Error("Dodaj co najmniej jedną pozycję.");
  if (lines.length > MAX_LINES) throw new Error(`Maksymalnie ${MAX_LINES} pozycji.`);
  return lines;
}

export function parseChargePhotos(raw: unknown): ChargePhoto[] {
  if (raw == null) return [];
  if (!Array.isArray(raw)) throw new Error("Zdjęcia: zły format.");
  if (raw.length > MAX_PHOTOS) throw new Error(`Maksymalnie ${MAX_PHOTOS} zdjęć.`);
  return raw.map((x, i) => {
    const o = (x ?? {}) as Record<string, unknown>;
    const m = typeof o.dataUrl === "string" ? /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(o.dataUrl) : null;
    if (!m) throw new Error(`Zdjęcie ${i + 1}: tylko JPG/PNG/WebP.`);
    const content = Buffer.from(m[2], "base64");
    if (content.length > MAX_PHOTO_BYTES) throw new Error(`Zdjęcie ${i + 1} jest za duże (max 3 MB).`);
    const ext = m[1] === "image/png" ? "png" : m[1] === "image/webp" ? "webp" : "jpg";
    return { filename: `zdjecie-${i + 1}.${ext}`, content, contentType: m[1] };
  });
}

export const chargeTotal = (lines: RentalChargeLine[]) => lines.reduce((s, l) => s + l.qty * l.unitGrosze, 0);

// --- akcje ---

export async function createRentalCharge(
  rental: RentalRow,
  lines: RentalChargeLine[],
  note: string,
  photos: ChargePhoto[],
): Promise<{ charge: RentalCharge; mailOk: boolean; mailError?: string }> {
  await ensureTables();
  const amount = chargeTotal(lines);
  if (amount < 100) throw new Error("Kwota obciążenia musi wynosić co najmniej 1 zł.");
  // Limit z regulaminu: braki + uszkodzenia nie wiecej niz cena nowego egzemplarza.
  // Opoznienie (pozycja "late") liczone osobno.
  const nonLate = lines.filter((l) => l.itemId !== "late").reduce((s, l) => s + l.qty * l.unitGrosze, 0);
  const already = (await listChargesForRentals([rental.id]))[rental.id] ?? [];
  const alreadyNonLate = already
    .filter((c) => c.status !== "cancelled")
    .reduce((s, c) => s + c.lines.filter((l) => l.itemId !== "late").reduce((a, l) => a + l.qty * l.unitGrosze, 0), 0);
  if (nonLate + alreadyNonLate > RENTAL_CHARGES_CAP_GROSZE) {
    throw new Error(`Suma za braki i uszkodzenia przekroczyłaby cenę nowego kalkulatora (${formatPln(RENTAL_CHARGES_CAP_GROSZE)}).`);
  }

  const id = randomUUID();
  const token = randomBytes(24).toString("hex");
  await prisma.$executeRaw`
    INSERT INTO "RentalCharge" ("id", "rentalId", "linesJson", "note", "amountGrosze", "status", "token", "createdAt")
    VALUES (${id}, ${rental.id}, ${JSON.stringify(lines)}, ${note}, ${amount}, 'open', ${token}, ${nowIso()})`;
  const charge = (await getRentalCharge(id))!;
  await appendRentalNote(rental.id,
    `${nowIso().slice(0, 16)} obciążenie ${formatPln(amount)}: ${lines.map((l) => `${l.label}${l.qty > 1 ? ` ×${l.qty}` : ""}`).join(", ")}${photos.length ? ` (${photos.length} zdj.)` : ""}`);

  const mail = await sendChargeEmail(rental, charge, photos);
  if (mail.ok) {
    await prisma.$executeRaw`UPDATE "RentalCharge" SET "emailedAt" = ${nowIso()} WHERE "id" = ${id}`;
  } else {
    await appendRentalNote(rental.id, `${nowIso().slice(0, 16)} mail z obciążeniem NIE wysłany: ${mail.error ?? "błąd"}`);
  }
  return { charge: (await getRentalCharge(id))!, mailOk: mail.ok, mailError: mail.error };
}

async function sendChargeEmail(rental: RentalRow, charge: RentalCharge, photos: ChargePhoto[]): Promise<{ ok: boolean; error?: string }> {
  const [{ sendMail }, { rentalChargeEmail, RENTAL_EMAIL_SUBJECTS }] = await Promise.all([
    import("@/lib/mailer"), import("@/lib/email-templates"),
  ]);
  const due = new Date(Date.now() + CHARGE_PAY_DAYS * 86_400_000).toLocaleDateString("pl-PL", { timeZone: "Europe/Warsaw" });
  return sendMail({
    to: rental.customerEmail,
    subject: RENTAL_EMAIL_SUBJECTS.charge(rental.rentalNumber),
    html: rentalChargeEmail({
      customerName: rental.customerName,
      rentalNumber: rental.rentalNumber,
      lines: charge.lines.map((l) => ({ label: l.label, qty: l.qty, unit: formatPln(l.unitGrosze), total: formatPln(l.qty * l.unitGrosze) })),
      total: formatPln(charge.amountGrosze),
      note: charge.note,
      payUrl: chargePayUrl(charge),
      dueDate: due,
      photoCount: photos.length,
    }),
    attachments: photos.map((p) => ({ filename: p.filename, content: p.content, contentType: p.contentType })),
  }).catch((e) => ({ ok: false, error: String(e) }));
}

export async function cancelRentalCharge(charge: RentalCharge, reason: string): Promise<boolean> {
  const n = await prisma.$executeRaw`
    UPDATE "RentalCharge" SET "status" = 'cancelled', "cancelledAt" = ${nowIso()} WHERE "id" = ${charge.id} AND "status" = 'open'`;
  if (n === 1) await appendRentalNote(charge.rentalId, `${nowIso().slice(0, 16)} obciążenie ${formatPln(charge.amountGrosze)} anulowane${reason ? `: ${reason}` : ""}`);
  return n === 1;
}

/** open -> paid atomowo. Zwraca false, gdy juz zaplacone / anulowane. */
export async function markRentalChargePaid(charge: RentalCharge, how: string): Promise<boolean> {
  const n = await prisma.$executeRaw`
    UPDATE "RentalCharge" SET "status" = 'paid', "paidAt" = ${nowIso()}, "paidHow" = ${how}
    WHERE "id" = ${charge.id} AND "status" = 'open'`;
  if (n === 1) await appendRentalNote(charge.rentalId, `${nowIso().slice(0, 16)} obciążenie ${formatPln(charge.amountGrosze)} zapłacone (${how})`);
  return n === 1;
}

// --- platnosc P24 ---

export async function recordChargePaySession(sessionId: string, charge: RentalCharge): Promise<void> {
  await ensureTables();
  await prisma.$executeRaw`
    INSERT OR IGNORE INTO "RentalChargePaySession" ("sessionId", "chargeId", "amount", "createdAt")
    VALUES (${sessionId}, ${charge.id}, ${charge.amountGrosze}, ${nowIso()})`;
}

export async function findChargePayment(sessionId: string): Promise<{ charge: RentalCharge; amount: number } | null> {
  if (!sessionId.startsWith("km-chg-")) return null;
  await ensureTables();
  const rows = await prisma.$queryRaw<{ chargeId: string; amount: number | bigint }[]>`
    SELECT "chargeId", "amount" FROM "RentalChargePaySession" WHERE "sessionId" = ${sessionId} LIMIT 1`;
  if (!rows[0]) return null;
  const charge = await getRentalCharge(rows[0].chargeId);
  return charge ? { charge, amount: Number(rows[0].amount) } : null;
}
