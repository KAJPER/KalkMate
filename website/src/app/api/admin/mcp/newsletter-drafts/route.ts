import { NextRequest } from "next/server";
import { requireOwnerAuth } from "@/lib/admin-auth";
import { disabledGuard, json } from "@/lib/mcp/http";
import { draftSummary, listDrafts, type DraftStatus } from "@/lib/mcp/newsletterDrafts";

// GET /api/admin/mcp/newsletter-drafts?status=awaiting_approval — szkice
// newslettera z konektora MCP (z pelna trescia do podgladu w aplikacji admina).
export const dynamic = "force-dynamic";

const STATUSES = new Set(["draft", "awaiting_approval", "approved", "rejected"]);

export async function GET(req: NextRequest) {
  const off = disabledGuard();
  if (off) return off;
  const authErr = await requireOwnerAuth(req); if (authErr) return authErr;
  const s = req.nextUrl.searchParams.get("status");
  const drafts = await listDrafts(s && STATUSES.has(s) ? (s as DraftStatus) : null, 100);
  return json({ drafts: drafts.map((d) => ({ ...draftSummary(d), content: d.content })) });
}
