import { NextRequest } from "next/server";
import { requireOwnerAuth } from "@/lib/admin-auth";
import { disabledGuard, json } from "@/lib/mcp/http";
import { listClientsWithGrants, revokeAllTokens } from "@/lib/mcp/oauth";
import { writeAudit } from "@/lib/mcp/audit";

// GET    /api/admin/mcp/clients        — podlaczone aplikacje (klienci OAuth) i ich zgody (rodziny tokenow)
// DELETE /api/admin/mcp/clients?all=1  — awaryjnie: uniewaznij WSZYSTKIE tokeny MCP
// Tylko wlasciciel (moderatorzy -> 403).
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const off = disabledGuard();
  if (off) return off;
  const authErr = await requireOwnerAuth(req); if (authErr) return authErr;
  const clients = await listClientsWithGrants();
  return json({
    clients: clients.map((c) => ({
      id: c.id, name: c.name, redirectUris: c.redirectUris, createdAt: c.createdAt, lastUsedAt: c.lastUsedAt, revokedAt: c.revokedAt,
      grants: c.grants,
    })),
  });
}

export async function DELETE(req: NextRequest) {
  const off = disabledGuard();
  if (off) return off;
  const authErr = await requireOwnerAuth(req); if (authErr) return authErr;
  if (req.nextUrl.searchParams.get("all") !== "1") return json({ error: "Podaj ?all=1" }, 400);
  const n = await revokeAllTokens("admin_revoke_all");
  await writeAudit({ tool: "admin.revoke_all", status: "info", message: `Właściciel unieważnił wszystkie tokeny MCP (${n}).` });
  return json({ ok: true, revokedTokens: n });
}
