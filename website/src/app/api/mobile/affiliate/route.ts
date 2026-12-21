import { NextRequest } from "next/server";
import { affiliateSummary } from "@/lib/affiliatePanel";
import { mjson, withMobileUser } from "@/lib/mobileApi";

export const dynamic = "force-dynamic";

// GET /api/mobile/affiliate — program partnerski (kod, poziom, saldo, prowizje, wyplaty). Jak panel www.
export async function GET(req: NextRequest) {
  return withMobileUser(req, async (u) => mjson({ ok: true, ...(await affiliateSummary(u.id)) }));
}
