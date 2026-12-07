import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { sendCardReply } from "@/lib/pocztamaster";
import { errorResponse, parseTarget } from "../_shared";

// POST /api/admin/mailbox/pocztamaster/send — { uid, key, text }
// Wysyla odpowiedz (tekst z karty, po edycji admina) jak /api/admin/mailbox/[uid]/reply.
export async function POST(request: NextRequest) {
  const authErr = await requireAdminAuth(request); if (authErr) return authErr;
  // Ten sam limit co reczna odpowiedz — ochrona przed masowa wysylka.
  const rl = rateLimit(`mailbox-reply:${clientIp(request)}`, 20, 10 * 60_000);
  if (!rl.ok) return NextResponse.json({ ok: false, error: "Za dużo wysyłek. Poczekaj chwilę." }, { status: 429 });

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const target = parseTarget(body);
  if (!target) return NextResponse.json({ ok: false, error: "Nieprawidłowy mail (uid/key)" }, { status: 400 });
  const text = typeof body.text === "string" ? body.text : "";
  if (!text.trim()) return NextResponse.json({ ok: false, error: "Pusta treść odpowiedzi" }, { status: 400 });
  if (text.length > 50_000) return NextResponse.json({ ok: false, error: "Za długa odpowiedź" }, { status: 400 });
  try {
    const { to } = await sendCardReply(target.uid, target.key, text);
    return NextResponse.json({ ok: true, to });
  } catch (e) {
    return errorResponse("/send", e);
  }
}
