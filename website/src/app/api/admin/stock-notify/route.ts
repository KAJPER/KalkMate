import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";
import { pendingCounts } from "@/lib/backInStock";

// GET /api/admin/stock-notify — ile osob czeka na powiadomienie o dostepnosci.
// { ok, total, products: [{ productKey, pending, oldestAt }] } — bez adresow e-mail.
export async function GET(req: NextRequest) {
  const authErr = await requireAdminAuth(req); if (authErr) return authErr;
  try {
    const products = await pendingCounts();
    const total = products.reduce((s, p) => s + p.pending, 0);
    return NextResponse.json({ ok: true, total, products });
  } catch (e) {
    console.error("[admin/stock-notify GET]", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
