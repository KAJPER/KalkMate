import { NextRequest } from "next/server";
import { requireOwnerAuth } from "@/lib/admin-auth";
import { disabledGuard, json } from "@/lib/mcp/http";
import { decideDraft, draftSummary, getDraft } from "@/lib/mcp/newsletterDrafts";
import { writeAudit } from "@/lib/mcp/audit";

// GET  /api/admin/mcp/newsletter-drafts/<id>             — szkic z trescia
// POST /api/admin/mcp/newsletter-drafts/<id> {action}    — decyzja wlasciciela:
//      "approve" -> startuje wysylke (lib/newsletter.ts createCampaign, tylko osoby ze zgoda)
//      "reject"  -> odrzuca szkic
// To JEDYNA droga, ktora szkic z MCP moze trafic do klientow.
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const off = disabledGuard();
  if (off) return off;
  const authErr = await requireOwnerAuth(req); if (authErr) return authErr;
  const { id } = await ctx.params;
  const d = await getDraft(id);
  if (!d) return json({ error: "Nie ma takiego szkicu." }, 404);
  return json({ draft: { ...draftSummary(d), content: d.content } });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const off = disabledGuard();
  if (off) return off;
  const authErr = await requireOwnerAuth(req); if (authErr) return authErr;
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const action = body?.action === "approve" ? "approve" : body?.action === "reject" ? "reject" : null;
  if (!action) return json({ error: "action: approve | reject" }, 400);
  const r = await decideDraft(id, action);
  if (!r.ok) return json({ error: r.error }, r.status);
  await writeAudit({ tool: `admin.newsletter_${action}`, status: "info", args: { id }, message: action === "approve" ? `Wysyłka zatwierdzona (${r.campaign?.total ?? 0} odbiorców).` : "Szkic odrzucony." });
  return json({ ok: true, draft: draftSummary(r.draft), campaign: r.campaign ?? null });
}
