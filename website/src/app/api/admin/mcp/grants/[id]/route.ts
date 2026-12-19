import { NextRequest } from "next/server";
import { requireOwnerAuth } from "@/lib/admin-auth";
import { disabledGuard, json } from "@/lib/mcp/http";
import { revokeFamily } from "@/lib/mcp/oauth";
import { writeAudit } from "@/lib/mcp/audit";

// DELETE /api/admin/mcp/grants/<familyId> — uniewaznij jedna zgode (wszystkie
// access/refresh tokeny z jednego polaczenia). Klient zostaje zarejestrowany.
export const dynamic = "force-dynamic";

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const off = disabledGuard();
  if (off) return off;
  const authErr = await requireOwnerAuth(req); if (authErr) return authErr;
  const { id } = await ctx.params;
  const n = await revokeFamily(id, "admin_revoke_grant");
  if (n === 0) return json({ error: "Brak aktywnych tokenów tej zgody." }, 404);
  await writeAudit({ familyId: id, tool: "admin.revoke_grant", status: "info", message: `Właściciel unieważnił zgodę (${n} tokenów).` });
  return json({ ok: true, revokedTokens: n });
}
