import { NextRequest } from "next/server";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { disabledGuard, json, oauthError, preflight, PUBLIC_CORS, readParams } from "@/lib/mcp/http";
import { registerClient } from "@/lib/mcp/oauth";
import { writeAudit } from "@/lib/mcp/audit";

// RFC 7591 — dynamiczna rejestracja klienta (tak laczy sie claude.ai).
// Tylko klienci publiczni; redirect_uris wylacznie z listy dozwolonych
// (callback claude.ai/claude.com + loopback — patrz lib/mcp/config.ts).
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const off = disabledGuard();
  if (off) return off;
  const ip = clientIp(req);
  const rl = rateLimit(`mcp-register:${ip}`, 10, 60 * 60_000);
  if (!rl.ok) return oauthError("temporarily_unavailable", "Za dużo rejestracji — spróbuj później.", 429, { "Retry-After": String(Math.ceil(rl.resetMs / 1000)) });

  const body = await readParams(req);
  if (!body || body instanceof URLSearchParams) return oauthError("invalid_client_metadata", "Oczekiwano JSON (application/json).");
  const res = await registerClient(body, ip);
  if (!res.ok) {
    await writeAudit({ tool: "oauth.register", status: "denied", message: res.description, args: { redirect_uris: body.redirect_uris, client_name: body.client_name } });
    return oauthError(res.error, res.description);
  }
  const c = res.client;
  await writeAudit({ clientId: c.id, clientName: c.name, tool: "oauth.register", status: "info", args: { redirect_uris: c.redirectUris } });
  return json({
    client_id: c.id,
    client_id_issued_at: Math.floor(c.createdAt / 1000),
    client_name: c.name,
    redirect_uris: c.redirectUris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
    ...(c.clientUri ? { client_uri: c.clientUri } : {}),
  }, 201, PUBLIC_CORS);
}

export function OPTIONS() {
  return preflight();
}
