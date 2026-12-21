import { NextRequest } from "next/server";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { giveConsent, withdrawConsent } from "@/lib/newsletter";
import { getAffiliateForUser } from "@/lib/affiliates";
import { setAffiliateMailPrefs } from "@/lib/mailing/affiliateMailPrefs";
import { mobileNotifications } from "@/lib/mobileAccount";
import { mjson, withMobileUser } from "@/lib/mobileApi";

// Powiadomienia e-mail: zgoda marketingowa (newsletter) i podsumowania partnera.
// Wycofanie zgody tak samo latwe jak wyrazenie (RODO art. 7 ust. 3). Maile
// serwisowe (zamowienia, bezpieczenstwo konta) nie zaleza od tych ustawien.

// GET /api/mobile/notifications
export async function GET(req: NextRequest) {
  return withMobileUser(req, async (u) => mjson({ ok: true, ...(await mobileNotifications(u)) }));
}

// POST /api/mobile/notifications — { marketing?: boolean, affiliateSummaries?: boolean }
export async function POST(req: NextRequest) {
  return withMobileUser(req, async (u) => {
    const rl = rateLimit(`mobile-notif:${u.id}`, 30, 60 * 60_000);
    if (!rl.ok) return mjson({ ok: false, error: "Za dużo zmian. Spróbuj później." }, 429);
    const body = (await req.json().catch(() => null)) as { marketing?: unknown; affiliateSummaries?: unknown } | null;
    if (typeof body?.marketing === "boolean") {
      if (body.marketing) await giveConsent(u.email, "panel", clientIp(req));
      else await withdrawConsent(u.email);
    }
    if (typeof body?.affiliateSummaries === "boolean") {
      if (!(await getAffiliateForUser(u.id))) return mjson({ ok: false, error: "Nie masz kodu partnerskiego." }, 400);
      await setAffiliateMailPrefs(u.id, { summaries: body.affiliateSummaries });
    }
    return mjson({ ok: true, ...(await mobileNotifications(u)) });
  });
}
