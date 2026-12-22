// Licencja "z pudelka" powiazana z konkretnym kalkulatorem i sztuka zamowienia.
// Programator admina zna MAC i zamowienie, wiec po udanym programowaniu wola
// POST /api/admin/orders/[id]/box-license; tokeny dodaja sie same, gdy klient
// przypnie kalkulator do konta (lib/userDevices.ts pairUserDevice).
//
// Bezpieczenstwo: Device ID jest publiczny (etykieta, kolejne adresy MAC), a
// x-api-key floty tez trzeba uznac za publiczny — obca osoba moze wiec
// zarejestrowac cudzy, jeszcze niewlaczony kalkulator z WLASNYM kodem AI i go
// przypiac. Dlatego samo przypiecie nie wystarcza: tokeny wymagaja dowodu, ze
// rejestrowal sie egzemplarz z kodem AI wgranym do tej sztuki (tajne: zna go
// klient i sklep). Na kazdy token urzadzenia przypada JEDNA proba, bez
// informacji zwrotnej. Brak dowodu = zostaje reczne wpisanie kodu licencji.
//
// NIE uzywac do tego Device.licenseCode: tamto pole daje wlasnosc urzadzenia
// (findOwnedDevice, przejecie w /api/user/license/claim).
//
// Kolumny License poza Prisma schema (raw SQL):
//   boxDeviceId       — Device ID (12 hex), UNIQUE
//   boxOrderId/boxUnit — zamowienie i sztuka (od 0), razem UNIQUE
//   boxAuto           — 1 = kod utworzony przez programator (bez kartki)
//   boxLinkedAt       — ISO
//   boxProofTokenHash — hash tokenu urzadzenia, dla ktorego byla proba dowodu
//   boxProofOk        — 1 = kod AI zgodny

import { randomUUID } from "crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { ensureDeviceTokenHashColumn } from "@/lib/device-auth";
import { ensureRentalColumns } from "@/lib/deviceRental";
import { generateLicenseCode } from "@/lib/licenseCode";
import { activateLicenseForTokens, ensureLicenseTokensColumn, normalizeLicenseInput } from "@/lib/licenseTokens";
import { ensureOrderPersonalizationColumns, readOrderUnits } from "@/lib/orderPersonalization";
import { ensureRentalTable } from "@/lib/rentals";

// Kod fabryczny zna kazdy — nie jest dowodem.
const DEFAULT_UNLOCK_CODE = "1111";

const COLUMNS: [string, string][] = [
  ["boxDeviceId", "TEXT"],
  ["boxOrderId", "TEXT"],
  ["boxUnit", "INTEGER"],
  ["boxAuto", "INTEGER"],
  ["boxLinkedAt", "TEXT"],
  ["boxProofTokenHash", "TEXT"],
  ["boxProofOk", "INTEGER"],
];

let _ready: Promise<void> | null = null;

/** Kolumny + unikalne indeksy. Idempotentne, raz na proces. */
export function ensureBoxLicenseColumns(): Promise<void> {
  _ready ??= runEnsure().catch((e) => {
    _ready = null;
    throw e;
  });
  return _ready;
}

async function runEnsure(): Promise<void> {
  const columns = async () =>
    new Set((await prisma.$queryRawUnsafe<{ name: string }[]>(`PRAGMA table_info("License")`)).map((c) => c.name));
  const have = await columns();
  for (const [col, ddl] of COLUMNS) {
    if (have.has(col)) continue;
    try {
      await prisma.$executeRawUnsafe(`ALTER TABLE "License" ADD COLUMN "${col}" ${ddl}`);
    } catch (e) {
      // Rownolegly proces mogl dodac kolumne pierwszy.
      if (!(await columns()).has(col)) throw e;
    }
  }
  // NULL-e nie koliduja w SQLite, wiec zwykle licencje sa poza ograniczeniem.
  await prisma.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "License_boxDeviceId_key" ON "License" ("boxDeviceId")`);
  await prisma.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "License_boxOrder_unit_key" ON "License" ("boxOrderId", "boxUnit")`);
}

async function ensureAll(): Promise<void> {
  await ensureLicenseTokensColumn();
  await ensureBoxLicenseColumns();
  await ensureOrderPersonalizationColumns();
  await ensureDeviceTokenHashColumn();
  await ensureRentalColumns();
  await ensureRentalTable();
}

interface BoxRow {
  id: string;
  code: string;
  isUsed: unknown;
  tokensGrantedAt: string | null;
  boxDeviceId: string | null;
  boxOrderId: string | null;
  boxUnit: unknown;
  boxAuto: unknown;
  boxLinkedAt: string | null;
}
const FIELDS = Prisma.sql`"id", "code", "isUsed", "tokensGrantedAt", "boxDeviceId", "boxOrderId", "boxUnit", "boxAuto", "boxLinkedAt"`;

const isUsed = (r: BoxRow) => !!Number(r.isUsed) || !!r.tokensGrantedAt;

export interface BoxLink {
  /** Numer sztuki od 0. */
  unit: number;
  deviceId: string | null;
  /** Kod zamaskowany (pelny: Generator licencji, szukaj po numerze zamowienia). */
  codeMasked: string;
  /** true = kod utworzony automatycznie, bez kartki. */
  auto: boolean;
  /** true = tokeny juz odebrane, powiazania nie da sie zmienic. */
  used: boolean;
  linkedAt: string | null;
}

function toLink(r: BoxRow): BoxLink {
  return {
    unit: Number(r.boxUnit ?? 0),
    deviceId: r.boxDeviceId,
    codeMasked: `${r.code.slice(0, 2)}…${r.code.slice(-2)}`,
    auto: !!Number(r.boxAuto),
    used: isUsed(r),
    linkedAt: r.boxLinkedAt,
  };
}

export async function listBoxLicenses(orderId: string): Promise<BoxLink[]> {
  await ensureBoxLicenseColumns();
  await ensureLicenseTokensColumn();
  const rows = await prisma.$queryRaw<BoxRow[]>`
    SELECT ${FIELDS} FROM "License" WHERE "boxOrderId" = ${orderId} ORDER BY "boxUnit"`;
  return rows.map(toLink);
}

export type BoxLinkResult =
  | { ok: true; linked: true; link: BoxLink }
  /** Nic nie powiazano i tak ma byc (wypozyczenie, sztuka z odebranymi tokenami). */
  | { ok: true; linked: false; reason: "rental" | "already_used"; message: string }
  | { ok: false; status: number; code: string; error: string };

class LinkError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

/**
 * Wiaze licencje ze sztuka zamowienia i kalkulatorem. Bez `rawCode` uzywa
 * licencji tej sztuki albo tworzy nowa; z `rawCode` — kod z kartki. Ponowienie
 * jest bezpieczne; ponowne programowanie innego egzemplarza przenosi powiazanie.
 */
export async function linkBoxLicense(p: {
  orderId: string;
  unit: number;
  deviceId: string;
  rawCode?: string;
}): Promise<BoxLinkResult> {
  const { orderId, unit, deviceId } = p;
  await ensureAll();
  const { quantity } = await readOrderUnits(orderId);
  const wanted = p.rawCode ? normalizeLicenseInput(p.rawCode) : "";

  try {
    return await prisma.$transaction(async (tx) => {
      // Zapis na poczatku = blokada zapisu SQLite od razu, wiec rownolegle
      // powiazania ida po kolei i czytaja aktualny stan.
      const locked = await tx.$executeRaw`UPDATE "Order" SET "id" = "id" WHERE "id" = ${orderId}`;
      if (locked !== 1) throw new LinkError(404, "order_not_found", "Nie znaleziono zamówienia.");
      const order = await tx.order.findUnique({
        where: { id: orderId },
        select: { status: true, fulfillmentStatus: true, orderNumber: true },
      });
      if (!order || order.status !== "paid" || order.fulfillmentStatus === "cancelled") {
        throw new LinkError(409, "order_not_paid", "Zamówienie nie jest opłacone albo jest anulowane — kod licencji nie został powiązany.");
      }
      if (unit >= quantity) throw new LinkError(400, "bad_unit", `Zamówienie ma ${quantity} szt.`);

      const rental = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "Rental"
        WHERE "orderId" = ${orderId}
           OR (("deviceId" = ${deviceId} OR "pendingDeviceId" = ${deviceId}) AND "status" IN ('paid', 'active'))
        LIMIT 1`;
      if (rental.length) {
        return { ok: true, linked: false, reason: "rental", message: "Wypożyczenie — tokeny z pudełka nie są przyznawane." } as const;
      }

      const [bySlot] = await tx.$queryRaw<BoxRow[]>`
        SELECT ${FIELDS} FROM "License" WHERE "boxOrderId" = ${orderId} AND "boxUnit" = ${unit} LIMIT 1`;
      const [byDevice] = await tx.$queryRaw<BoxRow[]>`
        SELECT ${FIELDS} FROM "License" WHERE "boxDeviceId" = ${deviceId} LIMIT 1`;

      // Tokeny tej sztuki juz odebrane (np. wymiana gwarancyjna) — drugi raz nie.
      if (bySlot && isUsed(bySlot)) {
        return { ok: true, linked: false, reason: "already_used", message: "Klient odebrał już tokeny za tę sztukę — nowych nie będzie." } as const;
      }
      // Stary wlasciciel moglby odebrac tokeny nowego klienta.
      const dev = await tx.device.findUnique({ where: { deviceId }, select: { userId: true } });
      if (dev?.userId) {
        throw new LinkError(409, "device_paired", "Ten kalkulator jest nadal przypięty do konta. Odepnij go w Urządzeniach i ponów.");
      }

      let target: BoxRow | undefined;
      if (wanted) {
        const variants = [...new Set([wanted, wanted.replace(/-/g, "")])];
        const found = await tx.$queryRaw<BoxRow[]>`
          SELECT ${FIELDS} FROM "License" WHERE "code" IN (${Prisma.join(variants)}) LIMIT 2`;
        if (found.length !== 1) throw new LinkError(404, "code_not_found", "Nie ma licencji o takim kodzie — sprawdź kartkę.");
        target = found[0];
        if (isUsed(target)) throw new LinkError(409, "code_used", "Ten kod został już wykorzystany.");
        const mine = target.id === bySlot?.id || target.id === byDevice?.id;
        if (target.boxOrderId && !mine) {
          throw new LinkError(409, "code_linked", `Ten kod jest już przypisany do innego kalkulatora (${target.boxDeviceId ?? "?"}).`);
        }
      } else {
        target = bySlot ?? (byDevice && !isUsed(byDevice) ? byDevice : undefined);
      }

      // Zwolnij miejsca zajete przez inne licencje (indeksy UNIQUE).
      for (const old of [bySlot, byDevice]) {
        if (!old || old.id === target?.id) continue;
        if (isUsed(old)) {
          // Wykorzystana zostaje przy swoim zamowieniu, tylko bez kalkulatora.
          await tx.$executeRaw`UPDATE "License" SET "boxDeviceId" = NULL WHERE "id" = ${old.id}`;
        } else {
          await releaseLicense(tx, old);
        }
      }

      const now = new Date().toISOString();
      const description = `Pudełko ${order.orderNumber}, szt. ${unit + 1}/${quantity}, ${deviceId}`;
      let id = target?.id;
      if (!id) {
        id = randomUUID();
        await tx.license.create({ data: { id, code: generateLicenseCode(), description } });
        await tx.$executeRaw`UPDATE "License" SET "boxAuto" = 1 WHERE "id" = ${id}`;
      }
      // Dowod zostaje tylko, gdy nie zmienil sie ani kalkulator, ani sztuka.
      const same = !!target && target.boxDeviceId === deviceId && target.boxOrderId === orderId && Number(target.boxUnit) === unit;
      if (!same) {
        const changed = await tx.$executeRaw`
          UPDATE "License" SET
            "boxDeviceId" = ${deviceId}, "boxOrderId" = ${orderId}, "boxUnit" = ${unit}, "boxLinkedAt" = ${now},
            "description" = ${description}, "boxProofTokenHash" = NULL, "boxProofOk" = NULL
          WHERE "id" = ${id} AND "isUsed" = 0 AND "tokensGrantedAt" IS NULL`;
        if (changed !== 1) throw new LinkError(409, "code_used", "Ten kod został już wykorzystany.");
      }
      const [row] = await tx.$queryRaw<BoxRow[]>`SELECT ${FIELDS} FROM "License" WHERE "id" = ${id}`;
      return { ok: true, linked: true, link: toLink(row) } as const;
    });
  } catch (e) {
    if (e instanceof LinkError) return { ok: false, status: e.status, code: e.code, error: e.message };
    throw e;
  }
}

/** Niewykorzystana licencja: automatyczna znika (nikt nie zna jej kodu), z kartki wraca do puli. */
async function releaseLicense(tx: Prisma.TransactionClient, lic: BoxRow): Promise<number> {
  if (Number(lic.boxAuto)) {
    return tx.$executeRaw`DELETE FROM "License" WHERE "id" = ${lic.id} AND "isUsed" = 0 AND "tokensGrantedAt" IS NULL`;
  }
  return tx.$executeRaw`
    UPDATE "License" SET "boxDeviceId" = NULL, "boxOrderId" = NULL, "boxUnit" = NULL, "boxLinkedAt" = NULL,
      "boxProofTokenHash" = NULL, "boxProofOk" = NULL, "description" = 'Kod z kartki, odpięty od zamówienia'
    WHERE "id" = ${lic.id} AND "isUsed" = 0 AND "tokensGrantedAt" IS NULL`;
}

/** Cofniecie pomylki. Po odebraniu tokenow niemozliwe. */
export async function unlinkBoxLicense(orderId: string, unit: number): Promise<"ok" | "not_found" | "used"> {
  await ensureBoxLicenseColumns();
  await ensureLicenseTokensColumn();
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`UPDATE "Order" SET "id" = "id" WHERE "id" = ${orderId}`;
    const [row] = await tx.$queryRaw<BoxRow[]>`
      SELECT ${FIELDS} FROM "License" WHERE "boxOrderId" = ${orderId} AND "boxUnit" = ${unit} LIMIT 1`;
    if (!row) return "not_found";
    if (isUsed(row)) return "used";
    return (await releaseLicense(tx, row)) === 1 ? "ok" : "used";
  });
}

/**
 * Wolane po rejestracji NIEPRZYPIETEGO kalkulatora (ma juz token w bazie).
 * Jedna proba na token; kod fabryczny nie zuzywa proby i niczego nie dowodzi.
 */
export async function recordBoxProof(deviceId: string, unlockCode: string, tokenHash: string): Promise<void> {
  if (unlockCode === DEFAULT_UNLOCK_CODE) return;
  await ensureBoxLicenseColumns();
  const [lic] = await prisma.$queryRaw<{ id: string; boxOrderId: string | null; boxUnit: unknown }[]>`
    SELECT "id", "boxOrderId", "boxUnit" FROM "License"
    WHERE "boxDeviceId" = ${deviceId} AND "isUsed" = 0 AND "boxProofTokenHash" IS NOT ${tokenHash} LIMIT 1`;
  if (!lic?.boxOrderId) return;
  const { units } = await readOrderUnits(lic.boxOrderId);
  const ok = units[Number(lic.boxUnit)]?.code === unlockCode ? 1 : 0;
  await prisma.$executeRaw`
    UPDATE "License" SET "boxProofTokenHash" = ${tokenHash}, "boxProofOk" = ${ok}
    WHERE "id" = ${lic.id} AND "boxDeviceId" = ${deviceId} AND "boxOrderId" = ${lic.boxOrderId}
      AND "boxUnit" = ${Number(lic.boxUnit)} AND "boxProofTokenHash" IS NOT ${tokenHash}`;
  if (!ok) console.warn(`[box-license] ${deviceId}: kod AI przy rejestracji inny niz wgrany — tokeny tylko po recznym wpisaniu kodu`);
}

/**
 * Tokeny z pudelka po udanym przypieciu. Nigdy nie rzuca: blad nie moze zepsuc
 * przypiecia (ponowne przypiecie na tym samym koncie sprobuje jeszcze raz).
 * Wszystkie warunki sa w jednym UPDATE wewnatrz transakcji przyznania.
 */
export async function grantBoxTokens(
  userId: string,
  deviceId: string,
): Promise<{ tokensGranted: number; tokenBalance?: number }> {
  try {
    await ensureBoxLicenseColumns();
    const [lic] = await prisma.$queryRaw<{ code: string }[]>`
      SELECT "code" FROM "License" WHERE "boxDeviceId" = ${deviceId} AND "isUsed" = 0 AND "boxProofOk" = 1 LIMIT 1`;
    if (!lic) return { tokensGranted: 0 };
    await ensureAll();
    const r = await activateLicenseForTokens(userId, lic.code, Prisma.sql`
      "boxDeviceId" = ${deviceId} AND "boxProofOk" = 1
      AND EXISTS (SELECT 1 FROM "Device" d WHERE d."deviceId" = ${deviceId} AND d."userId" = ${userId}
        AND d."deviceTokenHash" = "License"."boxProofTokenHash"
        AND d."rentalUntil" IS NULL AND COALESCE(d."rentalLocked", 0) = 0)
      AND EXISTS (SELECT 1 FROM "Order" o WHERE o."id" = "License"."boxOrderId"
        AND o."status" = 'paid' AND o."fulfillmentStatus" <> 'cancelled')
      AND NOT EXISTS (SELECT 1 FROM "Rental" r WHERE r."orderId" = "License"."boxOrderId"
        OR ((r."deviceId" = ${deviceId} OR r."pendingDeviceId" = ${deviceId}) AND r."status" IN ('paid', 'active')))`);
    if (!r.ok || r.tokensGranted === 0) return { tokensGranted: 0 };
    console.log(`[box-license] ${deviceId}: +${r.tokensGranted} tokenow dla user=${userId}`);
    return { tokensGranted: r.tokensGranted, tokenBalance: r.tokenBalance };
  } catch (e) {
    console.error(`[box-license] przyznanie tokenow nieudane deviceId=${deviceId} user=${userId}:`, e);
    return { tokensGranted: 0 };
  }
}
