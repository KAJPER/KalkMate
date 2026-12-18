import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";
import { prisma } from "@/lib/db";
import { normalizeDeviceId } from "@/lib/device-auth";
import {
  assignRentalDevice,
  cancelRental,
  extendRental,
  getRental,
  markDepositRefunded,
  markRentalReturned,
  rentalUsingDevice,
  setRentalPendingDevice,
  startRentalAtPickup,
} from "@/lib/rentals";
import {
  cancelRentalCharge,
  chargePayUrl,
  createRentalCharge,
  getRentalCharge,
  markRentalChargePaid,
  parseChargeLines,
  parseChargePhotos,
  publicCharge,
} from "@/lib/rentalChargesServer";

// PATCH /api/admin/rentals/[id] { action, ... }
//   assign  { deviceId }  — przypisz kalkulator (start najmu: AI do konca okresu).
//            Kalkulatora jeszcze nie ma w bazie → { ok, pending: true, message }:
//            Device ID czeka i przypisze sie sam przy pierwszej rejestracji.
//   pickup               — klient odebral paczke TERAZ (recznie; normalnie cron z InPost)
//   extend  { days }      — przedluz od obecnego konca
//   return               — zwrot przyjety: kalkulator odpiety i zablokowany
//   deposit { note? }    — kaucja zwrocona (lub opis potracenia)
//   cancel  { reason? }  — anuluj (np. zwrot pieniedzy przed wysylka)
//   charge  { lines, note?, photos? } — obciaz najemce (braki/uszkodzenia/
//            opoznienie): mail z rozpiska, zdjeciami i linkiem P24
//   chargeCancel / chargePaid { chargeId, reason? } — zamknij obciazenie
//            (anuluj albo zaplacone recznie, np. zwyklym przelewem)
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authErr = await requireAdminAuth(request); if (authErr) return authErr;
  const { id } = await params;
  const rental = await getRental(id);
  if (!rental) return NextResponse.json({ ok: false, error: "Nie ma takiego wypożyczenia." }, { status: 404 });
  const body = await request.json().catch(() => ({}));
  const action = body?.action;

  try {
    if (action === "assign") {
      if (rental.status !== "paid" && rental.status !== "active") {
        return NextResponse.json({ ok: false, error: "Kalkulator można przypisać tylko do opłaconego wypożyczenia." }, { status: 409 });
      }
      const deviceId = normalizeDeviceId(body?.deviceId);
      if (!deviceId) return NextResponse.json({ ok: false, error: "Device ID: 12 znaków hex (menu kalkulatora → Device ID)." }, { status: 400 });
      const busy = await rentalUsingDevice(deviceId, rental.id);
      if (busy) {
        return NextResponse.json({ ok: false, error: `Ten kalkulator jest w aktywnym wypożyczeniu ${busy}.` }, { status: 409 });
      }
      const device = await prisma.device.findUnique({ where: { deviceId }, select: { id: true } });
      if (!device) {
        return NextResponse.json({
          ok: true,
          pending: true,
          message: `${deviceId} jeszcze się nie zarejestrował — przypisze się sam, gdy kalkulator połączy się z WiFi.`,
          rental: await setRentalPendingDevice(rental, deviceId),
        });
      }
      return NextResponse.json({ ok: true, rental: await assignRentalDevice(rental, deviceId) });
    }
    if (action === "pickup") {
      if (rental.status !== "active" || !rental.deviceId) {
        return NextResponse.json({ ok: false, error: "Najpierw przypisz kalkulator." }, { status: 409 });
      }
      if (rental.pickedUpAt) return NextResponse.json({ ok: false, error: "Odbiór jest już zapisany." }, { status: 409 });
      const done = await startRentalAtPickup(rental, new Date(), "ręcznie");
      if (!done) return NextResponse.json({ ok: false, error: "Nie udało się zapisać odbioru (odśwież stronę)." }, { status: 409 });
      return NextResponse.json({ ok: true, rental: done });
    }
    if (action === "extend") {
      const days = Math.floor(Number(body?.days));
      if (!Number.isFinite(days) || days < 1 || days > 365) return NextResponse.json({ ok: false, error: "Podaj liczbę dni 1–365." }, { status: 400 });
      if (rental.status !== "active") return NextResponse.json({ ok: false, error: "Przedłużyć można tylko aktywne wypożyczenie." }, { status: 409 });
      return NextResponse.json({ ok: true, rental: await extendRental(rental, days) });
    }
    if (action === "return") {
      if (rental.status !== "active") return NextResponse.json({ ok: false, error: "Zwrot dotyczy aktywnego wypożyczenia." }, { status: 409 });
      return NextResponse.json({ ok: true, rental: await markRentalReturned(rental) });
    }
    if (action === "deposit") {
      if (rental.status !== "returned" && rental.status !== "cancelled") {
        return NextResponse.json({ ok: false, error: "Kaucję rozlicz po zwrocie kalkulatora (albo anulowaniu)." }, { status: 409 });
      }
      if (rental.depositRefundedAt) return NextResponse.json({ ok: false, error: "Kaucja jest już rozliczona." }, { status: 409 });
      const note = typeof body?.note === "string" ? body.note.trim().slice(0, 300) : "";
      return NextResponse.json({ ok: true, rental: await markDepositRefunded(rental, note) });
    }
    if (action === "charge") {
      if (rental.status === "pending" || rental.status === "paid") {
        return NextResponse.json({ ok: false, error: "Obciążyć można dopiero wypożyczenie u klienta albo zwrócone." }, { status: 409 });
      }
      const lines = parseChargeLines(body?.lines);
      const photos = parseChargePhotos(body?.photos);
      const note = typeof body?.note === "string" ? body.note.trim().slice(0, 1500) : "";
      const res = await createRentalCharge(rental, lines, note, photos);
      return NextResponse.json({
        ok: true,
        charge: publicCharge(res.charge),
        mailOk: res.mailOk,
        mailError: res.mailError,
        payUrl: chargePayUrl(res.charge),
      });
    }
    if (action === "chargeCancel" || action === "chargePaid") {
      const charge = typeof body?.chargeId === "string" ? await getRentalCharge(body.chargeId) : null;
      if (!charge || charge.rentalId !== rental.id) return NextResponse.json({ ok: false, error: "Nie ma takiego obciążenia." }, { status: 404 });
      if (charge.status !== "open") return NextResponse.json({ ok: false, error: "To obciążenie jest już zamknięte." }, { status: 409 });
      const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 300) : "";
      const done = action === "chargeCancel"
        ? await cancelRentalCharge(charge, reason)
        : await markRentalChargePaid(charge, reason ? `ręcznie: ${reason}` : "ręcznie");
      if (!done) return NextResponse.json({ ok: false, error: "Status zmienił się w międzyczasie — odśwież stronę." }, { status: 409 });
      return NextResponse.json({ ok: true });
    }
    if (action === "cancel") {
      if (rental.status === "returned" || rental.status === "cancelled") {
        return NextResponse.json({ ok: false, error: "Tego wypożyczenia nie da się już anulować." }, { status: 409 });
      }
      const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 300) : "";
      return NextResponse.json({ ok: true, rental: await cancelRental(rental, reason) });
    }
    return NextResponse.json({ ok: false, error: "Nieznana akcja." }, { status: 400 });
  } catch (e) {
    console.error("[admin/rentals PATCH]", id, action, e);
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
