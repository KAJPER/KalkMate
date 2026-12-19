import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { stripe } from "@/lib/stripe";
import { registerTransaction, paymentUrl } from "@/lib/przelewy24";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import {
  validateGiftCardInput, createPendingGiftCard, setGiftCardPaymentRef, GIFT_CARD_P24_PREFIX,
} from "@/lib/giftCards";

// POST /api/giftcard/create — zakup karty podarunkowej (tylko PLN).
// Body: { provider: "p24" | "stripe", amount (zl) | amountCents, buyerName, buyerEmail,
//         recipientName, recipientEmail, message?, sendDate (YYYY-MM-DD), locale?, terms: true }
// p24    -> { ok, redirectUrl, sessionId }  (BLIK / przelew — bez kart, jak wypozyczenia)
// stripe -> { ok, clientSecret, amount, currency } (karta; metadata kind: "giftcard")
// Kod karty powstaje dopiero po oplaceniu (webhook -> lib/giftCards.markGiftCardPaid).

// Kanaly P24: 2 = przelewy, 64 = pay-by-link, 8192 = BLIK. Bez kart — karta
// podarunkowa to klasyczny cel oszustw kradzionymi kartami (chargeback po
// wykorzystaniu kodu). Karty obsluguje Stripe (Radar).
const P24_CHANNEL_NO_CARDS = 2 | 64 | 8192;

function appUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || "https://kalkmate.pl";
}

export async function POST(request: NextRequest) {
  const rl = rateLimit(`giftcard-create:${clientIp(request)}`, 10, 60 * 60_000);
  if (!rl.ok) return NextResponse.json({ ok: false, error: "Za dużo prób. Spróbuj za godzinę." }, { status: 429 });

  const body = await request.json().catch(() => null);
  const v = validateGiftCardInput(body);
  if (!v.ok) return NextResponse.json({ ok: false, error: v.error }, { status: 400 });
  const input = v.data;
  const provider = body?.provider === "stripe" ? "stripe" : "p24";
  const description = `KalkMate — karta podarunkowa ${input.amountCents / 100} zł`;

  try {
    if (provider === "p24") {
      const sessionId = `${GIFT_CARD_P24_PREFIX}${randomUUID()}`;
      // Najpierw zapis — webhook P24 musi znalezc karte po sesji.
      await createPendingGiftCard({ ...input, provider: "p24", paymentRef: sessionId });
      const token = await registerTransaction({
        sessionId,
        amount: input.amountCents,
        currency: "PLN",
        description,
        email: input.buyerEmail,
        client: input.buyerName,
        country: "PL",
        language: "pl",
        urlReturn: `${appUrl()}/karta-podarunkowa?p24_session=${encodeURIComponent(sessionId)}`,
        urlStatus: `${appUrl()}/api/webhooks/p24`,
        channel: P24_CHANNEL_NO_CARDS,
        regulationAccept: false,
      });
      return NextResponse.json({ ok: true, redirectUrl: paymentUrl(token), sessionId });
    }

    const card = await createPendingGiftCard({ ...input, provider: "stripe" });
    const pi = await stripe.paymentIntents.create({
      amount: input.amountCents,
      currency: "pln",
      payment_method_types: ["card"],
      receipt_email: input.buyerEmail,
      description,
      // Bez customer_email — to nie zamowienie urzadzenia (webhook rozpoznaje po kind).
      metadata: {
        kind: "giftcard",
        gift_card_id: card.id,
        amount_cents: String(input.amountCents),
      },
    });
    await setGiftCardPaymentRef(card.id, pi.id);
    return NextResponse.json({ ok: true, clientSecret: pi.client_secret, amount: input.amountCents, currency: "pln", ref: pi.id });
  } catch (e) {
    console.error("[api/giftcard/create]", e);
    return NextResponse.json({ ok: false, error: "Nie udało się rozpocząć płatności. Spróbuj ponownie." }, { status: 502 });
  }
}
