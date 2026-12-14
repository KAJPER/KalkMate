import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";
import { bomLines, computeBuildable, computeShortages, listItems } from "@/lib/inventory";

// GET /api/admin/inventory/plan?target=20 — lista zakupow: ile czego brakuje,
// zeby zlozyc LACZNIE `target` kalkulatorow z obecnych czesci.
// -> { ok, target, buildable, missing:[{ id, name, perUnit, have, need, missing }] }
export async function GET(req: NextRequest) {
  const authErr = await requireAdminAuth(req); if (authErr) return authErr;
  try {
    const raw = Number(new URL(req.url).searchParams.get("target"));
    if (!Number.isInteger(raw) || raw < 0 || raw > 100000) {
      return NextResponse.json({ ok: false, error: "Nieprawidłowy cel" }, { status: 400 });
    }
    const lines = bomLines(await listItems());
    return NextResponse.json({
      ok: true,
      target: raw,
      buildable: computeBuildable(lines).count,
      missing: computeShortages(lines, raw),
    });
  } catch (e) {
    console.error("[admin/inventory/plan GET]", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
