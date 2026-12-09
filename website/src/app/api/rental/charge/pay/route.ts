import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { registerTransaction, paymentUrl } from "@/lib/przelewy24";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { getRental, formatPln } from "@/lib/rentals";
import { appUrl } from "@/lib/rentalPayment";
import { getChargeByAccess, recordChargePaySession } from "@/lib/rentalChargesServer";

// GET /api/rental/charge/pay?c=<chargeId>&t=<token> — link "Zapłać" z maila
// z rozliczeniem zwrotu (lib/rentalChargesServer.ts). Kazde klikniecie
// rejestruje NOWA transakcje P24 (token P24 wygasa, link w mailu nie) i
// przekierowuje na bramke. Tylko BLIK + przelewy (jak najem — bez kart).

const P24_CHANNEL_NO_CARDS = 2 | 64 | 8192;

function page(title: string, text: string, status = 200) {
  const html = `<!doctype html><html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · KalkMate</title><meta name="robots" content="noindex">
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0B0B0B;color:#F2EDE3;font-family:Inter,Segoe UI,Roboto,sans-serif;padding:16px}
.c{max-width:440px;width:100%;background:#141414;border:1px solid #2A2A2A;border-bottom:3px solid #D8FF3D;padding:32px 28px;text-align:center}
h1{font-size:22px;margin:0 0 10px}p{color:#9C9890;line-height:1.6;font-size:15px;margin:0 0 18px}a{color:#D8FF3D}</style></head>
<body><div class="c"><h1>${title}</h1><p>${text}</p><p><a href="https://kalkmate.pl">kalkmate.pl</a> · <a href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</a></p></div></body></html>`;
  return new NextResponse(html, { status, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

export async function GET(request: NextRequest) {
  const rl = rateLimit(`rental-charge-pay:${clientIp(request)}`, 10, 10 * 60_000);
  if (!rl.ok) return page("Za dużo prób", "Spróbuj ponownie za kilka minut.", 429);

  const q = request.nextUrl.searchParams;
  if (q.get("paid") === "1") {
    return page("Dziękujemy", "Płatność jest przetwarzana. Potwierdzenie dostaniesz mailem, gdy tylko Przelewy24 ją zaksięgują.");
  }
  const charge = await getChargeByAccess(q.get("c"), q.get("t"));
  if (!charge) return page("Nieprawidłowy link", "Ten link do płatności jest niepoprawny. Odpisz na maila z rozliczeniem — pomożemy.", 400);
  if (charge.status === "paid") return page("Opłacone ✓", `Rozliczenie na kwotę ${formatPln(charge.amountGrosze)} jest już opłacone — nic więcej nie trzeba robić.`);
  if (charge.status === "cancelled") return page("Rozliczenie anulowane", "To rozliczenie zostało anulowane — nic nie musisz płacić.");

  const rental = await getRental(charge.rentalId);
  if (!rental) return page("Nie znaleziono wypożyczenia", "Napisz do nas na kontakt@kalkmate.pl.", 404);

  try {
    const sessionId = `km-chg-${randomUUID()}`;
    const back = `${appUrl()}/api/rental/charge/pay?paid=1`;
    const token = await registerTransaction({
      sessionId,
      amount: charge.amountGrosze,
      currency: "PLN",
      description: `KalkMate — rozliczenie zwrotu ${rental.rentalNumber}`,
      email: rental.customerEmail,
      client: rental.customerName,
      phone: rental.customerPhone,
      address: rental.addressStreet,
      zip: rental.addressPostcode,
      city: rental.addressCity,
      country: "PL",
      language: "pl",
      urlReturn: back,
      urlStatus: `${appUrl()}/api/webhooks/p24`,
      channel: P24_CHANNEL_NO_CARDS,
      regulationAccept: false,
    });
    await recordChargePaySession(sessionId, charge);
    return NextResponse.redirect(paymentUrl(token), 303);
  } catch (e) {
    console.error("[rental/charge/pay] register failed:", e);
    return page("Płatność chwilowo niedostępna", "Nie udało się połączyć z Przelewy24. Spróbuj za chwilę albo odpisz na maila — pomożemy.", 502);
  }
}
