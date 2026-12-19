import { NextRequest, NextResponse } from "next/server";
import { requireOwnerAuth } from "@/lib/admin-auth";
import {
  flowStats,
  getFlow,
  isFlowEnabled,
  listFlows,
  personalCouponStats,
  sendFlowMail,
  setFlowEnabled,
} from "@/lib/mailing";
import { isEmailLocale } from "@/lib/email-templates/locale";
import { flowRevenue } from "@/lib/mcp/mailingRevenue";

// GET  /api/admin/mailing — lista flow (wlaczony?, kategoria, statystyki wysylek, kody,
//                         revenue: zamowienia z utm_campaign = flowId, 30/90 dni, grosze per waluta)
// POST /api/admin/mailing {action:"toggle", flowId, enabled}
//                         {action:"preview", flowId, locale}  -> {subject, html}
//                         {action:"test", flowId, locale, to} -> wysyla podglad na adres
// Tylko wlasciciel (mail do klientow = ryzyko prawne/reputacyjne).

export async function GET(req: NextRequest) {
  const authErr = await requireOwnerAuth(req); if (authErr) return authErr;
  const defs = listFlows();
  const [stats, coupons, revenue] = await Promise.all([flowStats(), personalCouponStats(), flowRevenue(defs.map((f) => f.id))]);
  const flows = await Promise.all(defs.map(async (f) => ({
    id: f.id,
    name: f.name,
    description: f.description,
    category: f.category,
    automatic: !!f.run,
    enabled: await isFlowEnabled(f.id),
    stats: stats[f.id] ?? { flowId: f.id, sent7d: 0, sent30d: 0, sentTotal: 0, failed30d: 0, lastSentAt: null },
    coupons: coupons[f.id] ?? null,
    revenue: revenue[f.id] ?? null,
  })));
  return NextResponse.json({ flows });
}

export async function POST(req: NextRequest) {
  const authErr = await requireOwnerAuth(req); if (authErr) return authErr;
  let body: { action?: string; flowId?: string; enabled?: boolean; locale?: string; to?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Zły JSON" }, { status: 400 }); }
  const flow = body.flowId ? getFlow(body.flowId) : undefined;
  if (!flow) return NextResponse.json({ error: "Nieznany flow" }, { status: 404 });
  const locale = body.locale && isEmailLocale(body.locale) ? body.locale : "pl";

  if (body.action === "toggle") {
    await setFlowEnabled(flow.id, !!body.enabled);
    return NextResponse.json({ ok: true, enabled: !!body.enabled });
  }
  if (body.action === "preview") {
    const p = await flow.preview(locale);
    return NextResponse.json(p);
  }
  if (body.action === "test") {
    const to = String(body.to || "").trim();
    if (!to) return NextResponse.json({ error: "Podaj adres" }, { status: 400 });
    const p = await flow.preview(locale);
    const status = await sendFlowMail({ flowId: flow.id, to, refKey: "test", subject: p.subject, html: p.html, locale, test: true });
    return NextResponse.json({ ok: status === "sent", status });
  }
  return NextResponse.json({ error: "Nieznana akcja" }, { status: 400 });
}
