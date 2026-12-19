import { NextRequest } from "next/server";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { disabledGuard, json, oauthError, param, preflight, PUBLIC_CORS, readParams } from "@/lib/mcp/http";
import { revokeToken } from "@/lib/mcp/oauth";

// RFC 7009 — unieważnienie tokena przez klienta. Odpowiedz 200 niezaleznie
// od tego, czy token istnial (nie zdradzamy stanu). Refresh token = cala zgoda.
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const off = disabledGuard();
  if (off) return off;
  const rl = rateLimit(`mcp-revoke:${clientIp(req)}`, 30, 60_000);
  if (!rl.ok) return oauthError("temporarily_unavailable", "Za dużo żądań.", 429);
  const p = await readParams(req);
  if (!p) return oauthError("invalid_request", "Nieprawidłowe body żądania.");
  const token = param(p, "token");
  if (!token) return oauthError("invalid_request", "Brak parametru token.");
  await revokeToken(token, param(p, "client_id") || null);
  return json({}, 200, PUBLIC_CORS);
}

export function OPTIONS() {
  return preflight();
}
