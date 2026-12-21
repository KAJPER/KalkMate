import { NextRequest } from "next/server";
import { mobileNotes } from "@/lib/mobileAccount";
import { mjson, withMobileUser } from "@/lib/mobileApi";

// GET /api/mobile/notes — notatki zapisane na koncie (synchronizowane z kalkulatorem).
export async function GET(req: NextRequest) {
  return withMobileUser(req, async (u) => mjson({ ok: true, notes: await mobileNotes(u.id) }));
}
