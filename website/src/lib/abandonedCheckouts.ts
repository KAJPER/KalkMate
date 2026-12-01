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
// link "wypisz sie" (api/abandoned/unsubscribe). Wypisanie zapisujemy tez w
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
import { signLink, verifyLink } from "@/lib/linkTokens";
import { isLocale, localeHomeUrl, SITE_URL, type Locale } from "@/lib/i18n";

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
  wouldSend?: { pi: string; email: string; lang: string; ageHours: number }[];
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
  const result: AbandonedReminderResult = { dryRun, checked: 0, sent: [], closed: [], deferred: [], failed: [], purged: 0 };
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
      });
      continue;
    }

    // Zajmij przypomnienie atomowo (rownolegly przebieg nie wysle drugi raz).
    const sentAt = Date.now();
    const claimed = await prisma.$executeRaw`
      UPDATE "AbandonedCheckout" SET "reminderCount" = 1, "remindedAt" = ${sentAt}
      WHERE "id" = ${row.id} AND "reminderCount" = 0 AND "completedAt" IS NULL AND "unsubscribed" = 0`;
    if (Number(claimed) !== 1) continue;

    const unsub = abandonedUnsubscribeUrl(email, lang);
    const mail = await sendMail({
      to: row.email,
      subject: abandonedCheckoutSubject(lang),
      html: abandonedCheckoutEmail({ customerName: row.name, shopUrl: abandonedShopUrl(lang), unsubscribeUrl: unsub }, lang),
      headers: {
        "List-Unsubscribe": `<${unsub}>, <mailto:kontakt@kalkmate.pl?subject=unsubscribe>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
    }).catch((err) => ({ ok: false, error: String(err) }));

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
  return result;
}
