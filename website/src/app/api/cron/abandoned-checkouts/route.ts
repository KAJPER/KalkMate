import { NextRequest, NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "crypto";
import { sendAbandonedCheckoutReminders } from "@/lib/abandonedCheckouts";

// GET /api/cron/abandoned-checkouts — reczne uruchomienie / test przypomnien
// o porzuconych platnosciach Stripe (lib/abandonedCheckouts.ts). Normalnie job
// chodzi co godzine w /api/cron/tracking; ten endpoint jest do sprawdzenia
// "na sucho" przed/po wdrozeniu:
//
//   curl -H "x-cron-secret: $CRON_SECRET" "https://kalkmate.pl/api/cron/abandoned-checkouts?dryRun=1"
//
// dryRun=1 (domyslnie!) = nic nie zapisuje i nic nie wysyla — tylko odpytuje
// Stripe o status PI i zwraca, do kogo poszloby przypomnienie (maskowane
// adresy). Prawdziwa wysylka wymaga jawnego ?dryRun=0 (ten sam atomowy
// "claim" co w cronie — rownolegle uruchomienie nie wysle podwojnie).
// Auth jak /api/cron/tracking: naglowek x-cron-secret (nie parametr URL).

const CRON_SECRET = process.env.CRON_SECRET || "";

function secretMatches(given: string | null): boolean {
  if (!CRON_SECRET || !given) return false;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(CRON_SECRET).digest();
  return timingSafeEqual(a, b);
}

export async function GET(req: NextRequest) {
  if (!secretMatches(req.headers.get("x-cron-secret"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const dryRun = req.nextUrl.searchParams.get("dryRun") !== "0";
  try {
    const result = await sendAbandonedCheckoutReminders({ dryRun });
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    console.error("[cron/abandoned-checkouts]", e);
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
