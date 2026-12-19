import { disabledGuard, json, notFound, preflight, protectedResourceMetadata, PUBLIC_CORS } from "@/lib/mcp/http";

// RFC 9728 §3.1 — metadane zasobu pod sciezka endpointu MCP:
// /.well-known/oauth-protected-resource/api/mcp (na ten adres wskazuje
// resource_metadata w naglowku WWW-Authenticate odpowiedzi 401 z /api/mcp).
export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const off = disabledGuard();
  if (off) return off;
  const { path } = await ctx.params;
  if (path.join("/") !== "api/mcp") return notFound();
  return json(protectedResourceMetadata(), 200, { ...PUBLIC_CORS, "Cache-Control": "public, max-age=300" });
}

export function OPTIONS() {
  return preflight();
}
