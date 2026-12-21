import { NextRequest } from "next/server";
import { mobileTokens } from "@/lib/mobileAccount";
import { mjson, withMobileUser } from "@/lib/mobileApi";

// GET /api/mobile/tokens — saldo tokenow AI, doladowania i zuzycie (rozwiazania dziennie).
// Tylko odczyt: aplikacja iOS nie sprzedaje tokenow (wytyczne App Store 3.1.1).
export async function GET(req: NextRequest) {
  return withMobileUser(req, async (u) => mjson({ ok: true, ...(await mobileTokens(u.id)) }));
}
