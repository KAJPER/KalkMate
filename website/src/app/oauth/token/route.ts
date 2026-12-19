import { NextRequest } from "next/server";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { disabledGuard, json, oauthError, param, preflight, PUBLIC_CORS, readParams } from "@/lib/mcp/http";
import { exchangeAuthCode, refreshTokens } from "@/lib/mcp/oauth";

// Token endpoint (OAuth 2.1): authorization_code (+PKCE) i refresh_token.
// Body: application/x-www-form-urlencoded (RFC 6749) — JSON tez akceptujemy.
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const off = disabledGuard();
  if (off) return off;
  const rl = rateLimit(`mcp-token:${clientIp(req)}`, 30, 60_000);
  if (!rl.ok) return oauthError("temporarily_unavailable", "Za dużo żądań — spróbuj za chwilę.", 429, { "Retry-After": String(Math.ceil(rl.resetMs / 1000)) });

  const p = await readParams(req);
  if (!p) return oauthError("invalid_request", "Nieprawidłowe body żądania.");
  if (param(p, "client_secret")) return oauthError("invalid_client", "Klienci publiczni nie używają client_secret.", 401);
  const grant = param(p, "grant_type");
  const clientId = param(p, "client_id");
  const resource = param(p, "resource") || null;

  let res;
  if (grant === "authorization_code") {
    res = await exchangeAuthCode({
      code: param(p, "code"), clientId, redirectUri: param(p, "redirect_uri"), codeVerifier: param(p, "code_verifier"), resource,
    });
  } else if (grant === "refresh_token") {
    res = await refreshTokens({ refreshToken: param(p, "refresh_token"), clientId, scope: param(p, "scope") || null, resource });
  } else {
    return oauthError("unsupported_grant_type", "Obsługiwane: authorization_code, refresh_token.");
  }
  if ("error" in res) return oauthError(res.error, res.error_description, res.error === "invalid_client" ? 401 : 400);
  return json(res, 200, PUBLIC_CORS);
}

export function OPTIONS() {
  return preflight();
}
