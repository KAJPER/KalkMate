import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";
import { listQueue } from "@/lib/pocztamaster";
import { errorResponse } from "./_shared";

// GET /api/admin/mailbox/pocztamaster — nieodpowiedziane, niepominiete maile z INBOX.
export async function GET(request: NextRequest) {
  const authErr = await requireAdminAuth(request); if (authErr) return authErr;
  try {
    return NextResponse.json({ ok: true, ...(await listQueue()) });
  } catch (e) {
    return errorResponse("", e);
  }
}
