import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";
import { listRentals, RENTAL_PLANS, RENTAL_DEPOSIT_GROSZE, RENTAL_SHIPPING_BUFFER_DAYS } from "@/lib/rentals";
import { listChargesForRentals } from "@/lib/rentalChargesServer";

// GET /api/admin/rentals — lista wypozyczen (nieoplacone tylko z ostatnich 7 dni).
export async function GET(request: NextRequest) {
  const authErr = await requireAdminAuth(request); if (authErr) return authErr;
  const rentals = await listRentals();
  const charges = await listChargesForRentals(rentals.map((r) => r.id));
  return NextResponse.json({
    ok: true,
    rentals: rentals.map((r) => ({ ...r, charges: charges[r.id] ?? [] })),
    config: { plans: RENTAL_PLANS, deposit: RENTAL_DEPOSIT_GROSZE, bufferDays: RENTAL_SHIPPING_BUFFER_DAYS },
  });
}
