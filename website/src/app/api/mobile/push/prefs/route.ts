import { NextRequest } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import {
  CUSTOMER_PUSH_CATEGORIES, defaultPrefs, getCustomerDevice, isValidPushToken, listCustomerDevices, parsePushPlatform,
  pushConfigured, updateCustomerPrefs,
} from "@/lib/customerPush";
import { mjson, withMobileUser } from "@/lib/mobileApi";

// Ustawienia powiadomien push (kategorie) — lib/customerPush.ts.
//   GET ?token=&platform=  -> { ok, configured, registered, categories: ["orders","tokens","firmware"], prefs }
//                   (bez tokenu / nieznany token: ustawienia pierwszego telefonu konta albo domyslne;
//                   configured: dostawca platformy tego telefonu, dla niezarejestrowanego — z ?platform=)
//   PUT { token?, prefs: {orders?: bool, tokens?: bool, firmware?: bool} } -> { ok, prefs }
//                   (z tokenem — ten telefon; bez — wszystkie telefony konta)

export async function GET(req: NextRequest) {
  return withMobileUser(req, async (u) => {
    const token = req.nextUrl.searchParams.get("token");
    const device = isValidPushToken(token) ? await getCustomerDevice(token, u.id) : null;
    const prefs = device?.prefs ?? (await listCustomerDevices(u.id))[0]?.prefs ?? defaultPrefs();
    const platform = device?.platform ?? parsePushPlatform(req.nextUrl.searchParams.get("platform")) ?? "ios";
    return mjson({ ok: true, configured: pushConfigured(platform), registered: !!device, categories: CUSTOMER_PUSH_CATEGORIES, prefs });
  });
}

export async function PUT(req: NextRequest) {
  return withMobileUser(req, async (u) => {
    const rl = rateLimit(`mobile-push-prefs:${u.id}`, 60, 60 * 60_000);
    if (!rl.ok) return mjson({ ok: false, error: "Za dużo zmian. Spróbuj później." }, 429);
    const body = (await req.json().catch(() => null)) as { token?: unknown; prefs?: unknown } | null;
    if (!body || typeof body.prefs !== "object" || body.prefs === null || Array.isArray(body.prefs)) {
      return mjson({ ok: false, code: "bad_prefs", error: "Brak ustawień" }, 400);
    }
    let token: string | null = null;
    if (body.token !== undefined && body.token !== null) {
      if (!isValidPushToken(body.token)) return mjson({ ok: false, code: "bad_token", error: "Nieprawidłowy token urządzenia" }, 400);
      token = body.token;
    }
    const prefs = await updateCustomerPrefs(u.id, body.prefs, token);
    if (!prefs) return mjson({ ok: false, code: "not_registered", error: "Telefon nie jest zarejestrowany" }, 404);
    return mjson({ ok: true, prefs });
  });
}
