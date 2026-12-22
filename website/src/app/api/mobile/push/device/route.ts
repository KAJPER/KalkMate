import { NextRequest } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import {
  isValidPlatformToken, isValidPushToken, parsePushPlatform, pushConfigured, registerCustomerDevice, unregisterCustomerDevice,
} from "@/lib/customerPush";
import { mjson, withMobileUser } from "@/lib/mobileApi";

// Telefon klienta do powiadomien push (iOS: APNs, Android: FCM) — lib/customerPush.ts.
//   POST   { token, platform?: "ios"|"android", env?: "sandbox"|"production", bundle?, lang?: "pl"|"en",
//            prefs?: {orders?, tokens?, firmware?} }   (env, bundle — tylko iOS)
//          -> { ok, configured, device: { token, platform, env, lang, prefs, createdAt, lastSeenAt } }
//          Wolane przy kazdym starcie aplikacji z sesja; bez prefs zachowuje ustawienia.
//          Telefon jest powiazany z sesja aplikacji — wylogowanie go usuwa.
//   DELETE { token } albo ?token= -> { ok, removed } (przed wylogowaniem)

function badToken() {
  return mjson({ ok: false, code: "bad_token", error: "Nieprawidłowy token urządzenia" }, 400);
}

export async function POST(req: NextRequest) {
  return withMobileUser(req, async (u) => {
    const rl = rateLimit(`mobile-push-reg:${u.id}`, 60, 60 * 60_000);
    if (!rl.ok) return mjson({ ok: false, error: "Za dużo prób. Spróbuj później." }, 429);
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const platform = parsePushPlatform(body?.platform);
    if (!platform) return mjson({ ok: false, code: "bad_platform", error: "Nieznana platforma" }, 400);
    if (!body || !isValidPlatformToken(platform, body.token)) return badToken();
    const device = await registerCustomerDevice({
      token: body.token, platform, userId: u.id, sessionId: u.sessionId,
      env: body.env, bundle: body.bundle, lang: body.lang, prefs: body.prefs,
    });
    return mjson({ ok: true, configured: pushConfigured(platform), device });
  });
}

export async function DELETE(req: NextRequest) {
  return withMobileUser(req, async (u) => {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const token = typeof body?.token === "string" ? body.token : req.nextUrl.searchParams.get("token");
    if (!isValidPushToken(token)) return badToken();
    const removed = await unregisterCustomerDevice(token, u.id);
    return mjson({ ok: true, removed });
  });
}
