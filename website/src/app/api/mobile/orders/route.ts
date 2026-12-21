import { NextRequest } from "next/server";
import { mobileOrders } from "@/lib/mobileAccount";
import { mjson, withMobileUser } from "@/lib/mobileApi";

// GET /api/mobile/orders — zamowienia konta (takze zlozone bez konta na ten e-mail)
// z osia czasu realizacji (placed → paid → packing → shipped → delivered) i linkiem sledzenia.
export async function GET(req: NextRequest) {
  return withMobileUser(req, async (u) => mjson({ ok: true, orders: await mobileOrders(u) }));
}
