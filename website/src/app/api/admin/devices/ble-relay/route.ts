import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";
import { bleRelayStats } from "@/lib/deviceTransport";

// GET /api/admin/devices/ble-relay — "Internet przez telefon" (BLE relay,
// docs/ble-protocol.md 17.1): udzial rozwiazan przez telefon (24 h / 7 dni),
// aplikacje relay i urzadzenia z ostatnim relay. Sekcja uprawnien: devices.
export async function GET(req: NextRequest) {
  const authErr = await requireAdminAuth(req); if (authErr) return authErr;
  try {
    return NextResponse.json({ ok: true, ...(await bleRelayStats(50)) });
  } catch (e) {
    console.error("[admin/devices/ble-relay]", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
