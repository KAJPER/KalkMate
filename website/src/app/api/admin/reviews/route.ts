import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";
import { listReviewsForAdmin, moderateReview, resendReviewRequest } from "@/lib/reviews";

// GET /api/admin/reviews — do moderacji (submitted) + historia + statystyki
export async function GET(req: NextRequest) {
  const authErr = await requireAdminAuth(req); if (authErr) return authErr;
  try {
    const data = await listReviewsForAdmin();
    return NextResponse.json({ ok: true, ...data });
  } catch (e) {
    console.error("[admin/reviews GET]", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

// PATCH /api/admin/reviews?id=... — Body: { status: 'approved' | 'rejected' }
export async function PATCH(req: NextRequest) {
  const authErr = await requireAdminAuth(req); if (authErr) return authErr;
  try {
    const id = req.nextUrl.searchParams.get("id") || "";
    const body = await req.json().catch(() => ({}));
    const status = body?.status;
    if (!id) return NextResponse.json({ error: "Brak id" }, { status: 400 });
    if (status !== "approved" && status !== "rejected") {
      return NextResponse.json({ error: "Status: approved albo rejected" }, { status: 400 });
    }
    const ok = await moderateReview(id, status);
    if (!ok) return NextResponse.json({ error: "Nie znaleziono opinii do moderacji" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[admin/reviews PATCH]", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

// POST /api/admin/reviews — Body: { id, action: 'resend' }
// Ponowna prosba o opinie (problem klienta zalatwiony): nowy link + mail.
export async function POST(req: NextRequest) {
  const authErr = await requireAdminAuth(req); if (authErr) return authErr;
  try {
    const body = await req.json().catch(() => ({}));
    const id = typeof body?.id === "string" ? body.id.trim() : "";
    if (!id) return NextResponse.json({ error: "Brak id" }, { status: 400 });
    if (body?.action !== "resend") return NextResponse.json({ error: "Nieznana akcja" }, { status: 400 });
    const r = await resendReviewRequest(id);
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
    return NextResponse.json({ ok: true, email: r.email, orderNumber: r.orderNumber });
  } catch (e) {
    console.error("[admin/reviews POST]", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
