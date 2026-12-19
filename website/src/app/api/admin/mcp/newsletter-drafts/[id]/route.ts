import { NextRequest } from "next/server";
import { requireOwnerAuth } from "@/lib/admin-auth";
import { disabledGuard, json } from "@/lib/mcp/http";
import { decideDraft, draftPreview, draftSummary, getDraft, ownerEditDraft, recipientStats } from "@/lib/mcp/newsletterDrafts";
import { isNlLang } from "@/lib/newsletter";
import { writeAudit } from "@/lib/mcp/audit";

// GET  /api/admin/mcp/newsletter-drafts/<id>             — szkic z trescia
// POST /api/admin/mcp/newsletter-drafts/<id> {action}    — decyzja wlasciciela:
//      "approve" -> startuje wysylke (lib/newsletter.ts createCampaign, tylko osoby ze zgoda)
//      "reject"  -> odrzuca szkic
//      "preview" {lang}  -> {subject, html, translated, recipients} (nic nie wysyla)
//      "edit" {subject,title,preheader,eyebrow,body,ctaText,ctaUrl,dropTranslations}
//                -> poprawki PL przed zatwierdzeniem (status bez zmian)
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
  if (body?.action === "preview") {
    const d = await getDraft(id);
    if (!d) return json({ error: "Nie ma takiego szkicu." }, 404);
    const lang = isNlLang(body.lang) ? body.lang : "pl";
    return json({ ...draftPreview(d, lang), lang, recipients: await recipientStats(d.audience) });
  }
  if (body?.action === "edit") {
    const s = (k: string) => (typeof body[k] === "string" ? (body[k] as string) : undefined);
    const r = await ownerEditDraft(id, {
      subject: s("subject"), title: s("title"), preheader: s("preheader"), eyebrow: s("eyebrow"), body: s("body"),
      ctaText: s("ctaText"), ctaUrl: s("ctaUrl"), dropTranslations: body.dropTranslations === true,
    });
    if (!r.ok) return json({ error: r.error }, r.status);
    await writeAudit({ tool: "admin.newsletter_edit", status: "info", args: { id }, message: "Właściciel poprawił szkic w panelu." });
    return json({ ok: true, draft: { ...draftSummary(r.draft), content: r.draft.content } });
  }
  const action = body?.action === "approve" ? "approve" : body?.action === "reject" ? "reject" : null;
  if (!action) return json({ error: "action: approve | reject | preview | edit" }, 400);
  const r = await decideDraft(id, action);
  if (!r.ok) return json({ error: r.error }, r.status);
  await writeAudit({ tool: `admin.newsletter_${action}`, status: "info", args: { id }, message: action === "approve" ? `Wysyłka zatwierdzona (${r.campaign?.total ?? 0} odbiorców).` : "Szkic odrzucony." });
  return json({ ok: true, draft: draftSummary(r.draft), campaign: r.campaign ?? null });
}
