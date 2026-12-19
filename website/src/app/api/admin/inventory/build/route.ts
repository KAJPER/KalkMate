import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";
import { adminActor } from "@/lib/inventoryActor";
import { BuildShortageError, buildUnits } from "@/lib/inventory";
import { backInStockTransition, triggerBackInStock } from "@/lib/mailing/flows/backInStock";

// POST /api/admin/inventory/build — "Zlozono N"
// Body: { quantity: number }  (1..10000)
// W jednej transakcji: kazda wymagana czesc -N*perUnit, gotowe kalkulatory
// (kalkmate-v1-stock) +N, wpisy "build" w dzienniku. Brak czesci -> 409:
//   { ok:false, error, missing:[{ id, name, need, have, short }] }
export async function POST(req: NextRequest) {
  const authErr = await requireAdminAuth(req); if (authErr) return authErr;
  try {
    const body = await req.json().catch(() => ({}));
    const qty = Number(body?.quantity ?? body?.count);
    if (!Number.isInteger(qty) || qty < 1 || qty > 10000) {
      return NextResponse.json({ ok: false, error: "Podaj liczbę złożonych sztuk (1–10000)" }, { status: 400 });
    }
    const actor = await adminActor(req);
    const r = await buildUnits(qty, actor);
    // Gotowe kalkulatory wrocily z 0 na > 0 -> powiadomienia "Powiadom mnie" w tle.
    if (backInStockTransition(r.stock - r.built, r.stock)) triggerBackInStock();
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    if (e instanceof BuildShortageError) {
      const error = e.missing.length === 0
        ? "Brak wymaganych części w magazynie — oznacz części jako wymagane."
        : "Brakuje: " + e.missing.map((m) => `${m.name} (brak ${m.short})`).join(", ");
      return NextResponse.json({ ok: false, error, missing: e.missing }, { status: 409 });
    }
    console.error("[admin/inventory/build POST]", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
