import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { requestAffiliateRedeem } from "@/lib/affiliatePanel";
import { mjson, withMobileUser } from "@/lib/mobileApi";

export const dynamic = "force-dynamic";

// POST /api/mobile/affiliate/redeem — { kind: "tokens" | "cash", amountCents, iban?, holder?, adult? }
// Ta sama logika co panel www (lib/affiliatePanel.ts).
export async function POST(req: NextRequest) {
  return withMobileUser(req, async (u) => {
    const user = await prisma.user.findUnique({ where: { id: u.id }, select: { id: true, email: true, emailVerified: true } });
    if (!user) return mjson({ ok: false, code: "unauthorized", error: "Konto nie istnieje" }, 401);
    const body = await req.json().catch(() => ({}));
    const r = await requestAffiliateRedeem(user, body);
    if (!r.ok) return mjson({ ok: false, ...("reason" in r ? { reason: r.reason } : {}), error: r.error }, r.status);
    return mjson(r);
  });
}
