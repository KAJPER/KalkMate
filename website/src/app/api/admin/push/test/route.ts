import { NextRequest, NextResponse } from "next/server";
import { getAdminIdentity, requireAdminAuth } from "@/lib/admin-auth";
import { apnsConfigured } from "@/lib/apns";
import { adminUserKey, sendTestPush } from "@/lib/adminPush";

// POST /api/admin/push/test — powiadomienie testowe na wszystkie telefony
// zalogowanej osoby (bez filtra typow zdarzen).
// -> { ok, sent, failed, removed } albo 503, gdy APNs nie jest skonfigurowane.
export async function POST(request: NextRequest) {
  const authErr = await requireAdminAuth(request);
  if (authErr) return authErr;
  const identity = await getAdminIdentity(request);
  if (!identity) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!apnsConfigured()) {
    return NextResponse.json({ ok: false, error: "APNs nie jest skonfigurowane na serwerze (docs/apns-push.md)" }, { status: 503 });
  }
  const r = await sendTestPush(adminUserKey(identity));
  return NextResponse.json({ ok: r.sent > 0, ...r });
}
