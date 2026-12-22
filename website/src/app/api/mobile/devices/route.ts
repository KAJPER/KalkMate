import { NextRequest } from "next/server";
import { clientIp } from "@/lib/rate-limit";
import { listUserDevices, pairUserDevice, unpairUserDevice } from "@/lib/userDevices";
import { mjson, withMobileUser } from "@/lib/mobileApi";

// Kalkulatory przypisane do konta — logika wspolna z panelem www (lib/userDevices.ts).

// GET /api/mobile/devices
export async function GET(req: NextRequest) {
  return withMobileUser(req, async (u) => mjson({ ok: true, ...(await listUserDevices(u.id)) }));
}

// POST /api/mobile/devices — { deviceId, unlockCode } (kod AI kalkulatora; limity prob jak na www)
export async function POST(req: NextRequest) {
  return withMobileUser(req, async (u) => {
    const body = await req.json().catch(() => ({}));
    const r = await pairUserDevice(u.id, body?.deviceId, body?.unlockCode, clientIp(req));
    if (!r.ok) return mjson({ ok: false, ...(r.code ? { code: r.code } : {}), ...(r.availableAt ? { availableAt: r.availableAt } : {}), error: r.error }, r.status);
    return mjson({ ok: true, device: r.device, action: r.action, tokensGranted: r.tokensGranted, ...(r.tokenBalance !== undefined ? { tokenBalance: r.tokenBalance } : {}) });
  });
}

// DELETE /api/mobile/devices?deviceId=… — odpiecie od konta
export async function DELETE(req: NextRequest) {
  return withMobileUser(req, async (u) => {
    const r = await unpairUserDevice(u.id, new URL(req.url).searchParams.get("deviceId"));
    if (!r.ok) return mjson({ ok: false, error: r.error }, r.status);
    return mjson({ ok: true });
  });
}
