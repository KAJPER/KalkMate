import { NextRequest, NextResponse } from "next/server";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { detectLocale, isEmailLocale } from "@/lib/email-templates/locale";
import { normalizeEmail } from "@/lib/mailing/core";
import { isSignupSource, requestNewsletterSignup } from "@/lib/mailing/flows/welcome";

// Publiczny zapis do newslettera (exit-intent popup, lead magnet, stopka).
// Double opt-in: tu TYLKO wiersz "pending" + mail z linkiem potwierdzajacym —
// zgoda marketingowa powstaje dopiero po kliknieciu (lib/mailing/flows/welcome.ts).
// Body: { email, source: "exit-intent"|"lead-magnet"|"footer", locale, consent: true, website?: "" (honeypot) }

export async function POST(req: NextRequest) {
  const ip = clientIp(req);
  if (!rateLimit(`nl-signup:ip:${ip}`, 5, 10 * 60_000).ok) {
    return NextResponse.json({ ok: false, error: "rate_limited" }, { status: 429 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "bad_request" }, { status: 400 });
  }

  // Honeypot — boty wypelniaja kazde pole. Udajemy sukces, nic nie wysylamy.
  if (typeof body.website === "string" && body.website.trim() !== "") {
    return NextResponse.json({ ok: true });
  }

  const email = normalizeEmail(typeof body.email === "string" ? body.email.slice(0, 254) : "");
  if (!email) return NextResponse.json({ ok: false, error: "invalid_email" }, { status: 400 });
  if (!isSignupSource(body.source)) return NextResponse.json({ ok: false, error: "invalid_source" }, { status: 400 });
  // Checkbox zgody jest wymagany w formularzu — bez niego nie zapisujemy.
  if (body.consent !== true) return NextResponse.json({ ok: false, error: "consent_required" }, { status: 400 });

  const locale = typeof body.locale === "string" && isEmailLocale(body.locale)
    ? body.locale
    : detectLocale(req.headers.get("accept-language"));

  // Limit per adres — nikt nie zasypie cudzej skrzynki mailami potwierdzajacymi.
  if (!rateLimit(`nl-signup:email:${email}`, 3, 60 * 60_000).ok) {
    return NextResponse.json({ ok: true });
  }

  try {
    const status = await requestNewsletterSignup({ email, source: body.source, locale, ip });
    if (status === "failed") return NextResponse.json({ ok: false, error: "send_failed" }, { status: 502 });
    // "cooldown" tez jako ok — nie zdradzamy, czy adres juz czeka na potwierdzenie.
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[newsletter-signup]", e);
    return NextResponse.json({ ok: false, error: "server_error" }, { status: 500 });
  }
}
