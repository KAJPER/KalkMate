import { NextRequest, NextResponse } from "next/server";
import { acquireCronLock, cronSecretMatches } from "@/lib/cronRun";
import { syncAllPendingOrders } from "@/lib/inpostTracking";
import { syncAllPendingBaseCourierOrders } from "@/lib/basecourierTracking";

// GET /api/cron/shipments — SAMO sledzenie przesylek (InPost + Base Courier),
// wolane w minutach 15, 30 i 45 (/home/ubuntu/kalkulator/shipments-cron.sh).
// O pelnej godzinie robi to /api/cron/tracking razem z przypomnieniami,
// mailingiem i kopia bazy — tamtych krokow NIE dodawac tutaj, bo szlyby 4x
// czesciej. Auth: naglowek x-cron-secret.
export async function GET(req: NextRequest) {
  if (!cronSecretMatches(req.headers.get("x-cron-secret"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const lock = acquireCronLock("cron/shipments");
  if ("busySince" in lock) {
    return NextResponse.json({ ok: false, error: "Inny cron jeszcze trwa", runningSince: lock.busySince }, { status: 409 });
  }
  const errors: string[] = [];
  try {
    const inpost = await syncAllPendingOrders().catch((e) => {
      console.error("[cron/shipments] inpost sync failed:", e);
      errors.push(`inpost: ${(e as Error).message}`);
      return [];
    });
    const bc = await syncAllPendingBaseCourierOrders().catch((e) => {
      console.error("[cron/shipments] basecourier sync failed:", e);
      errors.push(`basecourier: ${(e as Error).message}`);
      return [];
    });
    const changes = [...inpost, ...bc]
      .filter((r) => r.changed)
      .map((r) => ({ orderId: r.orderId, from: r.previousStatus, to: r.newStatus }));
    return NextResponse.json({
      ok: errors.length === 0,
      checked: inpost.length,
      basecourierChecked: bc.length,
      emailsSent: [...inpost, ...bc].filter((r) => r.emailSent).length,
      changes,
      errors,
    });
  } finally {
    lock.release();
  }
}
