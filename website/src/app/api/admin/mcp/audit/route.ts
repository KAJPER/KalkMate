import { NextRequest } from "next/server";
import { requireOwnerAuth } from "@/lib/admin-auth";
import { disabledGuard, json } from "@/lib/mcp/http";
import { listAudit } from "@/lib/mcp/audit";

// GET /api/admin/mcp/audit?limit=100&before=<id>&tool=<nazwa> — dziennik
// wywolan narzedzi i zdarzen OAuth (najnowsze pierwsze). Tylko wlasciciel.
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const off = disabledGuard();
  if (off) return off;
  const authErr = await requireOwnerAuth(req); if (authErr) return authErr;
  const q = req.nextUrl.searchParams;
  const rows = await listAudit({
    limit: Number(q.get("limit")) || 100,
    beforeId: Number(q.get("before")) || null,
    tool: q.get("tool"),
  });
  return json({ entries: rows, nextBefore: rows.length ? rows[rows.length - 1].id : null });
}
