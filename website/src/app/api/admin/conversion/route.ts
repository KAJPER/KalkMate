import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";
import { conversionReport, CONVERSION_PERIODS } from "@/lib/conversion";
import { cachedStats } from "../_lib/stats";

// GET /api/admin/conversion?days=7|30|90 — analityka konwersji (CRO):
// kroki lejka + % kroku do kroku wobec poprzedniego okresu, podzialy
// (urzadzenie / jezyk / zrodlo / kampania), glebokosc przewiniecia, sekcje,
// ranking CTA, FAQ, kupony, bledy i porzucenia checkoutu, serie dzienne.
// Opis pol: docs/analityka-konwersji.md. Dane anonimowe (lib/funnel.ts).
export async function GET(request: NextRequest) {
  const authErr = await requireAdminAuth(request); if (authErr) return authErr;
  try {
    const n = Math.floor(Number(request.nextUrl.searchParams.get("days")) || 30);
    const days = (CONVERSION_PERIODS as readonly number[]).includes(n) ? n : 30;
    const data = await cachedStats(`conversion:${days}`, () => conversionReport(days));
    return NextResponse.json(data);
  } catch (error) {
    console.error("[admin/conversion] error:", error);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
