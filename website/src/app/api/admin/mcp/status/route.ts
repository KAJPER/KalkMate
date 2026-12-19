import { NextRequest } from "next/server";
import { requireOwnerAuth } from "@/lib/admin-auth";
import { couponLimits, issuerUrl, ownerEmail, redirectPolicy, resourceUrl } from "@/lib/mcp/config";
import { disabledGuard, json } from "@/lib/mcp/http";
import { MCP_SCOPES } from "@/lib/mcp/scopes";
import { MCP_TOOLS } from "@/lib/mcp/tools/registry";

// GET /api/admin/mcp/status — konfiguracja konektora dla aplikacji admina
// (adres do wklejenia w claude.ai, zakresy, narzedzia). Tylko wlasciciel.
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const off = disabledGuard();
  if (off) return off;
  const authErr = await requireOwnerAuth(req); if (authErr) return authErr;
  const rp = redirectPolicy();
  return json({
    enabled: true,
    connectorUrl: resourceUrl(),
    issuer: issuerUrl(),
    scopes: MCP_SCOPES,
    tools: MCP_TOOLS.map((t) => ({ name: t.name, title: t.title, scope: t.scope, readOnly: !!t.annotations?.readOnlyHint })),
    allowedRedirects: [...rp.exact, ...(rp.loopback ? ["loopback (localhost / 127.0.0.1, dowolny port)"] : [])],
    testEmail: ownerEmail(),
    couponLimits: couponLimits(),
  });
}
