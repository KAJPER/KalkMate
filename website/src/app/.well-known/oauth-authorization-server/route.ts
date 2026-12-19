import { authorizationServerMetadata, disabledGuard, json, preflight, PUBLIC_CORS } from "@/lib/mcp/http";

// RFC 8414 — metadane serwera autoryzacji (issuer = adres strony bez sciezki).
export const dynamic = "force-dynamic";

export function GET() {
  return disabledGuard() ?? json(authorizationServerMetadata(), 200, { ...PUBLIC_CORS, "Cache-Control": "public, max-age=300" });
}

export function OPTIONS() {
  return preflight();
}
