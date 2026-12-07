import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";
import { skipMail, unskipMail } from "@/lib/pocztamaster";
import { errorResponse, parseTarget } from "../_shared";

// POST /api/admin/mailbox/pocztamaster/skip — { uid, key, subject?, fromAddress?, undo? }
// Pomija mail w Pocztamasterze (nie rusza skrzynki — w /admin/mailbox dalej jest).
export async function POST(request: NextRequest) {
  const authErr = await requireAdminAuth(request); if (authErr) return authErr;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const target = parseTarget(body);
  if (!target) return NextResponse.json({ ok: false, error: "Nieprawidłowy mail (uid/key)" }, { status: 400 });
  try {
    if (body.undo === true) await unskipMail(target.key);
    else await skipMail(target.uid, target.key, {
      subject: typeof body.subject === "string" ? body.subject : "",
      fromAddress: typeof body.fromAddress === "string" ? body.fromAddress : "",
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse("/skip", e);
  }
}
