import { NextRequest } from "next/server";
import { requireOwnerAuth } from "@/lib/admin-auth";
import { disabledGuard, json } from "@/lib/mcp/http";
import { getClient, revokeClient } from "@/lib/mcp/oauth";
import { writeAudit } from "@/lib/mcp/audit";

// DELETE /api/admin/mcp/clients/<clientId> — odlacz aplikacje: klient
// odwolany + wszystkie jego tokeny uniewaznione (claude.ai bedzie musialo
// polaczyc sie od nowa i przejsc zgode). Tylko wlasciciel.
export const dynamic = "force-dynamic";

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const off = disabledGuard();
  if (off) return off;
  const authErr = await requireOwnerAuth(req); if (authErr) return authErr;
  const { id } = await ctx.params;
  const client = await getClient(id);
  if (!client) return json({ error: "Nie ma takiego klienta." }, 404);
  await revokeClient(id, "admin_revoke_client");
  await writeAudit({ clientId: id, clientName: client.name, tool: "admin.revoke_client", status: "info", message: "Właściciel odłączył aplikację." });
  return json({ ok: true });
}
