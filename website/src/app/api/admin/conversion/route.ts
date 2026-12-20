import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";
import { conversionReport, CONVERSION_PERIODS } from "@/lib/conversion";
import { paymentRecoveryReport } from "@/lib/paymentRecovery";
import { cachedStats } from "../_lib/stats";

// GET /api/admin/conversion?days=7|30|90 — analityka konwersji (CRO):
// kroki lejka + % kroku do kroku wobec poprzedniego okresu, podzialy
// (urzadzenie / jezyk / zrodlo / kampania), glebokosc przewiniecia, sekcje,
// ranking CTA, FAQ, kupony, bledy i porzucenia checkoutu, serie dzienne.
// Opis pol: docs/analityka-konwersji.md. Dane anonimowe (lib/funnel.ts).
// Pole "payments" = raport "Platnosci i odzyskiwanie" (lib/paymentRecovery.ts);
// samo to pole: GET /api/admin/conversion/payments?days=...
export async function GET(request: NextRequest) {
  const authErr = await requireAdminAuth(request); if (authErr) return authErr;
  try {
    const n = Math.floor(Number(request.nextUrl.searchParams.get("days")) || 30);
    const days = (CONVERSION_PERIODS as readonly number[]).includes(n) ? n : 30;
    const data = await cachedStats(`conversion:${days}`, async () => {
      const [report, payments] = await Promise.all([
        conversionReport(days),
        paymentRecoveryReport(days).catch((e) => {
          console.error("[admin/conversion] payments report failed:", e);
          return null;
        }),
      ]);
      return { ...report, payments };
    });
    return NextResponse.json(data);
  } catch (error) {
    console.error("[admin/conversion] error:", error);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
