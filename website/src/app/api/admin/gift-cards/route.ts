import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";
import { listGiftCards, voidGiftCard } from "@/lib/giftCards";

// GET /api/admin/gift-cards[?pending=1&limit=300] — lista kart podarunkowych
// (domyslnie tylko oplacone; pending=1 = takze porzucone/nieoplacone).
export async function GET(req: NextRequest) {
  const authErr = await requireAdminAuth(req); if (authErr) return authErr;
  try {
    const q = req.nextUrl.searchParams;
    const cards = await listGiftCards({
      includePending: q.get("pending") === "1",
      limit: Number(q.get("limit")) || undefined,
    });
    const paid = cards.filter((c) => c.paidAt && !c.voidedAt);
    return NextResponse.json({
      ok: true,
      cards,
      summary: {
        paid: paid.length,
        paidCents: paid.reduce((s, c) => s + c.amountCents, 0),
        awaitingDelivery: paid.filter((c) => !c.sentAt).length,
        used: paid.filter((c) => c.couponUsed).length,
      },
    });
  } catch (e) {
    console.error("[admin/gift-cards GET]", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

// POST /api/admin/gift-cards  { id, action: "void" }
// Uniewaznienie (np. po zwrocie platnosci): kupon nieaktywny, mail do
// obdarowanego nie pojdzie (jesli jeszcze nie poszedl).
export async function POST(req: NextRequest) {
  const authErr = await requireAdminAuth(req); if (authErr) return authErr;
  const body = await req.json().catch(() => ({}));
  const id = typeof body?.id === "string" ? body.id : "";
  if (!id || body?.action !== "void") {
    return NextResponse.json({ error: "Podaj id i action: \"void\"." }, { status: 400 });
  }
  try {
    const ok = await voidGiftCard(id);
    if (!ok) return NextResponse.json({ error: "Nie znaleziono karty albo już unieważniona." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[admin/gift-cards POST]", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
