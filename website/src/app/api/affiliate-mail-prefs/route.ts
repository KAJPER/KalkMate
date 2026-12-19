import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { getAffiliateMailPrefs, setAffiliateMailPrefs } from "@/lib/mailing/affiliateMailPrefs";

// Preferencje maili partnera (panel -> Partner -> Powiadomienia e-mail).
// GET: { ok, prefs: { summaries } }, POST { summaries: boolean }.

export const dynamic = "force-dynamic";

async function sessionUserId(): Promise<string | null> {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) return null;
  const u = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  return u?.id ?? null;
}

export async function GET() {
  const userId = await sessionUserId();
  if (!userId) return NextResponse.json({ ok: false, error: "Zaloguj sie." }, { status: 401 });
  return NextResponse.json({ ok: true, prefs: await getAffiliateMailPrefs(userId) });
}

export async function POST(req: NextRequest) {
  const userId = await sessionUserId();
  if (!userId) return NextResponse.json({ ok: false, error: "Zaloguj sie." }, { status: 401 });
  const rl = rateLimit(`affiliate-mail-prefs:${userId}`, 30, 60 * 60_000);
  if (!rl.ok) return NextResponse.json({ ok: false, error: "Za duzo zmian. Sprobuj pozniej." }, { status: 429 });
  const body = (await req.json().catch(() => null)) as { summaries?: unknown } | null;
  if (typeof body?.summaries !== "boolean") {
    return NextResponse.json({ ok: false, error: "Brak pola summaries." }, { status: 400 });
  }
  await setAffiliateMailPrefs(userId, { summaries: body.summaries });
  return NextResponse.json({ ok: true, prefs: { summaries: body.summaries } });
}
