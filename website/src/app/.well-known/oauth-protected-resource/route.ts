import { disabledGuard, json, preflight, protectedResourceMetadata, PUBLIC_CORS } from "@/lib/mcp/http";

// RFC 9728 — metadane chronionego zasobu (serwer MCP /api/mcp). Wariant "root"
// (klienci MCP probuja najpierw /.well-known/oauth-protected-resource/api/mcp).
export const dynamic = "force-dynamic";

export function GET() {
  return disabledGuard() ?? json(protectedResourceMetadata(), 200, { ...PUBLIC_CORS, "Cache-Control": "public, max-age=300" });
}

export function OPTIONS() {
  return preflight();
}
