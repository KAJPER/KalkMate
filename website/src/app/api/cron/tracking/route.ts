import { NextRequest, NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "crypto";
import { syncAllPendingOrders } from "@/lib/inpostTracking";
import { syncAllPendingBaseCourierOrders } from "@/lib/basecourierTracking";
import { cancelStaleUnpaidOrders, STALE_DAYS } from "@/lib/orderCleanup";
import { sendPaymentReminders, type ReminderResult } from "@/lib/paymentReminders";
import { sendAbandonedCheckoutReminders, type AbandonedReminderResult } from "@/lib/abandonedCheckouts";
import { runMailingFlows, type FlowRunResult } from "@/lib/mailing";
import { ensureDailyBackup } from "@/lib/dbBackup";
import { purgeOldSupportChats } from "@/lib/supportChat";
import { claimRentalReminders, formatPln, syncRentalPickups } from "@/lib/rentals";
import { sendMail } from "@/lib/mailer";
import { rentalReminderEmail, RENTAL_EMAIL_SUBJECTS } from "@/lib/email-templates";
import { sendReviewRequests, type ReviewRequestResult } from "@/lib/reviews";
import { maybeRunDailyClaritySnapshot } from "@/lib/clarity";
import { runFwUpdateNotices, type FwNoticeResult } from "@/lib/fwUpdateNotice";
import { notifyStuckOrders, type NotifyResult } from "@/lib/adminPush";

// GET /api/cron/tracking — wolane co godzine z crona na serwerze
// (/home/ubuntu/kalkulator/tracking-cron.sh) z naglowkiem x-cron-secret.
// Sledzi InPost (Paczkomat, w tym Paczkomat nadany przez Base Courier) ORAZ
// przesylki zagraniczne nadane przez Base Courier innym kurierem (DPD, GLS,
// UPS...) — src/lib/basecourierTracking.ts. Oprocz tego wysyla przypomnienia
// "dokoncz platnosc" (src/lib/paymentReminders.ts), jedno przypomnienie o
// porzuconej platnosci Stripe (src/lib/abandonedCheckouts.ts) i anuluje porzucone
// zamowienia (platnosc pending starsza niz STALE_DAYS) — src/lib/orderCleanup.ts.
// Raz na dobe (od 06:00 Warsaw) snapshot Microsoft Clarity — src/lib/clarity.ts.
// Przypomnienia "zaktualizuj firmware" (tylko gdy admin wystartowal kampanie
// w /admin/aktualizacje) — src/lib/fwUpdateNotice.ts.
//
// Historia: poprzednia wersja iterowala po Stripe PaymentIntents (zamowienia
// ida dzis przez P24 -> nic nie znajdowala), odpytywala zly URL InPost
// (/trackings/ -> 404) i nigdy nie zmieniala statusu zamowienia. Teraz:
// tabela Order + src/lib/inpostTracking.ts + wspolna logika maili z panelu.

const CRON_SECRET = process.env.CRON_SECRET || "";

// Porownanie w stalym czasie (hash wyrownuje dlugosci, wiec timingSafeEqual
// nie rzuca i nie zdradza dlugosci sekretu).
function secretMatches(given: string | null): boolean {
  if (!CRON_SECRET || !given) return false;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(CRON_SECRET).digest();
  return timingSafeEqual(a, b);
}

// Prosty mutex w pamieci procesu: cron co godzine, ale sledzenie + backup
// potrafia trwac dlugo (InPost/Base Courier) — drugie uruchomienie w trakcie
// pierwszego wyslaloby np. podwojne przypomnienia. Zabezpieczenie przed
// "wiecznym" zamkiem: po LOCK_MAX_MS zamek uznajemy za porzucony.
const LOCK_MAX_MS = 30 * 60_000;
let runningSince: number | null = null;

export async function GET(req: NextRequest) {
  // Fail-secure: brak skonfigurowanego sekretu = brak dostepu. Tylko naglowek
  // (nie URL param) — sekrety w URL trafiaja do logow nginx.
  if (!secretMatches(req.headers.get("x-cron-secret"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (runningSince !== null && Date.now() - runningSince < LOCK_MAX_MS) {
    return NextResponse.json(
      { ok: false, error: "Poprzednie uruchomienie crona jeszcze trwa", runningSince: new Date(runningSince).toISOString() },
      { status: 409 }
    );
  }
  if (runningSince !== null) {
    console.warn(`[cron/tracking] zamek z ${new Date(runningSince).toISOString()} wyglada na porzucony — uruchamiam mimo to`);
  }
  const myRun = Date.now();
  runningSince = myRun;

  // Kazdy krok osobno: wyjatek jednego nie pomija pozostalych.
  const errors: string[] = [];
  try {
    // Kopia bazy raz na dobe (lib/dbBackup.ts) — przed reszta, niezaleznie od jej bledow.
    let backup: string | null = null;
    try {
      backup = (await ensureDailyBackup())?.name ?? null;
    } catch (e) {
      console.error("[cron/tracking] database backup failed:", e);
      backup = `ERROR: ${(e as Error).message}`;
      errors.push(`backup: ${(e as Error).message}`);
    }

    // Retencja czatu ze strony (polityka prywatnosci §5: 12 mies. od ostatniej wiadomosci).
    let supportChatsPurged = 0;
    try {
      supportChatsPurged = await purgeOldSupportChats();
    } catch (e) {
      console.error("[cron/tracking] support chat purge failed:", e);
      errors.push(`supportChatPurge: ${(e as Error).message}`);
    }

    // Snapshot Clarity (raz na dobe od 06:00 Warsaw; sam pilnuje limitu 10 zapytan/dobe).
    let clarity: { day: string; ok: boolean; skipped?: string; calls: number } | null = null;
    try {
      const r = await maybeRunDailyClaritySnapshot();
      if (r) {
        clarity = { day: r.day, ok: r.ok, skipped: r.skipped, calls: r.calls };
        if (r.errors.length) errors.push(`clarity: ${r.errors.join(" | ")}`);
      }
    } catch (e) {
      console.error("[cron/tracking] clarity snapshot failed:", e);
      errors.push(`clarity: ${(e as Error).message}`);
    }

    // Wypozyczenia: start najmu od odbioru paczki (InPost "delivered") — PRZED
    // przypomnieniami, bo przelicza termin konca (lib/rentals.ts).
    let rentalPickups: { checked: number; started: string[] } = { checked: 0, started: [] };
    try {
      rentalPickups = await syncRentalPickups();
    } catch (e) {
      console.error("[cron/tracking] rental pickups failed:", e);
      errors.push(`rentalPickups: ${(e as Error).message}`);
    }

    // Wypozyczenia: przypomnienie 3 dni przed koncem i po terminie (lib/rentals.ts).
    const rentalReminders = { before: 0, overdue: 0, failed: 0 };
    try {
      const { before, overdue } = await claimRentalReminders();
      for (const [list, isOverdue] of [[before, false], [overdue, true]] as const) {
        for (const r of list) {
          const res = await sendMail({
            to: r.customerEmail,
            subject: isOverdue ? RENTAL_EMAIL_SUBJECTS.overdue : RENTAL_EMAIL_SUBJECTS.reminder,
            html: rentalReminderEmail({
              customerName: r.customerName, rentalNumber: r.rentalNumber, days: r.days,
              fee: formatPln(r.feeGrosze), deposit: formatPln(r.depositGrosze),
              endDate: r.endAt ? new Date(r.endAt).toLocaleDateString("pl-PL", { timeZone: "Europe/Warsaw" }) : "",
            }, isOverdue),
          }).catch((e) => ({ ok: false, error: String(e) }));
          if (!res.ok) rentalReminders.failed++;
          else if (isOverdue) rentalReminders.overdue++;
          else rentalReminders.before++;
        }
      }
    } catch (e) {
      console.error("[cron/tracking] rental reminders failed:", e);
      errors.push(`rentalReminders: ${(e as Error).message}`);
    }

    let reminders: ReminderResult = { sent: [], skipped: [], failed: [] };
    try {
      reminders = await sendPaymentReminders();
    } catch (e) {
      console.error("[cron/tracking] payment reminders failed:", e);
      errors.push(`paymentReminders: ${(e as Error).message}`);
    }

    // Porzucone platnosci Stripe — jedno przypomnienie (lib/abandonedCheckouts.ts, max 20 na przebieg).
    let abandonedCheckouts: AbandonedReminderResult | null = null;
    try {
      abandonedCheckouts = await sendAbandonedCheckoutReminders();
      if (abandonedCheckouts.failed.length) errors.push(`abandonedCheckouts: ${abandonedCheckouts.failed.length} failed`);
    } catch (e) {
      console.error("[cron/tracking] abandoned checkout reminders failed:", e);
      errors.push(`abandonedCheckouts: ${(e as Error).message}`);
    }

    // Prosby o opinie 5-14 dni po dostawie (lib/reviews.ts, max 30 na przebieg).
    let reviewRequests: ReviewRequestResult = { sent: [], failed: [], skipped: 0 };
    try {
      reviewRequests = await sendReviewRequests(30);
    } catch (e) {
      console.error("[cron/tracking] review requests failed:", e);
      errors.push(`reviewRequests: ${(e as Error).message}`);
    }

    // Maile "zaktualizuj kalkulator" (aktywna kampania, max 50 na przebieg, co intervalDays).
    let fwUpdateNotices: FwNoticeResult | null = null;
    try {
      fwUpdateNotices = await runFwUpdateNotices();
      if (fwUpdateNotices.failed.length) errors.push(`fwUpdateNotices: ${fwUpdateNotices.failed.length} failed`);
    } catch (e) {
      console.error("[cron/tracking] fw update notices failed:", e);
      errors.push(`fwUpdateNotices: ${(e as Error).message}`);
    }

    // Automatyczne maile (lib/mailing — flow wlaczane w adminie, zakladka Mailing).
    let mailingFlows: FlowRunResult[] = [];
    try {
      mailingFlows = await runMailingFlows();
      for (const f of mailingFlows) if (f.error) errors.push(`mailing ${f.flowId}: ${f.error}`);
    } catch (e) {
      console.error("[cron/tracking] mailing flows failed:", e);
      errors.push(`mailing: ${(e as Error).message}`);
    }

    // Najpierw porzucone zamowienia — zeby sledzenie nie odpytywalo InPost
    // o numery, ktorych i tak nie bedzie.
    let stale: Awaited<ReturnType<typeof cancelStaleUnpaidOrders>> = { cancelled: [], skippedShipped: [] };
    try {
      stale = await cancelStaleUnpaidOrders();
    } catch (e) {
      console.error("[cron/tracking] stale order cleanup failed:", e);
      errors.push(`staleCleanup: ${(e as Error).message}`);
    }

    let results: Awaited<ReturnType<typeof syncAllPendingOrders>> = [];
    try {
      results = await syncAllPendingOrders();
    } catch (e) {
      console.error("[cron/tracking] inpost sync failed:", e);
      errors.push(`inpost: ${(e as Error).message}`);
    }
    const changed = results.filter((r) => r.changed);

    let bcResults: Awaited<ReturnType<typeof syncAllPendingBaseCourierOrders>> = [];
    try {
      bcResults = await syncAllPendingBaseCourierOrders();
    } catch (e) {
      console.error("[cron/tracking] basecourier sync failed:", e);
      errors.push(`basecourier: ${(e as Error).message}`);
    }
    const bcChanged = bcResults.filter((r) => r.changed);

    // Push "zamowienia czekaja > 3 dni" do aplikacji admina — raz dziennie od 08:00
    // (klucz dnia w AdminPushEvent), po sledzeniu, zeby liczyc aktualne statusy.
    let stuckPush: NotifyResult | null = null;
    try {
      stuckPush = await notifyStuckOrders();
    } catch (e) {
      console.error("[cron/tracking] stuck orders push failed:", e);
      errors.push(`stuckPush: ${(e as Error).message}`);
    }

    const summary = {
      ok: true,
      stuckPush,
      supportChatsPurged,
      rentalPickups,
      rentalReminders,
      checked: results.length,
      changed: changed.length,
      emailsSent: results.filter((r) => r.emailSent).length,
      unavailable: results.filter((r) => r.note === "inpost_unavailable").length,
      returnsFlagged: results.filter((r) => r.note === "return_flagged").length,
      changes: changed.map((r) => ({
        orderId: r.orderId,
        tracking: r.trackingNumber,
        inpost: r.inpostStatus,
        from: r.previousStatus,
        to: r.newStatus,
      })),
      basecourier: {
        checked: bcResults.length,
        changed: bcChanged.length,
        emailsSent: bcResults.filter((r) => r.emailSent).length,
        unavailable: bcResults.filter((r) => r.note === "basecourier_unavailable").length,
        returnsFlagged: bcResults.filter((r) => r.note === "return_flagged").length,
        changes: bcChanged.map((r) => ({
          orderId: r.orderId,
          blpaczkaOrderId: r.blpaczkaOrderId,
          status: r.status,
          from: r.previousStatus,
          to: r.newStatus,
        })),
      },
      paymentReminders: reminders,
      abandonedCheckouts,
      reviewRequests,
      fwUpdateNotices,
      mailingFlows,
      backup,
      clarity,
      staleUnpaid: {
        olderThanDays: STALE_DAYS,
        cancelled: stale.cancelled.map((o) => o.orderNumber),
        skippedShipped: stale.skippedShipped.map((o) => o.orderNumber),
      },
      // Kroki, ktore rzucily wyjatek (reszta wykonala sie normalnie).
      errors,
    };
    console.log(
      `[cron/tracking] checked=${summary.checked} changed=${summary.changed} emails=${summary.emailsSent} unavailable=${summary.unavailable} ` +
      `bcChecked=${summary.basecourier.checked} bcChanged=${summary.basecourier.changed} staleCancelled=${stale.cancelled.length} reminders=${reminders.sent.length} abandonedReminders=${abandonedCheckouts?.sent.length ?? 0} reviewRequests=${reviewRequests.sent.length}` +
      (fwUpdateNotices?.campaignId ? ` fwNotices=${fwUpdateNotices.sent.length}` : "") +
      (errors.length ? ` errors=${errors.length}` : "")
    );
    return NextResponse.json(summary);
  } catch (e) {
    console.error("[cron/tracking]", e);
    return NextResponse.json({ error: (e as Error).message, errors }, { status: 500 });
  } finally {
    if (runningSince === myRun) runningSince = null;
  }
}
