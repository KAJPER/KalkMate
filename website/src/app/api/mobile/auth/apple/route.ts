import { NextRequest } from "next/server";
import { signInWithApple } from "@/lib/appleSignIn";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { issueMobileSession, sanitizeDeviceName } from "@/lib/mobileSession";
import { mobileProfile } from "@/lib/mobileAccount";
import { mjson } from "@/lib/mobileApi";

// POST /api/mobile/auth/apple — Sign in with Apple (lib/appleSignIn.ts).
// Body: { identityToken, nonce, authorizationCode?, fullName?, deviceName? }
export async function POST(req: NextRequest) {
  try {
    const rl = rateLimit(`apple-login:${clientIp(req)}`, 30, 15 * 60_000);
    if (!rl.ok) {
      return mjson({ ok: false, code: "rate_limited", error: `Za dużo prób logowania. Spróbuj za ${Math.max(1, Math.ceil(rl.resetMs / 60000))} min.` }, 429);
    }
    const body = await req.json().catch(() => null);
    const r = await signInWithApple({
      identityToken: body?.identityToken,
      nonce: body?.nonce,
      authorizationCode: body?.authorizationCode,
      fullName: body?.fullName,
    });
    if (!r.ok) return mjson({ ok: false, code: r.reason, error: r.error }, r.status);
    const tokens = await issueMobileSession(r.userId, { method: "apple", deviceName: sanitizeDeviceName(body?.deviceName) });
    return mjson({ ok: true, created: r.created, ...tokens, user: await mobileProfile(r.userId) });
  } catch (e) {
    console.error("[mobile/auth/apple]", e);
    return mjson({ ok: false, error: "Server error" }, 500);
  }
}
