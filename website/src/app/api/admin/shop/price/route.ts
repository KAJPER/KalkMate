import { NextRequest, NextResponse } from "next/server";
import { getAdminIdentity, requireOwnerAuth } from "@/lib/admin-auth";
import {
  DEFAULT_PRODUCT_CENTS, MAX_PRICE_CENTS, MIN_PRICE_CENTS,
  getPriceHistory, getProductCents, isValidPriceCents, setProductCents,
} from "@/lib/shopPrice";

// Cena kalkulatora (PLN i EUR) — TYLKO wlasciciel (requireOwnerAuth; moderator 403).
// GET  -> { cents: {pln, eur}, defaults, min, max, history: [...] }
// PUT  { pln: 69900, eur: 16900, reason?: "..." } -> to samo + changed
// Kwoty w groszach/centach (liczby calkowite). Platnosci w locie zachowuja
// cene z chwili utworzenia (lib/shopPrice.ts — zamrazanie i historia).

async function payload() {
  const [cents, history] = await Promise.all([getProductCents(), getPriceHistory(100)]);
  return { cents, defaults: DEFAULT_PRODUCT_CENTS, min: MIN_PRICE_CENTS, max: MAX_PRICE_CENTS, history };
}

export async function GET(request: NextRequest) {
  const authErr = await requireOwnerAuth(request); if (authErr) return authErr;
  try {
    return NextResponse.json(await payload());
  } catch (e) {
    console.error("[admin/shop/price GET]", e);
    return NextResponse.json({ error: "Błąd serwera." }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const authErr = await requireOwnerAuth(request); if (authErr) return authErr;
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Nieprawidłowy JSON." }, { status: 400 });
  }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Nieprawidłowe dane." }, { status: 400 });
  const { pln, eur } = body as { pln?: unknown; eur?: unknown };
  const range = `${MIN_PRICE_CENTS}–${MAX_PRICE_CENTS} (grosze/centy, liczba całkowita)`;
  if (!isValidPriceCents(pln)) return NextResponse.json({ error: `Cena PLN: ${range}.` }, { status: 400 });
  if (!isValidPriceCents(eur)) return NextResponse.json({ error: `Cena EUR: ${range}.` }, { status: 400 });
  const reason = body.reason == null ? "" : String(body.reason);
  if (reason.length > 300) return NextResponse.json({ error: "Powód: najwyżej 300 znaków." }, { status: 400 });

  try {
    const identity = await getAdminIdentity(request);
    const actor = `właściciel (sesja ${identity?.sessionId.slice(0, 8) ?? "?"})`;
    const entry = await setProductCents({ pln, eur }, { actor, reason });
    console.log(`[admin/shop/price] cena ${entry ? `zmieniona: ${JSON.stringify(entry.old)} -> ${JSON.stringify(entry.new)}` : "bez zmian"} (${actor})`);
    return NextResponse.json({ ...(await payload()), changed: !!entry });
  } catch (e) {
    console.error("[admin/shop/price PUT]", e);
    return NextResponse.json({ error: "Nie udało się zapisać ceny." }, { status: 500 });
  }
}
