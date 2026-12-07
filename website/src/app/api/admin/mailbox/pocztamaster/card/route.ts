import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { getCard } from "@/lib/pocztamaster";
import { errorResponse, parseTarget } from "../_shared";

// POST /api/admin/mailbox/pocztamaster/card — { uid, key, regenerate?, instruction? }
// Karta z bazy (bez kosztu AI) albo nowo wygenerowana przez AI. Nic nie wysyla.
export async function POST(request: NextRequest) {
  const authErr = await requireAdminAuth(request); if (authErr) return authErr;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const target = parseTarget(body);
  if (!target) return NextResponse.json({ ok: false, error: "Nieprawidłowy mail (uid/key)" }, { status: 400 });
  const instruction = typeof body.instruction === "string" ? body.instruction : "";
  const regenerate = body.regenerate === true;

  // Limit tylko na generowanie (odczyt z bazy jest darmowy) — prefetch kilku kart naraz.
  if (regenerate || instruction) {
    const rl = rateLimit(`poczta-regen:${clientIp(request)}`, 40, 10 * 60_000);
    if (!rl.ok) return NextResponse.json({ ok: false, error: "Za dużo generowań. Poczekaj chwilę." }, { status: 429 });
  }
  try {
    const card = await getCard(target.uid, target.key, { regenerate, instruction });
    return NextResponse.json({ ok: true, card });
  } catch (e) {
    return errorResponse("/card", e);
  }
}
