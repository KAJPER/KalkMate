import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAdminAuth } from "@/lib/admin-auth";
import { adminActor } from "@/lib/inventoryActor";
import {
  STOCK_ID, adjustCount, ensureInventorySchema, listItems, logMovement, normPerUnit,
  summarize, type InventoryKind,
} from "@/lib/inventory";
import { backInStockTransition, triggerBackInStock } from "@/lib/mailing/flows/backInStock";

// Inventory NIE jest w Prisma schemie (kolumny tylko w sqlite) — wszystko raw SQL.
// Tabela: id TEXT PK, name TEXT, count INT, notes TEXT, updatedAt DATETIME
// + (runtime, lib/inventory.ts): kind ("component"|"product"|"other"), perUnit INT,
// required INT 0/1, minAlert INT NULL. Dziennik ruchow: tabela InventoryMovement.
//
// Pod-trasy (dziedzicza uprawnienie sekcji "inventory"):
//   POST /api/admin/inventory/build      — "Zlozono N" (atomowo)
//   GET  /api/admin/inventory/plan       — lista zakupow dla celu N
//   GET  /api/admin/inventory/movements  — dziennik ruchow

// Wiersz stanu magazynowego produktu, z ktorego czyta sklep (/api/stock,
// /api/admin/stock) — nie wolno go usunac z panelu.
const PROTECTED_IDS = new Set([STOCK_ID]);

function slugify(s: string) {
  return s
    .toLowerCase()
    .replace(/ł/g, "l")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48) || `item-${Date.now()}`;
}

function parseKind(v: unknown): InventoryKind | undefined {
  // "product" to wylacznie wiersz sklepu — nie da sie go nadac innym pozycjom.
  return v === "component" || v === "other" ? v : undefined;
}

function parseMinAlert(v: unknown): number | null | undefined {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function truthy(v: unknown): boolean {
  return v === true || v === 1 || v === "1" || v === "true";
}

// GET /api/admin/inventory — lista pozycji magazynu + podsumowanie "ile mozna zlozyc"
export async function GET(req: NextRequest) {
  const authErr = await requireAdminAuth(req); if (authErr) return authErr;
  try {
    const rows = await listItems();
    const totalUnits = rows.reduce((sum, r) => sum + (r.count || 0), 0);
    return NextResponse.json({
      ok: true,
      items: rows,
      stats: { totalItems: rows.length, totalUnits },
      // buildable + bottleneck dla Dashboardu: summary.buildable, summary.bottleneck
      summary: summarize(rows),
    });
  } catch (e) {
    console.error("[admin/inventory GET]", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

// POST /api/admin/inventory — dodaj nowa pozycje
// Body: { name, count?, notes?, kind?: "component"|"other", perUnit?, required?, minAlert? }
export async function POST(req: NextRequest) {
  const authErr = await requireAdminAuth(req); if (authErr) return authErr;
  try {
    await ensureInventorySchema();
    const body = await req.json().catch(() => ({}));
    const name = String(body?.name || "").trim();
    if (!name) return NextResponse.json({ ok: false, error: "Brak nazwy" }, { status: 400 });
    const count = Number.isFinite(Number(body?.count)) ? Math.max(0, Math.floor(Number(body.count))) : 0;
    const notes = body?.notes ? String(body.notes).trim().slice(0, 500) : null;
    const kind = parseKind(body?.kind) ?? "other";
    const perUnit = normPerUnit(body?.perUnit);
    // Czesc domyslnie jest wymagana do zlozenia kalkulatora.
    const required = kind === "component" && (body?.required === undefined ? true : truthy(body.required));
    const minAlert = kind === "component" ? (parseMinAlert(body?.minAlert) ?? null) : null;
    const actor = await adminActor(req);

    // Wygeneruj unikalne id (slug). Jezeli istnieje, dorzuc suffix.
    let id = slugify(name);
    let suffix = 1;
    while (true) {
      const exists = await prisma.$queryRaw<{ id: string }[]>`
        SELECT id FROM Inventory WHERE id = ${id} LIMIT 1
      `;
      if (exists.length === 0) break;
      suffix++;
      id = `${slugify(name)}-${suffix}`;
      if (suffix > 50) {
        id = `item-${Date.now()}`;
        break;
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        INSERT INTO Inventory (id, name, count, notes, kind, perUnit, required, minAlert)
        VALUES (${id}, ${name}, ${count}, ${notes}, ${kind}, ${perUnit}, ${required ? 1 : 0}, ${minAlert})
      `;
      await logMovement(tx, { itemId: id, itemName: name, delta: count, countAfter: count, reason: "manual", actor, note: "Nowa pozycja" });
    });
    return NextResponse.json({ ok: true, id });
  } catch (e) {
    console.error("[admin/inventory POST]", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

// PATCH /api/admin/inventory?id=... — zmien pozycje
// Body: { count?, name?, notes?, delta?, kind?, perUnit?, required?, minAlert? (null = bez progu) }
// delta = inkrement/dekrement (np. +1, -1) — wygodne dla przyciskow (ruch "manual");
// count = ustawienie wprost (ruch "edit"). Kazda zmiana stanu trafia do dziennika.
export async function PATCH(req: NextRequest) {
  const authErr = await requireAdminAuth(req); if (authErr) return authErr;
  try {
    await ensureInventorySchema();
    const id = new URL(req.url).searchParams.get("id");
    if (!id) return NextResponse.json({ ok: false, error: "Brak id" }, { status: 400 });

    const body = await req.json().catch(() => ({}));
    const existing = await prisma.$queryRaw<{ id: string; name: string; notes: string | null }[]>`
      SELECT id, name, notes FROM Inventory WHERE id = ${id} LIMIT 1
    `;
    if (existing.length === 0) {
      return NextResponse.json({ ok: false, error: "Nie znaleziono" }, { status: 404 });
    }
    const row = existing[0];
    const actor = await adminActor(req);

    const newName = body?.name !== undefined ? String(body.name).trim().slice(0, 100) || row.name : row.name;
    const newNotes = body?.notes !== undefined
      ? (String(body.notes).trim().slice(0, 500) || null)
      : row.notes;

    // Metadane BOM (nie dotyczy wiersza sklepu — on jest zawsze "product").
    if (id !== STOCK_ID) {
      const kind = parseKind(body?.kind);
      if (kind) {
        await prisma.$executeRaw`UPDATE Inventory SET kind = ${kind} WHERE id = ${id}`;
        if (kind === "other") await prisma.$executeRaw`UPDATE Inventory SET required = 0, minAlert = NULL WHERE id = ${id}`;
      }
      if (body?.perUnit !== undefined) {
        await prisma.$executeRaw`UPDATE Inventory SET perUnit = ${normPerUnit(body.perUnit)} WHERE id = ${id}`;
      }
      if (body?.required !== undefined) {
        await prisma.$executeRaw`UPDATE Inventory SET required = ${truthy(body.required) ? 1 : 0} WHERE id = ${id} AND kind = 'component'`;
      }
      const minAlert = parseMinAlert(body?.minAlert);
      if (minAlert !== undefined) {
        await prisma.$executeRaw`UPDATE Inventory SET minAlert = ${minAlert} WHERE id = ${id}`;
      }
    }

    const patch = { name: newName, notes: newNotes };
    let res;
    if (body?.delta !== undefined && body?.delta !== null && Number.isFinite(Number(body.delta))) {
      // Atomowo w transakcji — dwa szybkie klikniecia +1/-1 (albo dwie karty) nie gubia zmiany.
      res = await adjustCount(id, { delta: Math.trunc(Number(body.delta)) }, "manual", actor, patch);
    } else if (body?.count !== undefined && body?.count !== null && Number.isFinite(Number(body.count))) {
      res = await adjustCount(id, { set: Math.floor(Number(body.count)) }, "edit", actor, patch);
    } else {
      res = await adjustCount(id, { delta: 0 }, "edit", actor, patch); // sama nazwa/notatka
    }
    if (!res) return NextResponse.json({ ok: false, error: "Nie znaleziono" }, { status: 404 });
    // Wiersz sklepu wrocil z 0 na > 0 -> powiadomienia "Powiadom mnie" w tle.
    if (id === STOCK_ID && backInStockTransition(res.count - res.applied, res.count)) triggerBackInStock();
    return NextResponse.json({ ok: true, id, count: res.count });
  } catch (e) {
    console.error("[admin/inventory PATCH]", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

// DELETE /api/admin/inventory?id=... — usun pozycje
export async function DELETE(req: NextRequest) {
  const authErr = await requireAdminAuth(req); if (authErr) return authErr;
  try {
    const id = new URL(req.url).searchParams.get("id");
    if (!id) return NextResponse.json({ ok: false, error: "Brak id" }, { status: 400 });
    if (PROTECTED_IDS.has(id)) {
      return NextResponse.json(
        { ok: false, error: "Tej pozycji nie można usunąć — z niej sklep czyta stan magazynowy produktu." },
        { status: 400 }
      );
    }
    await prisma.$executeRaw`DELETE FROM Inventory WHERE id = ${id}`;
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[admin/inventory DELETE]", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
