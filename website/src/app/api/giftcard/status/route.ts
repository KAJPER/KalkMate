import { NextRequest, NextResponse } from "next/server";
import { findGiftCardByRef, sendDateOf } from "@/lib/giftCards";

// GET /api/giftcard/status?ref=km-gift-<uuid> | pi_...
// Po powrocie z platnosci: czy karta oplacona. Bez kodu i bez danych osobowych
// (kod idzie tylko mailem do kupujacego).
export async function GET(request: NextRequest) {
  const ref = request.nextUrl.searchParams.get("ref") || "";
  const noStore = { headers: { "Cache-Control": "no-store" } };
  if (!/^(km-gift-[0-9a-f-]{36}|pi_[A-Za-z0-9]{10,64})$/.test(ref)) {
    return NextResponse.json({ ok: false }, { status: 404, ...noStore });
  }
  const card = await findGiftCardByRef(ref);
  if (!card) return NextResponse.json({ ok: false }, { status: 404, ...noStore });
  return NextResponse.json({
    ok: true,
    paid: !!card.paidAt && !card.voidedAt,
    amountCents: card.amountCents,
    sendDate: sendDateOf(card),
  }, noStore);
}
