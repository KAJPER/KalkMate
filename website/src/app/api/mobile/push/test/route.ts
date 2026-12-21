import { NextRequest } from "next/server";
import { isValidDeviceToken } from "@/lib/apns";
import { rateLimit } from "@/lib/rate-limit";
import { sendCustomerTestPush } from "@/lib/customerPush";
import { mjson, withMobileUser } from "@/lib/mobileApi";

// POST /api/mobile/push/test { token } -> { ok, sent, skipped? } — testowe powiadomienie na ten telefon.
export async function POST(req: NextRequest) {
  return withMobileUser(req, async (u) => {
    const rl = rateLimit(`mobile-push-test:${u.id}`, 5, 15 * 60_000);
    if (!rl.ok) return mjson({ ok: false, error: "Za dużo prób. Spróbuj później." }, 429);
    const body = (await req.json().catch(() => null)) as { token?: unknown } | null;
    if (!isValidDeviceToken(body?.token)) {
      return mjson({ ok: false, code: "bad_token", error: "Nieprawidłowy token urządzenia" }, 400);
    }
    const r = await sendCustomerTestPush(u.id, body.token);
    return mjson({ ok: true, ...r });
  });
}
