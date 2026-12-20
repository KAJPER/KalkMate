// Porzucona platnosc (Stripe, klienci zagraniczni) — dwa wpisy w panelu flow:
//
//   abandoned-checkout-reminder (transactional) — zwykle, jednorazowe
//     przypomnienie BEZ rabatu (uzasadniony interes, regulamin §11) dla osob
//     bez zgody marketingowej.
//   abandoned-checkout-coupon (marketing) — to samo przypomnienie + osobisty
//     kod −5% (WROC-XXXXXX): jednorazowy, wazny max 4 dni, przypiety do adresu
//     e-mail (lib/coupons.ts odrzuca inny adres). Tylko z aktywna zgoda
//     marketingowa. Jeden kod na adres na 30 dni. Opcjonalnie jedno "ostatnie
//     przypomnienie" (kod wygasa) >= 48 h po pierwszym, jesli kod niewykorzystany.
//
// Zaden z flow NIE ma `run` — jedyna sciezka wysylki to cron w
// lib/abandonedCheckouts.ts (sendAbandonedCheckoutReminders), ktory sprawdza
// isFlowEnabled() obu flow. Tu: rejestracja, podglad i helpery kodu.

import { prisma } from "@/lib/db";
import { ensureMailingTables, registerFlow } from "@/lib/mailing/core";
import { createPersonalCoupon, ensureCouponEmailColumns, type PersonalCoupon } from "@/lib/mailing/coupon";
import {
  abandonedCheckoutEmail, abandonedCheckoutSubject, abandonedCouponEmail, abandonedCouponSubject,
} from "@/lib/email-templates/payments";
import type { EmailLocale } from "@/lib/email-templates/locale";

export const ABANDONED_REMINDER_FLOW_ID = "abandoned-checkout-reminder";
export const ABANDONED_COUPON_FLOW_ID = "abandoned-checkout-coupon";

export const ABANDONED_COUPON_PCT = 5;
export const ABANDONED_COUPON_DAYS = 4;        // waznosc kodu (max 4 dni — regulamin)
export const ABANDONED_COUPON_PREFIX = "WROC";
export const ABANDONED_COUPON_ONE_PER_DAYS = 30; // max 1 nowy kod na adres w tym okresie
// Ostatnie przypomnienie: najwczesniej 48 h po wygenerowaniu kodu i tylko,
// gdy do wygasniecia zostalo co najmniej tyle godzin.
export const ABANDONED_LAST_CALL_AFTER_HOURS = 48;
export const ABANDONED_LAST_CALL_MIN_LEFT_HOURS = 6;

const HOUR_MS = 3600_000;
const DAY_MS = 24 * HOUR_MS;

const SAMPLE_SHOP = "https://kalkmate.pl/en#kup-teraz";

registerFlow({
  id: ABANDONED_REMINDER_FLOW_ID,
  name: "Porzucona płatność — przypomnienie (bez rabatu)",
  description:
    "Jedno przypomnienie o niedokończonej płatności, bez treści promocyjnych: Stripe 2–48 h po porzuceniu (lib/abandonedCheckouts.ts), " +
    "P24 (BLIK/przelew) 2 h–7 dni po złożeniu zamówienia, link tworzy nową transakcję (lib/paymentReminders.ts). Do osób bez zgody marketingowej.",
  category: "transactional",
  defaultEnabled: true,
  preview: (locale: EmailLocale) => ({
    subject: abandonedCheckoutSubject(locale),
    html: abandonedCheckoutEmail({
      customerName: "Anna",
      shopUrl: SAMPLE_SHOP,
      unsubscribeUrl: "https://kalkmate.pl/api/abandoned/unsubscribe?e=preview",
    }, locale),
  }),
});

registerFlow({
  id: ABANDONED_COUPON_FLOW_ID,
  name: "Porzucona płatność — kod −5% (zgoda marketingowa)",
  description:
    "Zamiast zwykłego przypomnienia, dla osób z aktywną zgodą marketingową: osobisty kod −5% (jednorazowy, ważny 4 dni, " +
    "tylko dla tego adresu; max 1 kod na 30 dni) + jedno przypomnienie przed wygaśnięciem kodu. Stripe: lib/abandonedCheckouts.ts; " +
    "P24: lib/paymentReminders.ts (link przelicza kwotę zamówienia przed nową transakcją).",
  category: "marketing",
  defaultEnabled: true,
  preview: (locale: EmailLocale) => {
    const expiresAt = new Date(Date.now() + ABANDONED_COUPON_DAYS * DAY_MS).toISOString();
    return {
      subject: abandonedCouponSubject(locale, ABANDONED_COUPON_PCT, expiresAt),
      html: abandonedCouponEmail({
        customerName: "Anna",
        shopUrl: SAMPLE_SHOP,
        email: "anna@example.com",
        code: "WROC-7K2QXM",
        pct: ABANDONED_COUPON_PCT,
        expiresAt,
        unsubscribeUrl: "https://kalkmate.pl/api/newsletter/unsubscribe?e=preview",
      }, locale),
    };
  },
});

// === Kod −5% ===

export interface AbandonedCouponRow {
  code: string;
  value: number;
  active: number;
  usedCount: number;
  maxUses: number | null;
  expiresAt: string | null;
  createdAt: string;
}

/** Najnowszy kod z tego flow dla adresu w ostatnich 30 dniach (albo null). */
export async function recentAbandonedCoupon(email: string, now = Date.now()): Promise<AbandonedCouponRow | null> {
  await ensureCouponEmailColumns();
  const since = new Date(now - ABANDONED_COUPON_ONE_PER_DAYS * DAY_MS).toISOString();
  const rows = await prisma.$queryRaw<AbandonedCouponRow[]>`
    SELECT code, value, active, usedCount, maxUses, expiresAt, createdAt FROM Coupon
    WHERE "email" = ${email.trim().toLowerCase()} AND "source" = ${ABANDONED_COUPON_FLOW_ID} AND createdAt >= ${since}
    ORDER BY createdAt DESC LIMIT 1`;
  return rows[0] ?? null;
}

/** Kod nadal do uzycia (aktywny, nieuzyty, niewygasly z zapasem minLeftMs). */
export function abandonedCouponUsable(c: AbandonedCouponRow, now = Date.now(), minLeftMs = HOUR_MS): boolean {
  if (!Number(c.active) || Number(c.usedCount) > 0) return false;
  const exp = c.expiresAt ? Date.parse(c.expiresAt) : NaN;
  return !isNaN(exp) && exp - now >= minLeftMs;
}

/**
 * Kod do maila o porzuconej platnosci. Jeden kod na adres na 30 dni:
 * jest swiezy, niewykorzystany kod -> ten sam (np. ponowiona wysylka);
 * byl kod w ostatnich 30 dniach, ale wygasl/uzyty -> null (zwykle przypomnienie);
 * brak -> nowy kod (−5%, 4 dni, przypiety do adresu).
 */
export async function abandonedCouponFor(email: string, now = Date.now()): Promise<PersonalCoupon | null> {
  const e = email.trim().toLowerCase();
  const recent = await recentAbandonedCoupon(e, now);
  if (recent) {
    if (!abandonedCouponUsable(recent, now, 12 * HOUR_MS) || !recent.expiresAt) return null;
    return { code: recent.code, pct: Number(recent.value), expiresAt: recent.expiresAt };
  }
  return createPersonalCoupon({
    email: e,
    pct: ABANDONED_COUPON_PCT,
    days: ABANDONED_COUPON_DAYS,
    prefix: ABANDONED_COUPON_PREFIX,
    source: ABANDONED_COUPON_FLOW_ID,
  });
}

/**
 * Wpis w logu wysylek (MailingSend) dla zwyklego przypomnienia — ono idzie
 * przez sendMail (wlasny link wypisu + List-Unsubscribe), nie sendFlowMail,
 * ale statystyki w panelu flow maja je widziec.
 */
export async function logAbandonedReminderSend(email: string, refKey: string, locale: string, ok: boolean): Promise<void> {
  try {
    await ensureMailingTables();
    const now = new Date().toISOString();
    const id = `abr-${refKey}-${Date.now().toString(36)}`;
    await prisma.$executeRaw`
      INSERT OR IGNORE INTO "MailingSend" ("id", "flowId", "email", "refKey", "status", "locale", "createdAt")
      VALUES (${id}, ${ABANDONED_REMINDER_FLOW_ID}, ${email.trim().toLowerCase()},
              ${ok ? refKey : `failed:${id}:${refKey}`}, ${ok ? "sent" : "failed"}, ${locale}, ${now})`;
  } catch (e) {
    console.error("[mailing/abandoned] log failed:", e);
  }
}

// === Retencja (polityka prywatnosci, sekcja 5) ===
// Log wysylek maili automatycznych (MailingSend) — 24 miesiace. Kody osobiste
// przypiete do adresu: 24 miesiace po wygasnieciu usuwamy z nich adres
// (kod zostaje do statystyk, i tak jest wygasly). Do tego niepotwierdzone
// zapisy do newslettera starsze niz 8 dni. Wolane z dziennego/
// godzinowego crona porzuconych platnosci (lib/abandonedCheckouts.ts) —
// wystarczy raz na dobe, wiec pilnujemy odstepu w pamieci procesu.
export const MAILING_LOG_RETENTION_MONTHS = 24;
let _lastPurge = 0;

export async function purgeMailingRetention(opts: { now?: number; force?: boolean } = {}): Promise<{ sends: number; coupons: number }> {
  const now = opts.now ?? Date.now();
  if (!opts.force && now - _lastPurge < 20 * HOUR_MS) return { sends: 0, coupons: 0 };
  _lastPurge = now;
  await ensureMailingTables();
  await ensureCouponEmailColumns();
  const cut = new Date(now);
  cut.setUTCMonth(cut.getUTCMonth() - MAILING_LOG_RETENTION_MONTHS);
  const cutIso = cut.toISOString();
  const sends = await prisma.$executeRaw`DELETE FROM "MailingSend" WHERE "createdAt" < ${cutIso}`;
  const coupons = await prisma.$executeRaw`
    UPDATE Coupon SET "email" = NULL
    WHERE "email" IS NOT NULL AND "source" IS NOT NULL AND expiresAt IS NOT NULL AND expiresAt < ${cutIso}`;
  // Niepotwierdzone zapisy do newslettera (tabela z flows/welcome.ts — link
  // potwierdzajacy wazny 7 dni; polityka prywatnosci obiecuje max 7 dni).
  const pendingCut = new Date(now - 8 * DAY_MS).toISOString();
  await prisma.$executeRaw`DELETE FROM "NewsletterSignupPending" WHERE "createdAt" < ${pendingCut}`.catch(() => 0);
  return { sends: Number(sends), coupons: Number(coupons) };
}
