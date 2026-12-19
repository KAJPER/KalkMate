import { NextRequest, NextResponse } from "next/server";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { isEmailLocale } from "@/lib/email-templates/locale";
import { SITE_URL } from "@/lib/i18n";
import { confirmNewsletterSignup } from "@/lib/mailing/flows/welcome";

// Potwierdzenie zapisu (double opt-in) — formularz POST ze strony
// /newsletter/potwierdz. Celowo nie GET: skanery linkow w skrzynkach
// otwieraja linki i potwierdzalyby zapis za czlowieka. Redirect na SITE_URL
// (link w mailu i tak zawsze prowadzi na kalkmate.pl; req.url za nginx = localhost).
export async function POST(req: NextRequest) {
  const back = (q: Record<string, string>) =>
    NextResponse.redirect(`${SITE_URL}/newsletter/potwierdz?${new URLSearchParams(q).toString()}`, 303);

  let e = "", ts = "", t = "", l = "pl";
  try {
    const f = await req.formData();
    e = String(f.get("e") || "");
    ts = String(f.get("ts") || "");
    t = String(f.get("t") || "");
    l = String(f.get("l") || "pl");
  } catch {
    return back({ status: "invalid" });
  }
  const lang = isEmailLocale(l) ? l : "pl";
  if (!rateLimit(`nl-confirm:${clientIp(req)}`, 20, 10 * 60_000).ok) return back({ status: "invalid", l: lang });

  try {
    const r = await confirmNewsletterSignup({ email: e, ts, token: t });
    const q: Record<string, string> = { status: r.status, l: r.status === "confirmed" || r.status === "already" ? r.locale : lang };
    if (r.source) q.s = r.source;
    return back(q);
  } catch (err) {
    console.error("[newsletter-signup/confirm]", err);
    return back({ status: "error", l: lang });
  }
}
