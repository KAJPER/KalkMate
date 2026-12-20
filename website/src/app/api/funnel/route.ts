import { NextRequest, NextResponse } from "next/server";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { BOT_UA, classifySource, deviceFromUserAgent, isClientFunnelEvent, normProvider, recordFunnelEvent } from "@/lib/funnel";

// Anonimowe zdarzenia lejka z przegladarki (lib/funnelClient.ts, sendBeacon).
// Bez cookies i bez zapisu IP — IP sluzy tylko do limitu w pamieci.
// payment_start / oplacone liczy serwer, tu ich nie przyjmujemy. Wyjatek:
// payment_return (powrot z bramki) — osobna galaz, wymaga providera p24|stripe
// i detail paid|pending|failed (wynik zna tylko strona po powrocie).
// Ochrona przed naduzyciem: limit per IP (jedna wizyta = ok. 20 zdarzen),
// limit globalny (zalanie tabeli z wielu IP), filtr botow po UA, rozmiar body
// <= 2000 B, biala lista zdarzen i wartosci "detail" (lib/funnel.ts).
const noContent = () => new NextResponse(null, { status: 204 });

const GLOBAL_PER_MIN = 3000;

export async function POST(req: NextRequest) {
  try {
    if (!rateLimit(`funnel:${clientIp(req)}`, 120, 60_000).ok) {
      return new NextResponse(null, { status: 429 });
    }
    if (!rateLimit("funnel:global", GLOBAL_PER_MIN, 60_000).ok) {
      return new NextResponse(null, { status: 429 });
    }
    const ua = (req.headers.get("user-agent") || "").slice(0, 300);
    if (!ua || BOT_UA.test(ua)) return noContent();

    // sendBeacon moze wyslac text/plain — parsujemy tekst recznie.
    const raw = await req.text().catch(() => "");
    if (!raw || raw.length > 2000) return noContent();
    let body: Record<string, unknown> | null = null;
    try { body = JSON.parse(raw); } catch { return noContent(); }
    if (!body || typeof body !== "object") return noContent();
    const isReturn = body.event === "payment_return";
    if (!isReturn && !isClientFunnelEvent(body.event)) return noContent();
    const provider = isReturn ? normProvider(body.provider) : null;
    if (isReturn && !provider) return noContent();

    const device = body.device === "mobile" || body.device === "desktop" ? body.device : deviceFromUserAgent(ua);
    // Zrodlo tej odslony: klient wysyla tylko utm_* / flagi ads-id (q) i host referrera (rf).
    const { channel, campaign, medium } = classifySource(body.q, body.rf);
    await recordFunnelEvent({
      event: isReturn ? "payment_return" : (body.event as Parameters<typeof recordFunnelEvent>[0]["event"]),
      lang: body.lang, country: body.country, device, provider,
      detail: body.detail, channel, campaign, medium,
    });
  } catch (e) {
    console.error("[funnel] record failed:", e);
  }
  return noContent();
}
