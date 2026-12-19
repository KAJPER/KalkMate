// Porzucone platnosci Stripe (klienci zagraniczni, EUR) — jedno przypomnienie.
//
// Zamowienie Stripe powstaje w bazie dopiero w webhooku po udanej platnosci
// (api/webhooks/stripe), wiec porzucony PaymentIntent nie zostawial sladu.
// Ten modul NIE zmienia sciezki zamowienia — tylko obok niej notuje probe:
//
//   1. create-payment-intent -> recordCheckoutStart(): wiersz per PaymentIntent
//      (upsert po paymentIntentId). Starsze otwarte wiersze tego samego adresu
//      zamykamy jako "superseded" — przypominamy tylko o najnowszej probie
//      (klient czesto klika "zaplac" kilka razy).
//   2. webhook payment_intent.succeeded -> markCheckoutCompleted(): wiersz
//      tego PI + wszystkie otwarte wiersze tego adresu -> completedAt.
//   3. cron co godzine (api/cron/tracking) -> sendAbandonedCheckoutReminders():
//      wiersze 2-48 h, otwarte, bez przypomnienia, nie wypisane. Przed wysylka:
//      status PI w Stripe (succeeded/processing/requires_capture = zamykamy),
//      oplacone zamowienie na ten adres po probie (tez P24) = zamykamy,
//      max 1 przypomnienie na adres na 7 dni, max MAX_PER_RUN maili na przebieg.
//      Przypomnienie "zajmujemy" atomowo (UPDATE ... WHERE reminderCount = 0)
//      PRZED wysylka; wysylka nieudana = cofamy (nastepny cron ponowi).
//   4. Ten sam job kasuje wiersze starsze niz RETENTION_DAYS.
//
// Podstawa: uzasadniony interes, JEDNO przypomnienie, bez marketingu/rabatu,
// link "wypisz sie" (api/abandoned/unsubscribe) — flow "abandoned-checkout-reminder".
// Osoby z AKTYWNA zgoda marketingowa (canSendMarketing) dostaja zamiast tego
// wersje z osobistym kodem −5% (flow "abandoned-checkout-coupon",
// lib/mailing/flows/abandoned.ts): kod jednorazowy, wazny 4 dni, przypiety do
// adresu, max 1 kod na adres na 30 dni (kolejne porzucenie w tym czasie = ten
// sam kod, jesli jeszcze wazny, inaczej zwykle przypomnienie). Do tego max 1
// "ostatnie przypomnienie" >= 48 h po kodzie, gdy kod niewykorzystany
// (sendAbandonedCouponLastCalls). Ten modul to JEDYNA sciezka wysylki obu
// flow (flow nie maja `run`); oba mozna wylaczyc w panelu (isFlowEnabled). Wypisanie zapisujemy tez w
// AbandonedCheckoutOptOut (sam adres), zeby przetrwalo kasowanie wierszy po
// 30 dniach. Adres wypisany z newslettera (NewsletterUnsubscribe) tez pomijamy.
//
// Wylacznik awaryjny: ABANDONED_REMINDERS_OFF=1 — cron nie wysyla (zapisy i
// sprzatanie dzialaja dalej). Test na sucho: GET /api/cron/abandoned-checkouts?dryRun=1
// z naglowkiem x-cron-secret.
//
// Tabele poza Prisma (raw SQL, tworzone leniwie — jak CustomerReview).
// Znaczniki czasu w ms jako BIGINT.

import { randomUUID } from "crypto";
import { prisma } from "@/lib/db";
import { stripe } from "@/lib/stripe";
import { sendMail } from "@/lib/mailer";
import { abandonedCheckoutEmail, abandonedCheckoutSubject, localeFromCountry } from "@/lib/email-templates";
import { abandonedCouponEmail, abandonedCouponSubject } from "@/lib/email-templates/payments";
import { signLink, verifyLink } from "@/lib/linkTokens";
import { isLocale, localeHomeUrl, SITE_URL, type Locale } from "@/lib/i18n";
import { canSendMarketing, ensureMailingTables, isFlowEnabled, sendFlowMail } from "@/lib/mailing/core";
import { ensureCouponEmailColumns } from "@/lib/mailing/coupon";
import { unsubscribeUrl as marketingUnsubscribeUrl } from "@/lib/newsletter";
import { countActiveReservations } from "@/lib/coupons";
import {
  ABANDONED_COUPON_FLOW_ID, ABANDONED_REMINDER_FLOW_ID, ABANDONED_LAST_CALL_AFTER_HOURS, ABANDONED_LAST_CALL_MIN_LEFT_HOURS,
  abandonedCouponFor, abandonedCouponUsable, logAbandonedReminderSend, purgeMailingRetention, type AbandonedCouponRow,
} from "@/lib/mailing/flows/abandoned";

const HOUR_MS = 3600_000;
const DAY_MS = 24 * HOUR_MS;
const REMIND_AFTER_HOURS = 2;
const REMIND_BEFORE_HOURS = 48;
const SAME_EMAIL_GAP_DAYS = 7;
const RETENTION_DAYS = 30;
const MAX_PER_RUN = 20;
// Ile wierszy maksymalnie sprawdzamy w jednym przebiegu (kazdy = zapytanie do Stripe).
const MAX_CHECKS_PER_RUN = 60;

const UNSUB_PURPOSE = "abandoned-unsub";

let _ready = false;
async function ensureTables(): Promise<void> {
  if (_ready) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "AbandonedCheckout" (
      "id"              TEXT PRIMARY KEY,
      "paymentIntentId" TEXT NOT NULL UNIQUE,
      "email"           TEXT NOT NULL,
      "name"            TEXT NOT NULL DEFAULT '',
      "lang"            TEXT NOT NULL DEFAULT 'en',
      "country"         TEXT NOT NULL DEFAULT '',
      "amount"          INTEGER NOT NULL DEFAULT 0,
      "currency"        TEXT NOT NULL DEFAULT 'eur',
      "summary"         TEXT NOT NULL DEFAULT '',
      "createdAt"       BIGINT NOT NULL,
      "remindedAt"      BIGINT,
      "reminderCount"   INTEGER NOT NULL DEFAULT 0,
      "completedAt"     BIGINT,
      "closedReason"    TEXT,
      "unsubscribed"    INTEGER NOT NULL DEFAULT 0
    )`);
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "AbandonedCheckout_email" ON "AbandonedCheckout" ("email")`);
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "AbandonedCheckout_createdAt" ON "AbandonedCheckout" ("createdAt")`);
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "AbandonedCheckoutOptOut" (
      "email"     TEXT PRIMARY KEY,
      "createdAt" BIGINT NOT NULL
    )`);
  // Jak w lib/reviews.ts — na wypadek, gdyby newsletter jeszcze jej nie utworzyl.
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "NewsletterUnsubscribe" (
      "email"     TEXT PRIMARY KEY,
      "createdAt" TEXT NOT NULL
    )`);
  _ready = true;
}

const normEmail = (e: string) => String(e || "").trim().toLowerCase();

function maskEmail(e: string): string {
  const [local, domain] = e.split("@");
  if (!domain) return "***";
  return `${local.slice(0, 2)}***@${domain}`;
}

// createdAt/paidAt w "Order" bywaja INTEGER (ms), TEXT ISO albo Date z Prismy.
function toMs(v: unknown): number {
  if (v === null || v === undefined) return NaN;
  if (v instanceof Date) return v.getTime();
  if (typeof v === "number" || typeof v === "bigint") return Number(v);
  const s = String(v);
  return /^\d+$/.test(s) ? Number(s) : Date.parse(s);
}

// === 1. Zapis proby platnosci (create-payment-intent) ===

export async function recordCheckoutStart(p: {
  paymentIntentId: string;
  email: string;
  name: string;
  lang: string | null | undefined;
  country: string;
  amount: number;
  currency: string;
  quantity: number;
}): Promise<void> {
  try {
    await ensureTables();
    const email = normEmail(p.email);
    if (!email || !p.paymentIntentId) return;
    const lang: Locale = isLocale(p.lang) ? p.lang : localeFromCountry(p.country);
    const now = Date.now();
    const summary = `KalkMate v3.0${p.quantity > 1 ? ` x${p.quantity}` : ""}`;
    const optedOut = await isOptedOut(email);
    await prisma.$executeRaw`
      INSERT INTO "AbandonedCheckout"
        ("id", "paymentIntentId", "email", "name", "lang", "country", "amount", "currency", "summary", "createdAt", "unsubscribed")
      VALUES (${randomUUID()}, ${p.paymentIntentId}, ${email}, ${String(p.name || "").slice(0, 120)}, ${lang},
              ${String(p.country || "").toUpperCase()}, ${Math.round(Number(p.amount) || 0)}, ${String(p.currency || "eur").toLowerCase()},
              ${summary}, ${now}, ${optedOut ? 1 : 0})
      ON CONFLICT("paymentIntentId") DO UPDATE SET
        "email" = excluded."email", "name" = excluded."name", "lang" = excluded."lang",
        "country" = excluded."country", "amount" = excluded."amount", "currency" = excluded."currency",
        "summary" = excluded."summary", "unsubscribed" = excluded."unsubscribed"`;
    // Przypominamy tylko o najnowszej probie danego adresu.
    await prisma.$executeRaw`
      UPDATE "AbandonedCheckout"
      SET "completedAt" = ${now}, "closedReason" = 'superseded'
      WHERE "email" = ${email} AND "paymentIntentId" <> ${p.paymentIntentId}
        AND "completedAt" IS NULL AND "reminderCount" = 0`;
  } catch (e) {
    console.error("[abandonedCheckouts] recordCheckoutStart failed:", e);
  }
}

// === 2. Udana platnosc (webhook Stripe) ===

export async function markCheckoutCompleted(paymentIntentId: string, email: string | null | undefined): Promise<void> {
  try {
    await ensureTables();
    const now = Date.now();
    await prisma.$executeRaw`
      UPDATE "AbandonedCheckout" SET "completedAt" = ${now}, "closedReason" = 'paid'
      WHERE "paymentIntentId" = ${paymentIntentId}`;
    const e = normEmail(email || "");
    if (e) {
      await prisma.$executeRaw`
        UPDATE "AbandonedCheckout" SET "completedAt" = ${now}, "closedReason" = 'paid_other'
        WHERE "email" = ${e} AND "completedAt" IS NULL`;
    }
  } catch (err) {
    console.error("[abandonedCheckouts] markCheckoutCompleted failed:", err);
  }
}

// === Wypisanie ===

async function isOptedOut(email: string): Promise<boolean> {
  const rows = await prisma.$queryRaw<{ n: number | bigint }[]>`
    SELECT (SELECT COUNT(*) FROM "AbandonedCheckoutOptOut" WHERE "email" = ${email})
         + (SELECT COUNT(*) FROM "NewsletterUnsubscribe" WHERE "email" = ${email}) AS n`;
  return Number(rows[0]?.n ?? 0) > 0;
}

export function abandonedUnsubscribeUrl(email: string, lang: string): string {
  const e = normEmail(email);
  return `${SITE_URL}/api/abandoned/unsubscribe?e=${encodeURIComponent(e)}&t=${signLink(UNSUB_PURPOSE, e)}&l=${encodeURIComponent(lang)}`;
}

export function verifyAbandonedUnsubscribe(email: string, token: string): boolean {
  return verifyLink(UNSUB_PURPOSE, normEmail(email), token);
}

export async function unsubscribeAbandoned(email: string): Promise<void> {
  await ensureTables();
  const e = normEmail(email);
  if (!e) return;
  await prisma.$executeRaw`
    INSERT OR IGNORE INTO "AbandonedCheckoutOptOut" ("email", "createdAt") VALUES (${e}, ${Date.now()})`;
  await prisma.$executeRaw`UPDATE "AbandonedCheckout" SET "unsubscribed" = 1 WHERE "email" = ${e}`;
}

// === 3. Przypomnienia (cron) ===

export function abandonedShopUrl(lang: Locale): string {
  const utm = "utm_source=reminder&utm_medium=email&utm_campaign=abandoned_checkout";
  return `${localeHomeUrl(lang)}?${utm}#kup-teraz`;
}

// Wersja z kodem: bez wlasnych UTM — sendFlowMail dokleja utm_campaign=<flowId>.
function abandonedCouponShopUrl(lang: Locale): string {
  return `${localeHomeUrl(lang)}#kup-teraz`;
}

interface Candidate {
  id: string;
  paymentIntentId: string;
  email: string;
  name: string;
  lang: string;
  country: string;
  createdAt: number | bigint;
}

export interface AbandonedReminderResult {
  dryRun: boolean;
  disabled?: boolean;
  checked: number;
  sent: string[];                                   // PaymentIntent id
  sentWithCoupon?: string[];                        // podzbior sent: wersja z kodem −5%
  lastCalls?: string[];                             // "kod wygasa" (zamaskowane adresy)
  wouldSend?: { pi: string; email: string; lang: string; ageHours: number; variant: "coupon" | "plain" }[];
  closed: { pi: string; reason: string }[];         // zamkniete bez maila
  deferred: string[];                               // Stripe nie odpowiedzial — nastepny przebieg
  failed: string[];                                 // wysylka nieudana — nastepny przebieg
  purged: number;                                   // skasowane wiersze > RETENTION_DAYS
}

export async function sendAbandonedCheckoutReminders(opts: { dryRun?: boolean; limit?: number } = {}): Promise<AbandonedReminderResult> {
  const dryRun = !!opts.dryRun;
  const limit = Math.max(0, Math.min(opts.limit ?? MAX_PER_RUN, MAX_PER_RUN));
  const disabled = process.env.ABANDONED_REMINDERS_OFF === "1";
  await ensureTables();
  const now = Date.now();
  const result: AbandonedReminderResult = {
    dryRun, checked: 0, sent: [], sentWithCoupon: [], lastCalls: [], closed: [], deferred: [], failed: [], purged: 0,
  };
  if (dryRun) result.wouldSend = [];
  if (disabled) result.disabled = true;

  // 4. Retencja.
  const purgeBefore = now - RETENTION_DAYS * DAY_MS;
  if (dryRun) {
    const r = await prisma.$queryRaw<{ n: number | bigint }[]>`
      SELECT COUNT(*) AS n FROM "AbandonedCheckout" WHERE "createdAt" < ${purgeBefore}`;
    result.purged = Number(r[0]?.n ?? 0);
  } else {
    result.purged = Number(await prisma.$executeRaw`DELETE FROM "AbandonedCheckout" WHERE "createdAt" < ${purgeBefore}`);
    // Log wysylek flow (24 mies.) i adresy w wygaslych kodach osobistych — raz na dobe.
    await purgeMailingRetention().catch((e) => console.error("[abandonedCheckouts] mailing retention failed:", e));
  }

  if (disabled && !dryRun) return result;

  const newest = now - REMIND_AFTER_HOURS * HOUR_MS;
  const oldest = now - REMIND_BEFORE_HOURS * HOUR_MS;
  const rows = await prisma.$queryRaw<Candidate[]>`
    SELECT "id", "paymentIntentId", "email", "name", "lang", "country", "createdAt"
    FROM "AbandonedCheckout"
    WHERE "completedAt" IS NULL AND "reminderCount" = 0 AND "unsubscribed" = 0
      AND "createdAt" BETWEEN ${oldest} AND ${newest}
    ORDER BY "createdAt" ASC
    LIMIT ${MAX_CHECKS_PER_RUN}`;

  const close = async (row: Candidate, reason: string) => {
    result.closed.push({ pi: row.paymentIntentId, reason });
    if (dryRun) return;
    await prisma.$executeRaw`
      UPDATE "AbandonedCheckout" SET "completedAt" = ${Date.now()}, "closedReason" = ${reason}
      WHERE "id" = ${row.id} AND "completedAt" IS NULL AND "reminderCount" = 0`;
  };
  const emailsThisRun = new Set<string>();
  let queued = 0;
  const reminderOn = await isFlowEnabled(ABANDONED_REMINDER_FLOW_ID);
  const couponOn = await isFlowEnabled(ABANDONED_COUPON_FLOW_ID);

  for (const row of rows) {
    if (queued >= limit) break;
    result.checked++;
    const email = normEmail(row.email);
    const created = Number(row.createdAt);

    if (await isOptedOut(email)) {
      result.closed.push({ pi: row.paymentIntentId, reason: "unsubscribed" });
      if (!dryRun) await prisma.$executeRaw`UPDATE "AbandonedCheckout" SET "unsubscribed" = 1 WHERE "id" = ${row.id}`;
      continue;
    }

    // Max 1 przypomnienie na adres na SAME_EMAIL_GAP_DAYS.
    const gapFrom = now - SAME_EMAIL_GAP_DAYS * DAY_MS;
    const recent = await prisma.$queryRaw<{ n: number | bigint }[]>`
      SELECT COUNT(*) AS n FROM "AbandonedCheckout"
      WHERE "email" = ${email} AND "id" <> ${row.id} AND "remindedAt" IS NOT NULL AND "remindedAt" >= ${gapFrom}`;
    if (emailsThisRun.has(email) || Number(recent[0]?.n ?? 0) > 0) {
      await close(row, "email_recently_reminded");
      continue;
    }

    // Wersja: z kodem (zgoda marketingowa + flow wlaczony) albo zwykla.
    const marketingOk = couponOn && (await canSendMarketing(email).catch(() => false));
    if (!marketingOk && !reminderOn) {
      await close(row, "flow_disabled");
      continue;
    }

    // Zamowienie na ten adres po tej probie: oplacone (Stripe/P24) albo
    // oczekujace P24 (tam dziala wlasne przypomnienie — lib/paymentReminders.ts).
    const orders = await prisma.$queryRaw<{ status: string; fulfillmentStatus: string | null; createdAt: unknown; paidAt: unknown }[]>`
      SELECT status, "fulfillmentStatus", "createdAt", "paidAt" FROM "Order"
      WHERE lower("customerEmail") = ${email} AND status IN ('paid', 'pending')`;
    const margin = 10 * 60_000; // zegar / kolejnosc zapisow
    const paidAfter = orders.some((o) => o.status === "paid" &&
      (toMs(o.createdAt) >= created - margin || toMs(o.paidAt) >= created - margin));
    if (paidAfter) {
      await close(row, "order_paid");
      continue;
    }
    const pendingAfter = orders.some((o) => o.status === "pending" && o.fulfillmentStatus !== "cancelled" &&
      toMs(o.createdAt) >= created - margin);
    if (pendingAfter) {
      await close(row, "order_pending_p24");
      continue;
    }

    // Status w Stripe (webhook mogl nie dojsc albo jeszcze sie przetwarza).
    let piStatus: string;
    try {
      piStatus = (await stripe.paymentIntents.retrieve(row.paymentIntentId)).status;
    } catch (e) {
      console.warn(`[abandonedCheckouts] Stripe retrieve ${row.paymentIntentId} failed, skip this run:`, e instanceof Error ? e.message : e);
      result.deferred.push(row.paymentIntentId);
      continue;
    }
    if (piStatus === "succeeded" || piStatus === "processing" || piStatus === "requires_capture") {
      await close(row, `pi_${piStatus}`);
      continue;
    }

    const lang: Locale = isLocale(row.lang) ? row.lang : "en";
    emailsThisRun.add(email);
    queued++;

    if (dryRun) {
      result.wouldSend!.push({
        pi: row.paymentIntentId, email: maskEmail(email), lang,
        ageHours: Math.round(((now - created) / HOUR_MS) * 10) / 10,
        variant: marketingOk ? "coupon" : "plain",
      });
      continue;
    }

    // Kod −5% (nowy albo ten sam z ostatnich 30 dni, jesli wciaz wazny).
    // Generowany PRZED zajeciem wiersza — gdyby claim przegral wyscig albo
    // wysylka padla, nastepna proba uzyje tego samego kodu (nie tworzy drugiego).
    let coupon: Awaited<ReturnType<typeof abandonedCouponFor>> = null;
    if (marketingOk) {
      coupon = await abandonedCouponFor(email).catch((e) => {
        console.error("[abandonedCheckouts] coupon failed:", e);
        return null;
      });
    }
    if (!coupon && !reminderOn) {
      await close(row, "flow_disabled");
      emailsThisRun.delete(email);
      queued--;
      continue;
    }

    // Zajmij przypomnienie atomowo (rownolegly przebieg nie wysle drugi raz).
    const sentAt = Date.now();
    const claimed = await prisma.$executeRaw`
      UPDATE "AbandonedCheckout" SET "reminderCount" = 1, "remindedAt" = ${sentAt}
      WHERE "id" = ${row.id} AND "reminderCount" = 0 AND "completedAt" IS NULL AND "unsubscribed" = 0`;
    if (Number(claimed) !== 1) continue;

    let mail: { ok: boolean; error?: string } | null = null;
    if (coupon) {
      const status = await sendFlowMail({
        flowId: ABANDONED_COUPON_FLOW_ID,
        to: email,
        refKey: `checkout:${row.id}`,
        subject: abandonedCouponSubject(lang, coupon.pct, coupon.expiresAt),
        html: abandonedCouponEmail({
          customerName: row.name, shopUrl: abandonedCouponShopUrl(lang), email,
          code: coupon.code, pct: coupon.pct, expiresAt: coupon.expiresAt,
          unsubscribeUrl: marketingUnsubscribeUrl(email),
        }, lang),
        locale: lang,
        category: "marketing",
      }).catch((err) => {
        console.error("[abandonedCheckouts] sendFlowMail failed:", err);
        return "failed" as const;
      });
      if (status === "sent" || status === "duplicate") {
        mail = { ok: true };
        result.sentWithCoupon!.push(row.paymentIntentId);
      } else if (status === "failed") {
        mail = { ok: false };
      }
      // disabled / no_consent (zmiana w miedzyczasie) -> zwykle przypomnienie
    }

    if (!mail && reminderOn) {
      const unsub = abandonedUnsubscribeUrl(email, lang);
      mail = await sendMail({
        to: row.email,
        subject: abandonedCheckoutSubject(lang),
        html: abandonedCheckoutEmail({ customerName: row.name, shopUrl: abandonedShopUrl(lang), unsubscribeUrl: unsub }, lang),
        headers: {
          "List-Unsubscribe": `<${unsub}>, <mailto:kontakt@kalkmate.pl?subject=unsubscribe>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
      }).catch((err) => ({ ok: false, error: String(err) }));
      await logAbandonedReminderSend(email, row.id, lang, mail.ok);
    }
    if (!mail) {
      // Wersja z kodem odpadla (np. zgoda wycofana), a zwykle przypomnienie wylaczone.
      await prisma.$executeRaw`
        UPDATE "AbandonedCheckout" SET "completedAt" = ${Date.now()}, "closedReason" = 'flow_disabled'
        WHERE "id" = ${row.id}`;
      result.closed.push({ pi: row.paymentIntentId, reason: "flow_disabled" });
      continue;
    }

    if (!mail.ok) {
      await prisma.$executeRaw`
        UPDATE "AbandonedCheckout" SET "reminderCount" = 0, "remindedAt" = NULL
        WHERE "id" = ${row.id} AND "remindedAt" = ${sentAt}`;
      emailsThisRun.delete(email);
      queued--;
      result.failed.push(row.paymentIntentId);
      continue;
    }
    result.sent.push(row.paymentIntentId);
  }

  if (result.sent.length) console.log(`[abandonedCheckouts] reminders sent: ${result.sent.length} (${result.sent.join(", ")})`);

  // Ostatnie przypomnienie "kod wygasa" (flow z kodem, max 1 na kod).
  if (couponOn) {
    const lc = await sendAbandonedCouponLastCalls({ dryRun, limit: Math.max(0, limit - queued) }).catch((e) => {
      console.error("[abandonedCheckouts] last calls failed:", e);
      return [] as string[];
    });
    result.lastCalls = lc;
  }
  return result;
}

// === Ostatnie przypomnienie o kodzie −5% ===
// Kod z flow "abandoned-checkout-coupon": >= 48 h od wygenerowania, nadal
// aktywny i nieuzyty, do wygasniecia >= 6 h, brak aktywnej rezerwacji (klient
// wlasnie placi), brak oplaconego zamowienia na ten adres po wygenerowaniu,
// adres nie wypisany. Pierwszy mail z kodem musial pojsc (MailingSend 'sent').
// refKey = "lastcall:<kod>" — sendFlowMail sam pilnuje "max 1" i zgody.
export async function sendAbandonedCouponLastCalls(opts: { dryRun?: boolean; limit?: number; now?: number } = {}): Promise<string[]> {
  const dryRun = !!opts.dryRun;
  const limit = Math.max(0, Math.min(opts.limit ?? MAX_PER_RUN, MAX_PER_RUN));
  if (!limit) return [];
  await ensureTables();
  await ensureMailingTables();
  await ensureCouponEmailColumns();
  const now = opts.now ?? Date.now();
  const createdBefore = new Date(now - ABANDONED_LAST_CALL_AFTER_HOURS * HOUR_MS).toISOString();
  const expiresAfter = new Date(now + ABANDONED_LAST_CALL_MIN_LEFT_HOURS * HOUR_MS).toISOString();
  const rows = await prisma.$queryRaw<(AbandonedCouponRow & { email: string })[]>`
    SELECT c.code, c.value, c.active, c.usedCount, c.maxUses, c.expiresAt, c.createdAt, c."email" AS email
    FROM Coupon c
    WHERE c."source" = ${ABANDONED_COUPON_FLOW_ID} AND c."email" IS NOT NULL
      AND c.active = 1 AND c.usedCount = 0
      AND c.createdAt <= ${createdBefore} AND c.expiresAt > ${expiresAfter}
      AND EXISTS (SELECT 1 FROM "MailingSend" s WHERE s."flowId" = ${ABANDONED_COUPON_FLOW_ID}
                  AND s."email" = c."email" AND s."status" = 'sent' AND s."refKey" LIKE 'checkout:%')
      AND NOT EXISTS (SELECT 1 FROM "MailingSend" s WHERE s."flowId" = ${ABANDONED_COUPON_FLOW_ID}
                  AND s."refKey" = 'lastcall:' || c.code)
    ORDER BY c.createdAt ASC
    LIMIT ${limit * 3}`;
  const out: string[] = [];
  for (const c of rows) {
    if (out.length >= limit) break;
    const email = normEmail(c.email);
    if (!abandonedCouponUsable(c, now, ABANDONED_LAST_CALL_MIN_LEFT_HOURS * HOUR_MS)) continue;
    if (await isOptedOut(email)) continue;
    if ((await countActiveReservations(c.code)) > 0) continue;
    const created = Date.parse(c.createdAt);
    const orders = await prisma.$queryRaw<{ createdAt: unknown; paidAt: unknown }[]>`
      SELECT "createdAt", "paidAt" FROM "Order" WHERE lower("customerEmail") = ${email} AND status = 'paid'`;
    if (orders.some((o) => toMs(o.createdAt) >= created || toMs(o.paidAt) >= created)) continue;
    const last = await prisma.$queryRaw<{ name: string; lang: string; completedAt: number | bigint | null; closedReason: string | null }[]>`
      SELECT "name", "lang", "completedAt", "closedReason" FROM "AbandonedCheckout"
      WHERE "email" = ${email} ORDER BY "createdAt" DESC LIMIT 1`;
    if (last[0]?.closedReason === "paid" || last[0]?.closedReason === "paid_other") continue;
    const lang: Locale = isLocale(last[0]?.lang) ? (last[0]!.lang as Locale) : "en";
    if (dryRun) {
      out.push(maskEmail(email));
      continue;
    }
    const status = await sendFlowMail({
      flowId: ABANDONED_COUPON_FLOW_ID,
      to: email,
      refKey: `lastcall:${c.code}`,
      subject: abandonedCouponSubject(lang, Number(c.value), c.expiresAt!, true),
      html: abandonedCouponEmail({
        customerName: last[0]?.name ?? "", shopUrl: abandonedCouponShopUrl(lang), email,
        code: c.code, pct: Number(c.value), expiresAt: c.expiresAt!, lastCall: true,
        unsubscribeUrl: marketingUnsubscribeUrl(email),
      }, lang),
      locale: lang,
      category: "marketing",
    }).catch(() => "failed" as const);
    if (status === "sent") out.push(maskEmail(email));
  }
  if (out.length && !dryRun) console.log(`[abandonedCheckouts] coupon last calls sent: ${out.length}`);
  return out;
}
