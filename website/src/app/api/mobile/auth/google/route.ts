import { NextRequest } from "next/server";
import { signInWithGoogle } from "@/lib/googleSignIn";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { issueMobileSession, sanitizeDeviceName } from "@/lib/mobileSession";
import { mobileProfile } from "@/lib/mobileAccount";
import { mjson } from "@/lib/mobileApi";

// POST /api/mobile/auth/google — logowanie Google w aplikacji Android (lib/googleSignIn.ts).
// Body: { idToken, nonce, deviceName? }
export async function POST(req: NextRequest) {
  try {
    const rl = rateLimit(`google-login:${clientIp(req)}`, 30, 15 * 60_000);
    if (!rl.ok) {
      return mjson({ ok: false, code: "rate_limited", error: `Za dużo prób logowania. Spróbuj za ${Math.max(1, Math.ceil(rl.resetMs / 60000))} min.` }, 429);
    }
    const body = await req.json().catch(() => null);
    const r = await signInWithGoogle({ idToken: body?.idToken, nonce: body?.nonce });
    if (!r.ok) return mjson({ ok: false, code: r.reason, error: r.error }, r.status);
    const tokens = await issueMobileSession(r.userId, { method: "google", deviceName: sanitizeDeviceName(body?.deviceName) });
    return mjson({ ok: true, created: r.created, ...tokens, user: await mobileProfile(r.userId) });
  } catch (e) {
    console.error("[mobile/auth/google]", e);
    return mjson({ ok: false, error: "Server error" }, 500);
  }
}
