import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";
import { listMovements } from "@/lib/inventory";

// GET /api/admin/inventory/movements?limit=30 — dziennik ruchow magazynowych (najnowsze pierwsze)
// -> { ok, movements:[{ id, itemId, itemName, delta, countAfter, reason: manual|build|edit, actor, note, createdAt (ms) }] }
export async function GET(req: NextRequest) {
  const authErr = await requireAdminAuth(req); if (authErr) return authErr;
  try {
    const limit = Number(new URL(req.url).searchParams.get("limit") ?? 30);
    return NextResponse.json({ ok: true, movements: await listMovements(limit) });
  } catch (e) {
    console.error("[admin/inventory/movements GET]", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
