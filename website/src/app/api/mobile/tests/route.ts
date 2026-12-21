import { NextRequest } from "next/server";
import { mobileTests } from "@/lib/mobileAccount";
import { mjson, withMobileUser } from "@/lib/mobileApi";

// GET /api/mobile/tests — sprawdziany zapisane na koncie.
export async function GET(req: NextRequest) {
  return withMobileUser(req, async (u) => mjson({ ok: true, tests: await mobileTests(u.id) }));
}
