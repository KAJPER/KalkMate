import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { createAffiliateCode } from "@/lib/affiliates";
import { affiliateSummary } from "@/lib/affiliatePanel";

// Program partnerski — panel klienta (/panel -> Partner).
// GET: kod, poziom, saldo, historia prowizji i wyplat.
// POST { code }: utworzenie wlasnego kodu (raz na konto).

export const dynamic = "force-dynamic";

async function sessionUser() {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) return null;
  return prisma.user.findUnique({ where: { email }, select: { id: true, email: true, emailVerified: true } });
}

export async function GET() {
  try {
    const user = await sessionUser();
    if (!user) return NextResponse.json({ ok: false, error: "Nie zalogowany" }, { status: 401 });
    return NextResponse.json({ ok: true, ...(await affiliateSummary(user.id)) });
  } catch (e) {
    console.error("[user/affiliate GET]", e);
    return NextResponse.json({ ok: false, error: "Server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await sessionUser();
    if (!user) return NextResponse.json({ ok: false, error: "Nie zalogowany" }, { status: 401 });
    if (!user.emailVerified) {
      return NextResponse.json({ ok: false, error: "Najpierw potwierdz adres e-mail." }, { status: 403 });
    }
    const rl = rateLimit(`affiliate-create:${user.id}`, 10, 60 * 60_000);
    if (!rl.ok) {
      return NextResponse.json(
        { ok: false, error: `Za duzo prob. Sprobuj za ${Math.ceil(rl.resetMs / 60_000)} min.` },
        { status: 429 }
      );
    }
    const body = await request.json().catch(() => ({}));
    const res = await createAffiliateCode(user.id, typeof body?.code === "string" ? body.code : "");
    if (!res.ok) {
      return NextResponse.json(
        { ok: false, reason: res.reason, error: res.error },
        { status: res.reason === "format" ? 400 : 409 }
      );
    }
    return NextResponse.json({ ok: true, code: res.code, shareUrl: `https://kalkmate.pl/?ref=${res.code}` });
  } catch (e) {
    console.error("[user/affiliate POST]", e);
    return NextResponse.json({ ok: false, error: "Server error" }, { status: 500 });
  }
}
