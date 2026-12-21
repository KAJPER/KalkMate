import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { verifyNotificationSign, verifyTransaction } from "@/lib/przelewy24";
import { findTokenPurchaseBySession, markTokenPurchasePaidAndCredit } from "@/lib/tokenPurchases";
import { orderIdForPaymentSession, settleP24OrderPayment } from "@/lib/paymentReminders";
import { alertAdmin, formatMinor } from "@/lib/checkoutPricing";
import { findRentalPayment, markRentalPaid, formatPln, getRental } from "@/lib/rentals";
import { findChargePayment, markRentalChargePaid } from "@/lib/rentalChargesServer";
import { autoEnqueueOrderReceipt } from "@/lib/fiscal";
import { sendMail } from "@/lib/mailer";
import { rentalPaidEmail, RENTAL_EMAIL_SUBJECTS } from "@/lib/email-templates";
import { isGiftCardP24Session, settleGiftCardP24 } from "@/lib/giftCards";
import { pushInBackground } from "@/lib/adminPush";
import { notifyTokensCredited } from "@/lib/customerPush";

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const {
    merchantId, posId, sessionId, amount, originAmount,
    currency, orderId, methodId, statement, sign,
  } = body as Record<string, unknown>;

  // Validate required fields
  if (!sessionId || !orderId || !amount || !currency || !sign) {
    console.error("[P24 WEBHOOK] Missing required fields", { sessionId: typeof sessionId === "string" ? sessionId : null });
    return NextResponse.json({ error: "Missing fields" }, { status: 400 });
  }

  // Verify signature
  const signValid = verifyNotificationSign({
    merchantId: Number(merchantId),
    posId: Number(posId),
    sessionId: String(sessionId),
    amount: Number(amount),
    originAmount: Number(originAmount),
    currency: String(currency),
    orderId: Number(orderId),
    methodId: Number(methodId),
    statement: String(statement),
    sign: String(sign),
  });

  if (!signValid) {
    console.error("[P24 WEBHOOK] Invalid signature for sessionId:", sessionId);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  // Karta podarunkowa (lib/giftCards.ts) — sesja km-gift-*: kwota, verify, kod + maile.
  if (isGiftCardP24Session(String(sessionId))) {
    const r = await settleGiftCardP24({ sessionId: String(sessionId), p24OrderId: Number(orderId), amount: Number(amount), currency: String(currency) });
    if (r === "verify_failed") return NextResponse.json({ error: "Verify failed" }, { status: 500 });
    return NextResponse.json({ received: true });
  }

  // Doladowanie tokenow AI (osobna tabela od "Order" — patrz tokenPurchases.ts)
  const tokenPurchase = await findTokenPurchaseBySession(String(sessionId));
  if (tokenPurchase) {
    if (tokenPurchase.status === "paid") {
      console.log("[P24 WEBHOOK] Token purchase already processed:", tokenPurchase.id);
      return NextResponse.json({ received: true });
    }
    // Druga linia obrony: kwota/waluta z powiadomienia vs zapisany zakup.
    // Niezgodnosc = NIE weryfikujemy (P24 zwroci srodki), alert do admina.
    if (
      Number(amount) !== Number(tokenPurchase.amount) ||
      String(currency).toLowerCase() !== String(tokenPurchase.currency || "pln").toLowerCase()
    ) {
      await alertAdmin("P24: niezgodna kwota zakupu tokenow", [
        `Zakup: ${tokenPurchase.id} (sesja ${tokenPurchase.sessionId}), user ${tokenPurchase.userId}`,
        `P24: ${formatMinor(Number(amount), String(currency))}, zapisane: ${formatMinor(tokenPurchase.amount, tokenPurchase.currency)}`,
        `Tokenow NIE doliczono, platnosci NIE zweryfikowano.`,
      ]);
      return NextResponse.json({ received: true });
    }
    try {
      await verifyTransaction({
        sessionId: String(sessionId),
        orderId: Number(orderId),
        amount: Number(amount),
        currency: String(currency).toUpperCase(),
      });
    } catch (err) {
      console.error("[P24 WEBHOOK] Verify transaction failed (token purchase):", err);
      return NextResponse.json({ error: "Verify failed" }, { status: 500 });
    }
    // pending -> paid i saldo w jednej transakcji; drugi rownolegly webhook nic nie doliczy.
    const credited = await markTokenPurchasePaidAndCredit(tokenPurchase);
    if (credited) {
      console.log(`[P24 WEBHOOK] ✅ Token purchase paid: +${tokenPurchase.tokens} tokenow dla user ${tokenPurchase.userId}`);
      // Push do aplikacji klienta (lib/customerPush.ts) — w tle, blad nie wplywa na webhook.
      pushInBackground(() => notifyTokensCredited(tokenPurchase.userId, tokenPurchase.tokens, tokenPurchase.id));
    } else {
      console.log("[P24 WEBHOOK] Token purchase already processed (race):", tokenPurchase.id);
    }
    return NextResponse.json({ received: true });
  }

  // Obciazenie najemcy za braki/uszkodzenia (lib/rentalChargesServer.ts).
  const chargePay = await findChargePayment(String(sessionId));
  if (chargePay) {
    const { charge } = chargePay;
    if (charge.status !== "open") {
      console.log("[P24 WEBHOOK] Rental charge already processed:", charge.id, charge.status);
      if (charge.status === "cancelled" || charge.paidHow !== `P24 ${sessionId}`) {
        await alertAdmin("P24: wpłata za rozliczenie najmu, które nie jest otwarte", [
          `Obciążenie ${charge.id} (najem ${charge.rentalId}) ma status ${charge.status}.`,
          `Wpłata ${formatMinor(Number(amount), String(currency))}, sesja ${sessionId}: NIE zweryfikowana, Przelewy24 zwróci ją automatycznie.`,
        ]).catch(() => {});
      }
      return NextResponse.json({ received: true });
    }
    if (Number(amount) !== chargePay.amount || Number(amount) !== charge.amountGrosze || String(currency).toUpperCase() !== "PLN") {
      await alertAdmin("P24: niezgodna kwota rozliczenia najmu", [
        `Obciążenie ${charge.id} (najem ${charge.rentalId}), sesja ${sessionId}`,
        `P24: ${formatMinor(Number(amount), String(currency))}, oczekiwane: ${formatMinor(charge.amountGrosze, "pln")}`,
        `Płatności NIE zweryfikowano.`,
      ]);
      return NextResponse.json({ received: true });
    }
    try {
      await verifyTransaction({ sessionId: String(sessionId), orderId: Number(orderId), amount: Number(amount), currency: "PLN" });
    } catch (err) {
      console.error("[P24 WEBHOOK] Verify transaction failed (rental charge):", err);
      return NextResponse.json({ error: "Verify failed" }, { status: 500 });
    }
    if (await markRentalChargePaid(charge, `P24 ${sessionId}`)) {
      console.log(`[P24 WEBHOOK] ✅ Rental charge paid: ${charge.id} ${formatPln(charge.amountGrosze)}`);
      const rental = await getRental(charge.rentalId).catch(() => null);
      await alertAdmin("Rozliczenie najmu zapłacone", [
        `${rental?.rentalNumber ?? charge.rentalId}: ${formatPln(charge.amountGrosze)} (${rental?.customerName ?? ""})`,
      ]).catch(() => {});
    }
    return NextResponse.json({ received: true });
  }

  // Wypozyczenie (lib/rentals.ts) — osobna tabela, jak doladowania tokenow.
  const rentalPay =await findRentalPayment(String(sessionId));
  if (rentalPay) {
    const { rental } = rentalPay;
    if (rental.status !== "pending") {
      console.log("[P24 WEBHOOK] Rental already processed:", rental.rentalNumber);
      // Inna sesja niz oplacona = druga wplata (np. dwie karty P24). NIE
      // weryfikujemy jej — P24 zwroci srodki placacemu.
      if (rental.sessionId !== String(sessionId)) {
        await alertAdmin("P24: druga wpłata za to samo wypożyczenie", [
          `${rental.rentalNumber} (${rental.customerEmail}) — opłacone wcześniej sesją ${rental.sessionId}.`,
          `Nowa wpłata ${formatMinor(Number(amount), String(currency))}, sesja ${sessionId}: NIE zweryfikowana, Przelewy24 zwróci ją automatycznie.`,
        ]).catch(() => {});
      }
      return NextResponse.json({ received: true });
    }
    const expected = rentalPay.amount;
    if (Number(amount) !== expected || String(currency).toUpperCase() !== "PLN") {
      await alertAdmin("P24: niezgodna kwota wypożyczenia", [
        `Wypożyczenie: ${rental.rentalNumber} (sesja ${rental.sessionId}), ${rental.customerEmail}`,
        `P24: ${formatMinor(Number(amount), String(currency))}, oczekiwane: ${formatMinor(expected, "pln")}`,
        `Płatności NIE zweryfikowano.`,
      ]);
      return NextResponse.json({ received: true });
    }
    try {
      await verifyTransaction({ sessionId: String(sessionId), orderId: Number(orderId), amount: Number(amount), currency: "PLN" });
    } catch (err) {
      console.error("[P24 WEBHOOK] Verify transaction failed (rental):", err);
      return NextResponse.json({ error: "Verify failed" }, { status: 500 });
    }
    const paid = await markRentalPaid(rental, String(sessionId), rentalPay.deposit);
    if (paid) {
      console.log(`[P24 WEBHOOK] ✅ Rental paid: ${paid.rentalNumber}`);
      if (paid.orderId) await autoEnqueueOrderReceipt(paid.orderId);
      const mail = await sendMail({
        to: paid.customerEmail,
        subject: RENTAL_EMAIL_SUBJECTS.paid,
        html: rentalPaidEmail({
          customerName: paid.customerName, rentalNumber: paid.rentalNumber, days: paid.days,
          fee: formatPln(paid.feeGrosze), deposit: formatPln(paid.depositGrosze), pickupPoint: paid.pickupPoint,
        }),
      }).catch((e) => ({ ok: false, error: String(e) }));
      if (!mail.ok) console.error("[P24 WEBHOOK] rental mail failed", paid.rentalNumber, mail.error);
      await alertAdmin("Nowe wypożyczenie opłacone", [
        `${paid.rentalNumber}: ${paid.days} dni, ${paid.customerName} <${paid.customerEmail}>`,
        `Przypisz kalkulator i nadaj paczkę: /admin/rentals`,
      ]).catch(() => {});
    }
    return NextResponse.json({ received: true });
  }

  // Find order — po p24SessionId albo po dodatkowej sesji z linku
  // "Dokończ płatność" (lib/paymentReminders.ts, /api/p24/resume).
  const extraOrderId = await orderIdForPaymentSession(String(sessionId));
  const rows = await prisma.$queryRaw<Array<{ id: string; orderNumber: string }>>`
    SELECT id, "orderNumber"
    FROM "Order"
    WHERE "p24SessionId" = ${String(sessionId)} OR id = ${extraOrderId ?? ""}
    LIMIT 1
  `;

  if (!rows.length) {
    console.error("[P24 WEBHOOK] Order not found for sessionId:", sessionId);
    // Return 200 so P24 doesn't retry indefinitely
    return NextResponse.json({ received: true });
  }

  // Wspolna sciezka z przypomnieniami/auto-anulowaniem (lib/paymentReminders.ts):
  // porownanie kwoty, verify, atomowe pending->paid, kupon, paragon, mail,
  // wplata po anulowaniu -> notatka + alert.
  const result = await settleP24OrderPayment({
    orderId: rows[0].id,
    sessionId: String(sessionId),
    p24OrderId: Number(orderId),
    amount: Number(amount),
    currency: String(currency),
    source: "webhook",
  });

  if (result === "verify_failed") {
    return NextResponse.json({ error: "Verify failed" }, { status: 500 });
  }
  if (result === "already_paid") {
    console.log("[P24 WEBHOOK] Already processed:", rows[0].orderNumber);
  }
  return NextResponse.json({ received: true });
}
