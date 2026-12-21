import { prisma } from "@/lib/db";

// Cicha, wewnetrzna flaga zamowienia „Zrobione — zostało wysłać"
// (zaprogramowane/spakowane, zostala tylko wysylka). Ustawiana z aplikacji
// admina przez PATCH /api/admin/orders/[id] { ready_to_ship }.
// NIE zmienia fulfillmentStatus i NIE wysyla maila (w przeciwienstwie do
// statusu "packing" — patrz lib/orderFulfillment.ts).
//
// Kolumna "Order"."readyToShipAt" poza Prisma schema (jak personalizedCode) —
// INTEGER = unix SEKUNDY (ten sam format co paid_at w API), NULL = brak flagi.

let _columnReady = false;

export async function ensureOrderReadyColumn(): Promise<void> {
  if (_columnReady) return;
  try {
    await prisma.$executeRawUnsafe(`ALTER TABLE "Order" ADD COLUMN "readyToShipAt" INTEGER`);
  } catch (e) {
    // Duplikat kolumny = ok; inny blad (np. "database is locked") — sprawdzamy
    // schemat, zeby nie ustawic flagi na stale przy braku kolumny.
    const cols = await prisma
      .$queryRawUnsafe<{ name: string }[]>(`PRAGMA table_info("Order")`)
      .catch(() => [] as { name: string }[]);
    if (!cols.some((c) => c.name === "readyToShipAt")) {
      console.error("[orderReadyToShip] ALTER TABLE readyToShipAt failed:", e);
      return;
    }
  }
  _columnReady = true;
}

// Wartosc z SQLite -> unix sekundy albo null. Odporne na BigInt (Prisma raw
// zwraca INTEGER jako BigInt/number), milisekundy i tekst ISO.
export function parseReadyToShip(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  let n: number;
  if (typeof v === "bigint") n = Number(v);
  else if (typeof v === "number") n = v;
  else if (v instanceof Date) n = Math.floor(v.getTime() / 1000);
  else if (typeof v === "string") {
    const s = v.trim();
    n = /^\d+(\.\d+)?$/.test(s) ? Number(s) : Math.floor(Date.parse(s) / 1000);
  } else return null;
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n > 1e11) n = n / 1000; // milisekundy
  return Math.floor(n);
}

export async function readReadyToShip(ids: string[]): Promise<Map<string, number | null>> {
  const out = new Map<string, number | null>();
  if (!ids.length) return out;
  await ensureOrderReadyColumn();
  // SELECT * — nie wywraca sie, gdyby ALTER sie nie udal (brak kolumny = null).
  const placeholders = ids.map(() => "?").join(",");
  const rows = await prisma.$queryRawUnsafe<({ id: string } & Record<string, unknown>)[]>(
    `SELECT * FROM "Order" WHERE id IN (${placeholders})`,
    ...ids
  );
  for (const id of ids) out.set(id, null);
  for (const r of rows) out.set(r.id, parseReadyToShip(r.readyToShipAt));
  return out;
}

// true -> ustaw teraz (juz ustawione = zostaje stary znacznik, idempotentnie),
// false -> NULL. Zwraca aktualna wartosc (unix s albo null).
export async function setReadyToShip(id: string, ready: boolean): Promise<number | null> {
  await ensureOrderReadyColumn();
  if (ready) {
    const now = Math.floor(Date.now() / 1000);
    await prisma.$executeRaw`
      UPDATE "Order" SET "readyToShipAt" = ${now}
      WHERE id = ${id} AND "readyToShipAt" IS NULL`;
  } else {
    await prisma.$executeRaw`UPDATE "Order" SET "readyToShipAt" = NULL WHERE id = ${id}`;
  }
  return (await readReadyToShip([id])).get(id) ?? null;
}
