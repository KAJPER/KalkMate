import { NextRequest } from "next/server";
import { mobileReferral } from "@/lib/mobileAccount";
import { mjson, withMobileUser } from "@/lib/mobileApi";

export const dynamic = "force-dynamic";

// GET /api/mobile/referral — „Poleć znajomemu”: kod (po pierwszym opłaconym zamówieniu), link, statystyki.
export async function GET(req: NextRequest) {
  return withMobileUser(req, async (u) => mjson({ ok: true, ...(await mobileReferral(u.id)) }));
}
