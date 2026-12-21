import { NextRequest } from "next/server";
import { mobileSolves } from "@/lib/mobileAccount";
import { mjson, withMobileUser } from "@/lib/mobileApi";

// GET /api/mobile/solves?limit=30&before=<ISO> — historia rozwiazan z kalkulatora (konto).
export async function GET(req: NextRequest) {
  return withMobileUser(req, async (u) => {
    const q = new URL(req.url).searchParams;
    return mjson({ ok: true, ...(await mobileSolves(u.id, q.get("limit"), q.get("before"))) });
  });
}
