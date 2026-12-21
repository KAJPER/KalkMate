import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { requestAffiliateRedeem } from "@/lib/affiliatePanel";

// POST /api/user/affiliate/redeem
// Body: { kind: "tokens" | "cash", amountCents, iban?, holder?, adult? }
// Tokeny trafiaja na konto od razu; wyplata na konto = zlecenie dla admina
// (/admin/partnerzy, przelew reczny).

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const email = session?.user?.email;
    if (!email) return NextResponse.json({ ok: false, error: "Nie zalogowany" }, { status: 401 });
    const user = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true, emailVerified: true } });
    if (!user) return NextResponse.json({ ok: false, error: "Nie zalogowany" }, { status: 401 });

    const body = await request.json().catch(() => ({}));
    const r = await requestAffiliateRedeem(user, body);
    if (!r.ok) {
      return NextResponse.json(
        { ok: false, ...("reason" in r ? { reason: r.reason } : {}), error: r.error },
        { status: r.status },
      );
    }
    return NextResponse.json(r);
  } catch (e) {
    console.error("[user/affiliate/redeem]", e);
    return NextResponse.json({ ok: false, error: "Server error" }, { status: 500 });
  }
}
