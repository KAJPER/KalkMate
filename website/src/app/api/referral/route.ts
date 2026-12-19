import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  REFERRAL_DISCOUNT_PCT,
  REFERRAL_HOLD_DAYS,
  REFERRAL_REWARD_TOKENS,
  ensureReferralCode,
  grantDueReferralRewards,
  referralStats,
} from "@/lib/affiliates";

// "Polec znajomemu" — panel klienta (/panel -> Polec znajomemu).
// GET: kod (tworzony przy pierwszym wejsciu, jesli konto ma oplacone
// zamowienie), link, licznik polecen i zdobytych tokenow. Przy okazji
// przyznaje wlasne nalezne nagrody (gdyby cron/flow byl wylaczony).

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    const email = session?.user?.email;
    if (!email) return NextResponse.json({ ok: false, error: "Nie zalogowany" }, { status: 401 });
    const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (!user) return NextResponse.json({ ok: false, error: "Nie zalogowany" }, { status: 401 });

    await grantDueReferralRewards({ referrerId: user.id }).catch((e) => console.error("[referral GET] grant failed:", e));
    const code = await ensureReferralCode(user.id);
    const stats = await referralStats(user.id);
    return NextResponse.json({
      ok: true,
      code,
      eligible: !!code,
      shareUrl: code ? `https://kalkmate.pl/?ref=${code}` : null,
      stats: {
        friends: stats.friends,
        pending: stats.pending,
        granted: stats.granted,
        tokensEarned: stats.tokensEarned,
        tokensPending: stats.tokensPending,
        nextRewardAt: stats.nextRewardAt,
      },
      config: {
        discountPct: REFERRAL_DISCOUNT_PCT,
        holdDays: REFERRAL_HOLD_DAYS,
        rewardTokens: REFERRAL_REWARD_TOKENS,
      },
    });
  } catch (e) {
    console.error("[referral GET]", e);
    return NextResponse.json({ ok: false, error: "Server error" }, { status: 500 });
  }
}
