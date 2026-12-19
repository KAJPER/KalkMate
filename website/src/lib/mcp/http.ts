// Wspolne odpowiedzi HTTP dla endpointow OAuth / metadanych / MCP.

import { NextResponse } from "next/server";
import { mcpEnabled, issuerUrl, resourceMetadataUrl, resourceUrl } from "./config";
import { ALL_SCOPES, MCP_SCOPES, OFFLINE_ACCESS } from "./scopes";

export const NO_STORE = { "Cache-Control": "no-store", Pragma: "no-cache" } as const;

/** Publiczne endpointy OAuth wolaja tez klienci przegladarkowi (MCP Inspector) — CORS bez ciasteczek. */
export const PUBLIC_CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, MCP-Protocol-Version",
  "Access-Control-Max-Age": "600",
} as const;

export function notFound(): NextResponse {
  return new NextResponse("Not Found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", ...NO_STORE } });
}

/** null = MCP wlaczone; inaczej gotowa odpowiedz 404 (MCP_ENABLED != 1). */
export function disabledGuard(): NextResponse | null {
  return mcpEnabled() ? null : notFound();
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): NextResponse {
  return NextResponse.json(body, { status, headers: { ...NO_STORE, ...headers } });
}

export function oauthError(error: string, description: string, status = 400, extra: Record<string, string> = {}): NextResponse {
  return json({ error, error_description: description }, status, { ...PUBLIC_CORS, ...extra });
}

export function preflight(): NextResponse {
  if (!mcpEnabled()) return notFound();
  return new NextResponse(null, { status: 204, headers: PUBLIC_CORS });
}

/** RFC 9728 — Protected Resource Metadata. */
export function protectedResourceMetadata() {
  return {
    resource: resourceUrl(),
    authorization_servers: [issuerUrl()],
    scopes_supported: [...ALL_SCOPES],
    bearer_methods_supported: ["header"],
    resource_name: "KalkMate — sklep (marketing i statystyki)",
    resource_documentation: `${issuerUrl()}/pomoc`,
  };
}

/** RFC 8414 — Authorization Server Metadata. */
export function authorizationServerMetadata() {
  const iss = issuerUrl();
  return {
    issuer: iss,
    authorization_endpoint: `${iss}/oauth/authorize`,
    token_endpoint: `${iss}/oauth/token`,
    registration_endpoint: `${iss}/oauth/register`,
    revocation_endpoint: `${iss}/oauth/revoke`,
    scopes_supported: [...ALL_SCOPES, OFFLINE_ACCESS],
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    code_challenge_methods_supported: ["S256"],
    authorization_response_iss_parameter_supported: true,
    service_documentation: `${iss}/pomoc`,
    // Opisy zakresow (niestandardowe pole, pomocne przy debugowaniu).
    "x-kalkmate-scopes": MCP_SCOPES,
  };
}

/** Naglowek WWW-Authenticate dla 401/403 z endpointu MCP (RFC 6750 + RFC 9728). */
export function wwwAuthenticate(opts: { error?: "invalid_token" | "insufficient_scope"; description?: string; scope?: string } = {}): string {
  const parts = [`resource_metadata="${resourceMetadataUrl()}"`];
  if (opts.error) parts.unshift(`error="${opts.error}"`);
  parts.push(`scope="${opts.scope ?? ALL_SCOPES.join(" ")}"`);
  // Naglowki HTTP = tylko ASCII (polskie znaki rzucaja ByteString error).
  if (opts.description) parts.push(`error_description="${opts.description.replace(/[^\x20-\x7e]|["\\]/g, "")}"`);
  return `Bearer ${parts.join(", ")}`;
}

/** Body tokena/rejestracji: form-urlencoded (RFC 6749) albo JSON (tolerancyjnie). */
export async function readParams(req: Request, maxBytes = 16_384): Promise<URLSearchParams | Record<string, unknown> | null> {
  const len = Number(req.headers.get("content-length") || 0);
  if (len > maxBytes) return null;
  const text = await req.text().catch(() => "");
  if (text.length > maxBytes) return null;
  const ct = (req.headers.get("content-type") || "").toLowerCase();
  if (ct.includes("application/json")) {
    try {
      const v = JSON.parse(text);
      return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }
  return new URLSearchParams(text);
}

export function param(p: URLSearchParams | Record<string, unknown>, key: string): string {
  if (p instanceof URLSearchParams) return (p.get(key) ?? "").trim();
  const v = p[key];
  return typeof v === "string" ? v.trim() : "";
}
