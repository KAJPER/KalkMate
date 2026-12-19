import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAdminAuth } from "@/lib/admin-auth";
import { adminActor } from "@/lib/inventoryActor";
import { adjustCount, ensureInventorySchema, logMovement } from "@/lib/inventory";
import { backInStockTransition, triggerBackInStock } from "@/lib/mailing/flows/backInStock";

const STOCK_ID = "kalkmate-v1-stock";
const STOCK_NAME = "KalkMate v3.0 — stan magazynowy (strona główna)";

export async function GET(req: NextRequest) {
  const authErr = await requireAdminAuth(req); if (authErr) return authErr;
  try {
    const rows = await prisma.$queryRaw<{ count: number }[]>`
      SELECT count FROM Inventory WHERE id = ${STOCK_ID} LIMIT 1
    `;
    return NextResponse.json({ stock: rows.length > 0 ? rows[0].count : 11 });
  } catch (e) {
    console.error("[admin/stock GET]", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

// POST /api/admin/stock — ustaw stan (upsert)
// Body: { stock: number }
export async function POST(req: NextRequest) {
  const authErr = await requireAdminAuth(req); if (authErr) return authErr;
  try {
    const body = await req.json().catch(() => ({}));
    const stock = Math.max(0, Math.floor(Number(body?.stock)));
    if (!Number.isFinite(stock)) {
      return NextResponse.json({ error: "Nieprawidłowa wartość" }, { status: 400 });
    }

    await ensureInventorySchema();
    const actor = await adminActor(req);
    // Zmiana stanu gotowych kalkulatorow trafia do dziennika ruchow magazynu.
    const done = await adjustCount(STOCK_ID, { set: stock }, "edit", actor);
    if (!done) {
      await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`
          INSERT INTO Inventory (id, name, count, notes, kind) VALUES (${STOCK_ID}, ${STOCK_NAME}, ${stock}, NULL, 'product')
        `;
        await logMovement(tx, { itemId: STOCK_ID, itemName: STOCK_NAME, delta: stock, countAfter: stock, reason: "edit", actor });
      });
    }
    // Powrot z 0 na > 0 -> powiadomienia "Powiadom mnie" w tle (nie blokuje odpowiedzi).
    if (backInStockTransition(done ? done.count - done.applied : 0, stock)) triggerBackInStock();

    return NextResponse.json({ ok: true, stock });
  } catch (e) {
    console.error("[admin/stock POST]", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
