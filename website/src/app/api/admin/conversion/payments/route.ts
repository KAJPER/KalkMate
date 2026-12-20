import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";
import { CONVERSION_PERIODS } from "@/lib/conversion";
import { paymentRecoveryReport } from "@/lib/paymentRecovery";
import { cachedStats } from "../../_lib/stats";

// GET /api/admin/conversion/payments?days=7|30|90 — "Platnosci i odzyskiwanie"
// (lib/paymentRecovery.ts): starty platnosci, oplacone, porzucone, przypomnienia
// i odzyskane z nich, auto-domkniete, powroty z bramek — per dostawca.
// To samo jest w polu "payments" odpowiedzi /api/admin/conversion.
export async function GET(request: NextRequest) {
  const authErr = await requireAdminAuth(request); if (authErr) return authErr;
  try {
    const n = Math.floor(Number(request.nextUrl.searchParams.get("days")) || 30);
    const days = (CONVERSION_PERIODS as readonly number[]).includes(n) ? n : 30;
    const data = await cachedStats(`conversion-payments:${days}`, () => paymentRecoveryReport(days));
    return NextResponse.json(data);
  } catch (error) {
    console.error("[admin/conversion/payments] error:", error);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
