import { NextRequest } from "next/server";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { refreshMobileSession } from "@/lib/mobileSession";
import { mjson } from "@/lib/mobileApi";

// POST /api/mobile/auth/refresh — { refreshToken } → nowa para tokenow (stary refresh przestaje dzialac).
export async function POST(req: NextRequest) {
  try {
    const rl = rateLimit(`mobile-refresh:${clientIp(req)}`, 120, 15 * 60_000);
    if (!rl.ok) return mjson({ ok: false, code: "rate_limited", error: "Za dużo prób. Spróbuj za chwilę." }, 429);
    const body = await req.json().catch(() => null);
    const r = await refreshMobileSession(body?.refreshToken);
    if (!r.ok) return mjson({ ok: false, code: "invalid_refresh", error: r.error }, 401);
    return mjson({ ok: true, ...r.tokens });
  } catch (e) {
    console.error("[mobile/auth/refresh]", e);
    return mjson({ ok: false, error: "Server error" }, 500);
  }
}
