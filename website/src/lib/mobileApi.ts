// Wspolne elementy tras /api/mobile/** (aplikacja iOS): odpowiedzi JSON bez
// cache, 401 z naglowkiem WWW-Authenticate, uwierzytelnienie Bearer.

import { NextResponse, type NextRequest } from "next/server";
import { authenticateMobile, type MobileUser } from "./mobileSession";

export function mjson(body: unknown, status = 200, headers?: Record<string, string>): NextResponse {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

export function mobileUnauthorized(): NextResponse {
  return mjson({ ok: false, code: "unauthorized", error: "Sesja wygasła. Zaloguj się ponownie." }, 401, {
    "WWW-Authenticate": 'Bearer realm="kalkmate", error="invalid_token"',
  });
}

/** Uruchamia handler z zalogowanym uzytkownikiem aplikacji (albo zwraca 401). */
export async function withMobileUser(
  req: NextRequest,
  handler: (user: MobileUser) => Promise<NextResponse>,
): Promise<NextResponse> {
  let user: MobileUser | null = null;
  try {
    user = await authenticateMobile(req);
  } catch (e) {
    console.error("[mobile] auth failed:", e);
    return mjson({ ok: false, error: "Server error" }, 500);
  }
  if (!user) return mobileUnauthorized();
  try {
    return await handler(user);
  } catch (e) {
    console.error(`[mobile] ${req.method} ${new URL(req.url).pathname}`, e);
    return mjson({ ok: false, error: "Server error" }, 500);
  }
}
