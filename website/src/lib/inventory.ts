// Magazyn: czesci (BOM), gotowe kalkulatory i dziennik ruchow.
//
// Tabela "Inventory" NIE jest w prisma/schema.prisma — zyje tylko w bazie i jest
// uzywana wylacznie raw SQL-em (id, name, count, notes, updatedAt). Nowe kolumny
// i tabele dokladamy w runtime, idempotentnie (CREATE ... IF NOT EXISTS /
// PRAGMA table_info + ALTER), jak w lib/dbInit.ts i lib/coupons.ts — nigdy przez
// prisma migrate.
//
// Rodzaje pozycji (kolumna kind):
//   "component" — czesc skladana w kalkulator; perUnit = ile sztuk na 1 kalkulator,
//                 required = czy liczy sie do "ile mozna zlozyc"
//   "product"   — gotowe kalkulatory (wiersz STOCK_ID — z niego czyta sklep)
//   "other"     — reszta (poza BOM)
//
// createdAt w dzienniku = BIGINT (ms), jak w lib/funnel.ts.

import { randomUUID } from "crypto";
import { prisma } from "@/lib/db";

/** Wiersz z gotowymi kalkulatorami — czyta go sklep (/api/stock). Nie usuwac, nie zmieniac id. */
export const STOCK_ID = "kalkmate-v1-stock";
export const STOCK_NAME = "KalkMate v3.0 — stan magazynowy (strona główna)";

export const KINDS = ["component", "product", "other"] as const;
export type InventoryKind = (typeof KINDS)[number];
export type MovementReason = "manual" | "build" | "edit";

export interface InvItem {
  id: string;
  name: string;
  count: number;
  notes: string | null;
  updatedAt: string;
  kind: InventoryKind;
  perUnit: number;
  required: boolean;
  minAlert: number | null;
}

/** Czesci seedowane raz, gdy ich brak (count 0). Id stale — nie zalezy od nazwy. */
export const SEED_COMPONENTS: { id: string; name: string; notes: string }[] = [
  { id: "czesc-bateria", name: "Bateria LiPo", notes: "LiPo 3.7 V" },
  { id: "czesc-kamera", name: "Kamera OV2640", notes: "moduł z FFC 24-pin" },
  { id: "czesc-ekran", name: "Ekran OLED SSD1322", notes: "256×64, bare glass na FFC" },
  { id: "czesc-plytka", name: "Płytka PCB v4 (zmontowana)", notes: "ESP32-S3 + MCP23017 + zasilanie" },
  { id: "czesc-kalkulator-dawca", name: "Kalkulator-dawca (obudowa z klawiaturą)", notes: "Esperanza T8809-2" },
];

const SEED_MARK = "inventorySeededBom";

// ---------------------------------------------------------------------------
// Czysta matematyka (testowana bez bazy)
// ---------------------------------------------------------------------------

export interface BomLine { id: string; name: string; count: number; perUnit: number }

export interface BuildableResult {
  /** Ile kalkulatorow da sie zlozyc z obecnych czesci (0 gdy brak wymaganych czesci). */
  count: number;
  /** Ile jest wymaganych czesci w BOM. */
  requiredCount: number;
  /** Czesc, ktora ogranicza (najmniejsze floor(count/perUnit); przy remisie pierwsza wg nazwy). */
  bottleneck: { id: string; name: string; enough: number } | null;
  /** Wszystkie czesci z ta sama najnizsza wartoscia (remis). */
  limiting: { id: string; name: string }[];
}

export function normPerUnit(v: unknown): number {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, 1000) : 1;
}

/** Ile kalkulatorow wystarczy z danej czesci. */
export function enoughFor(count: number, perUnit: number): number {
  return Math.floor(Math.max(0, count) / normPerUnit(perUnit));
}

/** buildable = min po wymaganych czesciach z floor(count / perUnit). */
export function computeBuildable(lines: BomLine[]): BuildableResult {
  const sorted = [...lines].sort((a, b) => a.name.localeCompare(b.name, "pl"));
  if (sorted.length === 0) return { count: 0, requiredCount: 0, bottleneck: null, limiting: [] };
  const withEnough = sorted.map((l) => ({ id: l.id, name: l.name, enough: enoughFor(l.count, l.perUnit) }));
  const min = Math.min(...withEnough.map((l) => l.enough));
  const limiting = withEnough.filter((l) => l.enough === min);
  return {
    count: min,
    requiredCount: sorted.length,
    bottleneck: limiting[0],
    limiting: limiting.map(({ id, name }) => ({ id, name })),
  };
}

export interface ShortageLine { id: string; name: string; perUnit: number; have: number; need: number; missing: number }

/** Lista zakupow: ile brakuje, zeby zlozyc lacznie `target` kalkulatorow z obecnych czesci. */
export function computeShortages(lines: BomLine[], target: number): ShortageLine[] {
  const t = Math.max(0, Math.floor(Number(target) || 0));
  return [...lines]
    .sort((a, b) => a.name.localeCompare(b.name, "pl"))
    .map((l) => {
      const perUnit = normPerUnit(l.perUnit);
      const need = t * perUnit;
      return { id: l.id, name: l.name, perUnit, have: l.count, need, missing: Math.max(0, need - l.count) };
    })
    .filter((l) => l.missing > 0);
}

// ---------------------------------------------------------------------------
// Schemat (runtime)
// ---------------------------------------------------------------------------

let _ready: Promise<void> | null = null;

export function ensureInventorySchema(): Promise<void> {
  if (!_ready) {
    _ready = runEnsure().catch((e) => {
      _ready = null;
      throw e;
    });
  }
  return _ready;
}

async function runEnsure(): Promise<void> {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "Inventory" (
      "id"        TEXT PRIMARY KEY,
      "name"      TEXT NOT NULL,
      "count"     INTEGER NOT NULL DEFAULT 0,
      "notes"     TEXT,
      "updatedAt" DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
  const cols = await prisma.$queryRawUnsafe<{ name: string }[]>(`PRAGMA table_info("Inventory")`);
  const have = new Set(cols.map((c) => c.name));
  const add: [string, string][] = [
    ["kind", "TEXT NOT NULL DEFAULT 'other'"],
    ["perUnit", "INTEGER NOT NULL DEFAULT 1"],
    ["required", "INTEGER NOT NULL DEFAULT 0"],
    ["minAlert", "INTEGER"],
  ];
  for (const [c, ddl] of add) {
    if (have.has(c)) continue;
    try {
      await prisma.$executeRawUnsafe(`ALTER TABLE "Inventory" ADD COLUMN "${c}" ${ddl}`);
    } catch (e) {
      // wyscig dwoch procesow — kolumna mogla wlasnie powstac
      const again = await prisma.$queryRawUnsafe<{ name: string }[]>(`PRAGMA table_info("Inventory")`);
      if (!again.some((r) => r.name === c)) throw e;
    }
  }
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "InventoryMovement" (
      "id"        TEXT PRIMARY KEY,
      "itemId"    TEXT NOT NULL,
      "itemName"  TEXT NOT NULL,
      "delta"     INTEGER NOT NULL,
      "countAfter" INTEGER NOT NULL,
      "reason"    TEXT NOT NULL,
      "actor"     TEXT NOT NULL,
      "note"      TEXT,
      "createdAt" BIGINT NOT NULL
    )`);
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "InventoryMovement_createdAt_idx" ON "InventoryMovement" ("createdAt")`
  );
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "InventoryMovement_itemId_idx" ON "InventoryMovement" ("itemId")`
  );

  // Wiersz sklepu to zawsze "product".
  await prisma.$executeRaw`UPDATE "Inventory" SET "kind" = 'product' WHERE "id" = ${STOCK_ID} AND "kind" <> 'product'`;

  // Seed BOM — tylko raz (zeby usunieta przez wlasciciela czesc nie wracala) i
  // bez ruszania istniejacych wierszy (INSERT OR IGNORE po id).
  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "AppSetting" ("key" TEXT PRIMARY KEY, "value" TEXT NOT NULL)`);
  const mark = await prisma.$queryRaw<{ value: string }[]>`SELECT "value" FROM "AppSetting" WHERE "key" = ${SEED_MARK} LIMIT 1`;
  if (mark.length === 0) {
    for (const s of SEED_COMPONENTS) {
      await prisma.$executeRaw`
        INSERT OR IGNORE INTO "Inventory" ("id", "name", "count", "notes", "kind", "perUnit", "required")
        VALUES (${s.id}, ${s.name}, 0, ${s.notes}, 'component', 1, 1)`;
    }
    await prisma.$executeRaw`INSERT OR IGNORE INTO "AppSetting" ("key", "value") VALUES (${SEED_MARK}, '1')`;
  }
}

// ---------------------------------------------------------------------------
// Odczyt
// ---------------------------------------------------------------------------

type RawItem = {
  id: string; name: string; count: number | bigint; notes: string | null; updatedAt: string | Date | null;
  kind: string; perUnit: number | bigint; required: number | bigint; minAlert: number | bigint | null;
};

export function toItem(r: RawItem): InvItem {
  // Wiersz sklepu jest "product" zawsze (nawet gdy powstal przed dodaniem kolumny kind).
  const kind: InventoryKind = r.id === STOCK_ID ? "product"
    : (KINDS as readonly string[]).includes(r.kind) ? (r.kind as InventoryKind) : "other";
  return {
    id: r.id,
    name: r.name,
    count: Number(r.count ?? 0),
    notes: r.notes ?? null,
    updatedAt: r.updatedAt instanceof Date ? r.updatedAt.toISOString() : (r.updatedAt as string),
    kind,
    perUnit: normPerUnit(r.perUnit),
    required: Number(r.required) === 1 && kind === "component",
    minAlert: r.minAlert === null || r.minAlert === undefined ? null : Number(r.minAlert),
  };
}

const SELECT_ITEM = `SELECT "id", "name", "count", "notes", "updatedAt", "kind", "perUnit", "required", "minAlert" FROM "Inventory"`;

export async function listItems(): Promise<InvItem[]> {
  await ensureInventorySchema();
  const rows = await prisma.$queryRawUnsafe<RawItem[]>(`${SELECT_ITEM} ORDER BY "name" COLLATE NOCASE ASC`);
  return rows.map(toItem);
}

export function bomLines(items: InvItem[]): BomLine[] {
  return items
    .filter((i) => i.kind === "component" && i.required)
    .map((i) => ({ id: i.id, name: i.name, count: i.count, perUnit: i.perUnit }));
}

/** Podsumowanie dla panelu / przyszlego Dashboardu. */
export interface InventorySummary {
  buildable: number;
  requiredCount: number;
  bottleneck: { id: string; name: string; enough: number } | null;
  limiting: { id: string; name: string }[];
  /** Gotowe kalkulatory (wiersz sklepu) — null gdy wiersza jeszcze nie ma. */
  stock: number | null;
  lowStock: { id: string; name: string; count: number; minAlert: number }[];
}

export function summarize(items: InvItem[]): InventorySummary {
  const b = computeBuildable(bomLines(items));
  const stockRow = items.find((i) => i.id === STOCK_ID);
  return {
    buildable: b.count,
    requiredCount: b.requiredCount,
    bottleneck: b.bottleneck,
    limiting: b.limiting,
    stock: stockRow ? stockRow.count : null,
    lowStock: items
      .filter((i) => i.kind === "component" && i.minAlert !== null && i.count <= i.minAlert)
      .map((i) => ({ id: i.id, name: i.name, count: i.count, minAlert: i.minAlert as number })),
  };
}

// ---------------------------------------------------------------------------
// Dziennik ruchow
// ---------------------------------------------------------------------------

type Tx = Pick<typeof prisma, "$executeRaw" | "$queryRaw">;

export async function logMovement(
  tx: Tx,
  m: { itemId: string; itemName: string; delta: number; countAfter: number; reason: MovementReason; actor: string; note?: string | null },
): Promise<void> {
  if (m.delta === 0) return;
  await tx.$executeRaw`
    INSERT INTO "InventoryMovement" ("id", "itemId", "itemName", "delta", "countAfter", "reason", "actor", "note", "createdAt")
    VALUES (${randomUUID()}, ${m.itemId}, ${m.itemName}, ${m.delta}, ${m.countAfter}, ${m.reason}, ${m.actor},
            ${m.note ?? null}, ${Date.now()})`;
}

export interface MovementRow {
  id: string; itemId: string; itemName: string; delta: number; countAfter: number;
  reason: MovementReason; actor: string; note: string | null; createdAt: number;
}

export async function listMovements(limit = 30): Promise<MovementRow[]> {
  await ensureInventorySchema();
  const n = Math.min(200, Math.max(1, Math.floor(limit) || 30));
  const rows = await prisma.$queryRaw<
    { id: string; itemId: string; itemName: string; delta: number | bigint; countAfter: number | bigint; reason: string; actor: string; note: string | null; createdAt: number | bigint }[]
  >`SELECT "id", "itemId", "itemName", "delta", "countAfter", "reason", "actor", "note", "createdAt"
    FROM "InventoryMovement" ORDER BY "createdAt" DESC, "rowid" DESC LIMIT ${n}`;
  return rows.map((r) => ({
    id: r.id, itemId: r.itemId, itemName: r.itemName, delta: Number(r.delta), countAfter: Number(r.countAfter),
    reason: r.reason as MovementReason, actor: r.actor, note: r.note, createdAt: Number(r.createdAt),
  }));
}

/** Zmiana stanu o delta (min. 0) z wpisem do dziennika — w jednej transakcji. Zwraca nowy stan. */
export async function adjustCount(
  id: string,
  change: { delta: number } | { set: number },
  reason: MovementReason,
  actor: string,
  patch: { name?: string; notes?: string | null } = {},
): Promise<{ count: number; applied: number } | null> {
  await ensureInventorySchema();
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRawUnsafe<RawItem[]>(`${SELECT_ITEM} WHERE "id" = ? LIMIT 1`, id);
    if (rows.length === 0) return null;
    const cur = toItem(rows[0]);
    const next = "delta" in change ? Math.max(0, cur.count + change.delta) : Math.max(0, change.set);
    const name = patch.name ?? cur.name;
    const notes = patch.notes === undefined ? cur.notes : patch.notes;
    await tx.$executeRaw`
      UPDATE "Inventory" SET "name" = ${name}, "count" = ${next}, "notes" = ${notes}, "updatedAt" = CURRENT_TIMESTAMP
      WHERE "id" = ${id}`;
    await logMovement(tx, { itemId: id, itemName: name, delta: next - cur.count, countAfter: next, reason, actor });
    return { count: next, applied: next - cur.count };
  });
}

// ---------------------------------------------------------------------------
// "Zlozono N" — atomowo
// ---------------------------------------------------------------------------

export class BuildShortageError extends Error {
  constructor(public missing: { id: string; name: string; need: number; have: number; short: number }[]) {
    super("Za mało części");
  }
}

export interface BuildResult {
  built: number;
  stock: number;
  deducted: { id: string; name: string; delta: number; countAfter: number }[];
}

/**
 * Odejmuje od kazdej wymaganej czesci N*perUnit i dodaje N do wiersza sklepu —
 * w jednej transakcji. Odjecie jest warunkowe (count >= potrzeba), wiec nawet
 * rownolegle wywolania nie zejda ponizej zera; brak czesci = rollback + BuildShortageError.
 */
export async function buildUnits(n: number, actor: string): Promise<BuildResult> {
  await ensureInventorySchema();
  const qty = Math.floor(n);
  if (!Number.isFinite(qty) || qty < 1 || qty > 10000) throw new RangeError("Nieprawidłowa liczba sztuk");
  const note = `Złożono ${qty} szt.`;
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRawUnsafe<RawItem[]>(
      `${SELECT_ITEM} WHERE "kind" = 'component' AND "required" = 1 ORDER BY "name" COLLATE NOCASE ASC`
    );
    const parts = rows.map(toItem);
    if (parts.length === 0) throw new BuildShortageError([]);
    const deducted: BuildResult["deducted"] = [];
    const missing: ConstructorParameters<typeof BuildShortageError>[0] = [];
    for (const p of parts) {
      const need = qty * p.perUnit;
      const changed = await tx.$executeRaw`
        UPDATE "Inventory" SET "count" = "count" - ${need}, "updatedAt" = CURRENT_TIMESTAMP
        WHERE "id" = ${p.id} AND "count" >= ${need}`;
      if (changed === 0) {
        const now = await tx.$queryRaw<{ count: number | bigint }[]>`SELECT "count" FROM "Inventory" WHERE "id" = ${p.id}`;
        const have = Number(now[0]?.count ?? 0);
        missing.push({ id: p.id, name: p.name, need, have, short: Math.max(0, need - have) });
        continue;
      }
      const after = await tx.$queryRaw<{ count: number | bigint }[]>`SELECT "count" FROM "Inventory" WHERE "id" = ${p.id}`;
      const countAfter = Number(after[0].count);
      deducted.push({ id: p.id, name: p.name, delta: -need, countAfter });
      await logMovement(tx, { itemId: p.id, itemName: p.name, delta: -need, countAfter, reason: "build", actor, note });
    }
    if (missing.length > 0) throw new BuildShortageError(missing); // rollback calej transakcji

    await tx.$executeRaw`
      INSERT INTO "Inventory" ("id", "name", "count", "notes", "kind") VALUES (${STOCK_ID}, ${STOCK_NAME}, 0, NULL, 'product')
      ON CONFLICT("id") DO NOTHING`;
    await tx.$executeRaw`UPDATE "Inventory" SET "count" = "count" + ${qty}, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = ${STOCK_ID}`;
    const st = await tx.$queryRaw<{ count: number | bigint; name: string }[]>`SELECT "count", "name" FROM "Inventory" WHERE "id" = ${STOCK_ID}`;
    const stock = Number(st[0].count);
    await logMovement(tx, { itemId: STOCK_ID, itemName: st[0].name, delta: qty, countAfter: stock, reason: "build", actor, note });
    return { built: qty, stock, deducted };
  });
}
