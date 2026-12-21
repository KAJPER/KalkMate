import { NextRequest } from "next/server";
import { checkPasswordLogin } from "@/lib/auth";
import { clientIp } from "@/lib/rate-limit";
import { issueMobileSession, sanitizeDeviceName } from "@/lib/mobileSession";
import { mobileProfile } from "@/lib/mobileAccount";
import { mjson } from "@/lib/mobileApi";

// POST /api/mobile/auth/login — { email, password, deviceName? }
// Te same reguly co logowanie na www (lib/auth.ts checkPasswordLogin): limit
// prob per IP i e-mail, staly czas odpowiedzi, wymagany potwierdzony e-mail.
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const r = await checkPasswordLogin(body?.email, body?.password, clientIp(req));
    if (!r.ok) {
      const status = r.reason === "rate_limited" ? 429 : r.reason === "email_not_verified" ? 403 : r.reason === "missing" ? 400 : 401;
      return mjson(
        { ok: false, code: r.reason, error: r.error },
        status,
        r.retryAfterMs ? { "Retry-After": String(Math.ceil(r.retryAfterMs / 1000)) } : undefined,
      );
    }
    const tokens = await issueMobileSession(r.user.id, { method: "password", deviceName: sanitizeDeviceName(body?.deviceName) });
    return mjson({ ok: true, ...tokens, user: await mobileProfile(r.user.id) });
  } catch (e) {
    console.error("[mobile/auth/login]", e);
    return mjson({ ok: false, error: "Server error" }, 500);
  }
}
