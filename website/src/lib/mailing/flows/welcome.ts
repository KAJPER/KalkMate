import { prisma } from "@/lib/db";
import { sendMail } from "@/lib/mailer";
import { signLink, verifyLink } from "@/lib/linkTokens";
import { giveConsent, unsubscribeUrl } from "@/lib/newsletter";
import { SITE_URL, localeHomeUrl } from "@/lib/i18n";
import { flowEmail } from "@/lib/email-templates/flows";
import { INTL_LOCALE, isEmailLocale, type EmailLocale } from "@/lib/email-templates/locale";
import {
  alreadySent, canSendMarketing, isFlowEnabled, normalizeEmail, registerFlow, sendFlowMail,
  type FlowSendStatus,
} from "../core";
import { createPersonalCoupon, ensureCouponEmailColumns } from "../coupon";

// ===========================================================================
// Publiczny zapis do newslettera (exit-intent / lead magnet / stopka) z double
// opt-in + seria powitalna (welcome-1 / welcome-2 / welcome-3).
//
//  1. POST /api/newsletter-signup -> requestNewsletterSignup(): wiersz
//     "NewsletterSignupPending" + mail z linkiem potwierdzajacym (HMAC,
//     purpose "nl-signup" — osobny od linkow wypisu). ZADNEJ zgody jeszcze.
//  2. Klik w link -> /newsletter/potwierdz (przycisk, POST — skanery linkow
//     otwieraja GET-y) -> confirmNewsletterSignup(): giveConsent(email,
//     "signup", ip z zapisu), wiersz "WelcomeSeries", od razu welcome-1.
//  3. welcome-1: powitanie (+ kod -5% dla exit-intent i lead-magnet, + PDF
//     dla obu). Kod generowany DOPIERO tu (po potwierdzeniu).
//     welcome-2 po 3 dniach, welcome-3 po 7 dniach (cron co godzine).
//  Cala seria pomijana dla osob z oplaconym zamowieniem na ten adres.
// ===========================================================================

export type SignupSource = "exit-intent" | "lead-magnet" | "footer";
export const SIGNUP_SOURCES: readonly SignupSource[] = ["exit-intent", "lead-magnet", "footer"];
export function isSignupSource(v: unknown): v is SignupSource {
  return typeof v === "string" && (SIGNUP_SOURCES as readonly string[]).includes(v);
}

export const LEAD_MAGNET_PDF_URL = "https://kalkmate.pl/materialy/30-zadan-maturalnych.pdf";
const COUPON_PCT = 5;
const COUPON_DAYS = 14;
const CONFIRM_TTL_MS = 7 * 86400_000;
const RESEND_COOLDOWN_MS = 10 * 60_000;
const DAY = 86400_000;

// === Tabele ===

let _ready = false;
export async function ensureWelcomeTables(): Promise<void> {
  if (_ready) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "NewsletterSignupPending" (
      "email"     TEXT PRIMARY KEY,
      "source"    TEXT NOT NULL,
      "locale"    TEXT NOT NULL,
      "ip"        TEXT,
      "ts"        TEXT NOT NULL,
      "createdAt" TEXT NOT NULL
    )`);
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "WelcomeSeries" (
      "email"       TEXT PRIMARY KEY,
      "source"      TEXT NOT NULL,
      "locale"      TEXT NOT NULL,
      "confirmedAt" TEXT NOT NULL,
      "couponCode"  TEXT
    )`);
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "WelcomeSeries_confirmed" ON "WelcomeSeries" ("confirmedAt")`);
  _ready = true;
}

export function _resetWelcomeTablesCache(): void {
  _ready = false;
}

interface SeriesRow {
  email: string;
  source: string;
  locale: string;
  confirmedAt: string;
  couponCode: string | null;
}

async function getSeriesRow(email: string): Promise<SeriesRow | null> {
  await ensureWelcomeTables();
  const rows = await prisma.$queryRaw<SeriesRow[]>`
    SELECT "email", "source", "locale", "confirmedAt", "couponCode" FROM "WelcomeSeries" WHERE "email" = ${email} LIMIT 1`;
  return rows[0] ?? null;
}

const asLocale = (l: string | null | undefined): EmailLocale => (l && isEmailLocale(l) ? l : "pl");

/** Czy adres ma oplacone zamowienie (wtedy seria powitalna nie ma sensu). */
export async function hasPaidOrder(email: string): Promise<boolean> {
  const e = normalizeEmail(email);
  if (!e) return false;
  const rows = await prisma.$queryRaw<{ n: number | bigint }[]>`
    SELECT COUNT(*) AS n FROM "Order" WHERE LOWER(TRIM("customerEmail")) = ${e} AND "status" = 'paid'`;
  return Number(rows[0]?.n ?? 0) > 0;
}

// === Token potwierdzenia ===

const SIGNUP_PURPOSE = "nl-signup";

export function signupConfirmToken(email: string, ts: string): string {
  return signLink(SIGNUP_PURPOSE, `${email.toLowerCase()}:${ts}`);
}

export function signupConfirmUrl(email: string, ts: string, locale: EmailLocale): string {
  const e = email.toLowerCase();
  const q = new URLSearchParams({ e, ts, t: signupConfirmToken(e, ts), l: locale });
  return `${SITE_URL}/newsletter/potwierdz?${q.toString()}`;
}

/** Waliduje link (podpis + waznosc) bez zapisywania czegokolwiek — dla strony potwierdzenia. */
export function checkSignupLink(email: string, ts: string, token: string): "ok" | "invalid" | "expired" {
  const e = normalizeEmail(email);
  if (!e || !/^\d{10,16}$/.test(ts) || !token) return "invalid";
  try {
    if (!verifyLink(SIGNUP_PURPOSE, `${e}:${ts}`, token)) return "invalid";
  } catch {
    return "invalid";
  }
  if (Date.now() - Number(ts) > CONFIRM_TTL_MS) return "expired";
  return "ok";
}

// === Teksty ===

type Texts<T> = Partial<Record<EmailLocale, T>> & { en: T };
function pick<T>(t: Texts<T>, l: EmailLocale): T {
  return t[l] ?? t.en;
}

const CONFIRM_T: Texts<{ subject: string; title: string; body: string; cta: string; note: string }> = {
  pl: {
    subject: "Potwierdź zapis do newslettera KalkMate",
    title: "Potwierdź swój adres",
    body: "Ktoś (mamy nadzieję, że Ty) zapisał ten adres do newslettera KalkMate.\n\nKliknij przycisk poniżej, żeby potwierdzić zapis. Link jest ważny 7 dni.",
    cta: "Potwierdzam zapis",
    note: "Jeśli to nie Ty — zignoruj tę wiadomość. Bez potwierdzenia nie wyślemy Ci nic więcej.",
  },
  en: {
    subject: "Confirm your KalkMate newsletter subscription",
    title: "Confirm your email",
    body: "Someone (hopefully you) signed this address up for the KalkMate newsletter.\n\nClick the button below to confirm. The link is valid for 7 days.",
    cta: "Confirm subscription",
    note: "If this wasn't you, just ignore this email. Without confirmation we won't send you anything else.",
  },
  de: {
    subject: "Bestätige dein KalkMate-Newsletter-Abo",
    title: "Bestätige deine E-Mail-Adresse",
    body: "Jemand (hoffentlich du) hat diese Adresse für den KalkMate-Newsletter angemeldet.\n\nKlicke auf den Button unten, um die Anmeldung zu bestätigen. Der Link ist 7 Tage gültig.",
    cta: "Anmeldung bestätigen",
    note: "Falls du das nicht warst, ignoriere diese E-Mail einfach. Ohne Bestätigung schicken wir dir nichts weiter.",
  },
};

function fmtDate(iso: string, l: EmailLocale): string {
  try {
    return new Date(iso).toLocaleDateString(INTL_LOCALE[l] ?? "en-IE", { day: "numeric", month: "long", year: "numeric" });
  } catch {
    return iso.slice(0, 10);
  }
}

const W1_T: Texts<{
  subject: string; preheader: string; title: string; intro: string;
  pdf: string; codeLabel: string; codeNote: (date: string) => string; codeBody: string; cta: string; footer: string;
}> = {
  pl: {
    subject: "Witaj w KalkMate",
    preheader: "Dzięki za potwierdzenie zapisu.",
    title: "Witaj w KalkMate!",
    intro: "Dzięki za potwierdzenie zapisu. Raz na jakiś czas napiszemy o nowościach, promocjach i materiałach do matury — bez zasypywania skrzynki.",
    pdf: "## Twoje materiały\n\nObiecane **30 zadań maturalnych z rozwiązaniami** (PDF): [pobierz PDF](" + LEAD_MAGNET_PDF_URL + ")",
    codeLabel: "−5% na pierwszy zakup",
    codeNote: (d) => `Jednorazowy, ważny do ${d}, tylko dla zamówienia na ten adres e-mail.`,
    codeBody: "Na dobry początek — kod **−5%** na pierwszy zakup kalkulatora. Wpisz go w polu „Kod rabatowy” przy zamówieniu.",
    cta: "Zobacz KalkMate",
    footer: "Dostajesz tę wiadomość, bo zapisałeś(-aś) się do newslettera KalkMate i potwierdziłeś(-aś) adres.",
  },
  en: {
    subject: "Welcome to KalkMate",
    preheader: "Thanks for confirming your subscription.",
    title: "Welcome to KalkMate!",
    intro: "Thanks for confirming. Every now and then we'll write about news, offers and exam prep materials — no inbox flooding.",
    pdf: "## Your materials\n\nAs promised — **30 exam problems with worked solutions** (PDF): [download the PDF](" + LEAD_MAGNET_PDF_URL + ")",
    codeLabel: "−5% on your first purchase",
    codeNote: (d) => `Single use, valid until ${d}, only for an order placed with this email address.`,
    codeBody: "To get you started — a **−5%** code for your first calculator purchase. Enter it in the “Discount code” field at checkout.",
    cta: "Discover KalkMate",
    footer: "You're receiving this because you subscribed to the KalkMate newsletter and confirmed your address.",
  },
  de: {
    subject: "Willkommen bei KalkMate",
    preheader: "Danke für die Bestätigung deiner Anmeldung.",
    title: "Willkommen bei KalkMate!",
    intro: "Danke für die Bestätigung. Ab und zu schreiben wir dir über Neuigkeiten, Angebote und Lernmaterialien — ohne dein Postfach zu überfluten.",
    pdf: "## Deine Materialien\n\nWie versprochen — **30 Prüfungsaufgaben mit Lösungen** (PDF): [PDF herunterladen](" + LEAD_MAGNET_PDF_URL + ")",
    codeLabel: "−5 % auf deinen ersten Einkauf",
    codeNote: (d) => `Einmalig, gültig bis ${d}, nur für eine Bestellung mit dieser E-Mail-Adresse.`,
    codeBody: "Zum Start — ein **−5 %**-Code für deinen ersten Taschenrechner-Kauf. Gib ihn bei der Bestellung im Feld „Rabattcode“ ein.",
    cta: "KalkMate entdecken",
    footer: "Du erhältst diese E-Mail, weil du den KalkMate-Newsletter abonniert und deine Adresse bestätigt hast.",
  },
};

const W2_T: Texts<{ subject: string; preheader: string; title: string; body: string; cta: string }> = {
  pl: {
    subject: "Jak działa KalkMate — w 3 krokach",
    preheader: "Zdjęcie zadania → rozwiązanie krok po kroku.",
    title: "Jak działa KalkMate?",
    body: [
      "KalkMate to kalkulator z aparatem i sztuczną inteligencją, stworzony pod polską maturę.",
      "## W 3 krokach",
      "- **Zrób zdjęcie zadania** wbudowanym aparatem.\n- **Kalkulator wysyła je do AI** — sam, przez Wi-Fi.\n- **Rozwiązanie krok po kroku** pojawia się na ekranie OLED.",
      "## Do czego się przyda",
      "Matematyka (podstawa i rozszerzenie), fizyka, chemia i biologia — zadania w stylu arkuszy CKE, z wyjaśnieniem każdego kroku, nie tylko z wynikiem.",
      "To osobne urządzenie, nie aplikacja w telefonie — uczysz się bez telefonu w ręku i bez rozpraszających powiadomień. Kalkulator sam łączy się z Wi-Fi 2.4 GHz (sieć domowa albo hotspot), a w trybie zwykłego kalkulatora działa offline.",
    ].join("\n\n"),
    cta: "Zobacz, jak to wygląda",
  },
  en: {
    subject: "How KalkMate works — in 3 steps",
    preheader: "Photo of the problem → step-by-step solution.",
    title: "How does KalkMate work?",
    body: [
      "KalkMate is a calculator with a camera and AI, built for high-school final exams.",
      "## In 3 steps",
      "- **Take a photo of the problem** with the built-in camera.\n- **The calculator sends it to the AI** — on its own, over Wi-Fi.\n- **A step-by-step solution** appears on the OLED screen.",
      "## What it's for",
      "Maths, physics, chemistry and biology — exam-style problems explained step by step, not just the final answer.",
      "It's a standalone device, not a phone app — you study without a phone in your hand and without distracting notifications. The calculator connects to 2.4 GHz Wi-Fi by itself (home network or hotspot), and as a regular calculator it works offline.",
    ].join("\n\n"),
    cta: "See how it looks",
  },
  de: {
    subject: "So funktioniert KalkMate — in 3 Schritten",
    preheader: "Foto der Aufgabe → Lösung Schritt für Schritt.",
    title: "Wie funktioniert KalkMate?",
    body: [
      "KalkMate ist ein Taschenrechner mit Kamera und KI, gemacht für die Abiturvorbereitung.",
      "## In 3 Schritten",
      "- **Fotografiere die Aufgabe** mit der eingebauten Kamera.\n- **Der Rechner schickt sie an die KI** — selbstständig, per WLAN.\n- **Die Lösung Schritt für Schritt** erscheint auf dem OLED-Display.",
      "## Wofür",
      "Mathematik, Physik, Chemie und Biologie — Prüfungsaufgaben mit Erklärung jedes Schritts, nicht nur mit dem Ergebnis.",
      "Es ist ein eigenes Gerät, keine Handy-App — du lernst ohne Handy in der Hand und ohne ablenkende Benachrichtigungen. Der Rechner verbindet sich selbst mit 2,4-GHz-WLAN (Heimnetz oder Hotspot) und funktioniert als normaler Taschenrechner offline.",
    ].join("\n\n"),
    cta: "So sieht es aus",
  },
};

const W3_T: Texts<{
  subject: string; preheader: string; title: string; body: string;
  reminder: (days: number, code: string) => string; cta: string;
}> = {
  pl: {
    subject: "Najczęstsze pytania o KalkMate",
    preheader: "Odpowiedzi na to, o co pytają nas uczniowie i rodzice.",
    title: "O co najczęściej pytacie",
    body: [
      "## Czy mogę go użyć na maturze?",
      "Nie. KalkMate służy do nauki w domu — nie jest dopuszczony do używania na maturze, egzaminach, sprawdzianach ani kartkówkach.",
      "## Czy potrzebuję abonamentu?",
      "Nie. Kalkulator sam łączy się z Wi-Fi, a AI działa na tokenach bez abonamentu — w zestawie dostajesz 2 mln tokenów.",
      "## Gdzie znajdę opinie i więcej odpowiedzi?",
      "Opinie kupujących są na stronie produktu, a pełne FAQ — w [centrum pomocy](https://kalkmate.pl/pomoc).",
    ].join("\n\n"),
    reminder: (d, c) => `Przypominamy: Twój kod **${c}** (−5%) wygasa za ${d} ${d === 1 ? "dzień" : "dni"}, jeśli go nie wykorzystasz.`,
    cta: "Przeczytaj opinie",
  },
  en: {
    subject: "Your most common questions about KalkMate",
    preheader: "Answers to what students and parents ask us most.",
    title: "What you ask us most",
    body: [
      "## Can I use it during the exam?",
      "No. KalkMate is for studying at home — it is not approved for use in final exams, tests or quizzes.",
      "## Do I need a subscription?",
      "No. The calculator connects to Wi-Fi by itself, and the AI runs on tokens with no subscription — 2 million tokens are included.",
      "## Where can I find reviews and more answers?",
      "Customer reviews are on the product page, and the full FAQ is in our [help centre](https://kalkmate.pl/en/pomoc).",
    ].join("\n\n"),
    reminder: (d, c) => `Reminder: your code **${c}** (−5%) expires in ${d} ${d === 1 ? "day" : "days"} if unused.`,
    cta: "Read the reviews",
  },
  de: {
    subject: "Die häufigsten Fragen zu KalkMate",
    preheader: "Antworten auf das, was Schüler und Eltern uns am häufigsten fragen.",
    title: "Was ihr uns am häufigsten fragt",
    body: [
      "## Darf ich ihn in der Prüfung verwenden?",
      "Nein. KalkMate ist zum Lernen zu Hause gedacht — er ist für Abitur, Prüfungen und Klassenarbeiten nicht zugelassen.",
      "## Brauche ich ein Abo?",
      "Nein. Der Rechner verbindet sich selbst mit dem WLAN, und die KI läuft ohne Abo über Tokens — 2 Mio. Tokens sind dabei.",
      "## Wo finde ich Bewertungen und weitere Antworten?",
      "Kundenbewertungen stehen auf der Produktseite, die vollständigen FAQ im [Hilfe-Center](https://kalkmate.pl/de/pomoc).",
    ].join("\n\n"),
    reminder: (d, c) => `Erinnerung: Dein Code **${c}** (−5 %) läuft in ${d} ${d === 1 ? "Tag" : "Tagen"} ab, wenn du ihn nicht nutzt.`,
    cta: "Bewertungen lesen",
  },
};

const EYEBROW: Texts<string> = { pl: "[ newsletter ]", en: "[ newsletter ]", de: "[ newsletter ]" };

// === Budowanie maili ===

export function buildConfirmMail(email: string, ts: string, locale: EmailLocale): { subject: string; html: string } {
  const t = pick(CONFIRM_T, locale);
  return {
    subject: t.subject,
    html: flowEmail({
      locale,
      eyebrow: pick(EYEBROW, locale),
      title: t.title,
      body: t.body,
      ctaText: t.cta,
      ctaUrl: signupConfirmUrl(email, ts, locale),
      footerNote: t.note,
    }),
  };
}

export function buildWelcome1(opts: {
  email: string; locale: EmailLocale; source: string;
  coupon?: { code: string; expiresAt: string } | null;
}): { subject: string; html: string } {
  const l = opts.locale;
  const t = pick(W1_T, l);
  const parts = [t.intro];
  // Popup exit-intent obiecuje tez PDF (te same "30 zadan"), wiec oba zrodla.
  if (opts.source === "lead-magnet" || opts.source === "exit-intent") parts.push(t.pdf);
  if (opts.coupon) parts.push(t.codeBody);
  return {
    subject: t.subject,
    html: flowEmail({
      locale: l,
      preheader: t.preheader,
      eyebrow: pick(EYEBROW, l),
      title: t.title,
      body: parts.join("\n\n"),
      code: opts.coupon ? { code: opts.coupon.code, label: t.codeLabel, note: t.codeNote(fmtDate(opts.coupon.expiresAt, l)) } : undefined,
      ctaText: t.cta,
      ctaUrl: localeHomeUrl(l),
      unsubscribeUrl: unsubscribeUrl(opts.email),
      footerNote: t.footer,
    }),
  };
}

export function buildWelcome2(opts: { email: string; locale: EmailLocale }): { subject: string; html: string } {
  const l = opts.locale;
  const t = pick(W2_T, l);
  return {
    subject: t.subject,
    html: flowEmail({
      locale: l,
      preheader: t.preheader,
      eyebrow: pick(EYEBROW, l),
      title: t.title,
      body: t.body,
      ctaText: t.cta,
      ctaUrl: localeHomeUrl(l),
      unsubscribeUrl: unsubscribeUrl(opts.email),
      footerNote: pick(W1_T, l).footer,
    }),
  };
}

export function buildWelcome3(opts: {
  email: string; locale: EmailLocale; reminder?: { code: string; daysLeft: number } | null;
}): { subject: string; html: string } {
  const l = opts.locale;
  const t = pick(W3_T, l);
  const body = opts.reminder ? `${t.body}\n\n${t.reminder(opts.reminder.daysLeft, opts.reminder.code)}` : t.body;
  return {
    subject: t.subject,
    html: flowEmail({
      locale: l,
      preheader: t.preheader,
      eyebrow: pick(EYEBROW, l),
      title: t.title,
      body,
      ctaText: t.cta,
      ctaUrl: `${localeHomeUrl(l).replace(/\/$/, "")}/#opinie`,
      unsubscribeUrl: unsubscribeUrl(opts.email),
      footerNote: pick(W1_T, l).footer,
    }),
  };
}

// === Zapis (double opt-in) ===

export type SignupRequestStatus = "sent" | "cooldown" | "invalid" | "failed";

export async function requestNewsletterSignup(opts: {
  email: string; source: SignupSource; locale: EmailLocale; ip?: string | null;
}): Promise<SignupRequestStatus> {
  const email = normalizeEmail(opts.email);
  if (!email || !isSignupSource(opts.source)) return "invalid";
  await ensureWelcomeTables();
  const prev = await prisma.$queryRaw<{ ts: string }[]>`
    SELECT "ts" FROM "NewsletterSignupPending" WHERE "email" = ${email} LIMIT 1`;
  if (prev[0] && Date.now() - Number(prev[0].ts) < RESEND_COOLDOWN_MS) return "cooldown";

  const now = Date.now();
  const ts = String(now);
  await prisma.$executeRaw`
    INSERT INTO "NewsletterSignupPending" ("email", "source", "locale", "ip", "ts", "createdAt")
    VALUES (${email}, ${opts.source}, ${opts.locale}, ${opts.ip ?? null}, ${ts}, ${new Date(now).toISOString()})
    ON CONFLICT("email") DO UPDATE SET "source" = excluded."source", "locale" = excluded."locale",
      "ip" = excluded."ip", "ts" = excluded."ts", "createdAt" = excluded."createdAt"`;
  const mail = buildConfirmMail(email, ts, opts.locale);
  const res = await sendMail({ to: email, subject: mail.subject, html: mail.html });
  return res.ok ? "sent" : "failed";
}

export type SignupConfirmStatus = "confirmed" | "already" | "invalid" | "expired";

export async function confirmNewsletterSignup(opts: {
  email: string; ts: string; token: string;
}): Promise<{ status: SignupConfirmStatus; locale: EmailLocale; source: string | null }> {
  const check = checkSignupLink(opts.email, opts.ts, opts.token);
  const email = normalizeEmail(opts.email) ?? "";
  if (check !== "ok") return { status: check, locale: "pl", source: null };
  await ensureWelcomeTables();

  const pending = await prisma.$queryRaw<{ source: string; locale: string; ip: string | null }[]>`
    SELECT "source", "locale", "ip" FROM "NewsletterSignupPending" WHERE "email" = ${email} LIMIT 1`;
  if (!pending[0]) {
    const row = await getSeriesRow(email);
    if (row) return { status: "already", locale: asLocale(row.locale), source: row.source };
    return { status: "invalid", locale: "pl", source: null };
  }
  const p = pending[0];
  const locale = asLocale(p.locale);
  await giveConsent(email, "signup", p.ip);
  await prisma.$executeRaw`
    INSERT OR IGNORE INTO "WelcomeSeries" ("email", "source", "locale", "confirmedAt", "couponCode")
    VALUES (${email}, ${p.source}, ${locale}, ${new Date().toISOString()}, NULL)`;
  await prisma.$executeRaw`DELETE FROM "NewsletterSignupPending" WHERE "email" = ${email}`;
  try {
    await sendWelcome1(email);
  } catch (e) {
    // Nie blokuj potwierdzenia — cron welcome-1 sprobuje ponownie.
    console.error("[welcome] welcome-1 po potwierdzeniu:", e);
  }
  return { status: "confirmed", locale, source: p.source };
}

// === Wysylka serii ===

export type WelcomeSendStatus = FlowSendStatus | "buyer" | "missing";

export async function sendWelcome1(email: string): Promise<WelcomeSendStatus> {
  const row = await getSeriesRow(email);
  if (!row) return "missing";
  if (await hasPaidOrder(email)) return "buyer";
  // Kupon generujemy dopiero, gdy mail faktycznie moze pojsc.
  if (!(await isFlowEnabled("welcome-1"))) return "disabled";
  if (await alreadySent("welcome-1", email)) return "duplicate";
  if (!(await canSendMarketing(email))) return "no_consent";

  let coupon: { code: string; expiresAt: string } | null = null;
  if (row.source === "exit-intent" || row.source === "lead-magnet") {
    if (row.couponCode) {
      coupon = await couponInfo(row.couponCode);
    } else {
      const c = await createPersonalCoupon({ email, pct: COUPON_PCT, days: COUPON_DAYS, prefix: "WITAJ", source: "welcome-series" });
      await prisma.$executeRaw`UPDATE "WelcomeSeries" SET "couponCode" = ${c.code} WHERE "email" = ${email}`;
      coupon = { code: c.code, expiresAt: c.expiresAt };
    }
  }
  const locale = asLocale(row.locale);
  const mail = buildWelcome1({ email, locale, source: row.source, coupon });
  return sendFlowMail({ flowId: "welcome-1", to: email, refKey: email, subject: mail.subject, html: mail.html, locale });
}

async function couponInfo(code: string): Promise<{ code: string; expiresAt: string; usedCount: number } | null> {
  await ensureCouponEmailColumns();
  const rows = await prisma.$queryRaw<{ code: string; expiresAt: string | null; usedCount: number | bigint }[]>`
    SELECT "code", "expiresAt", "usedCount" FROM "Coupon" WHERE "code" = ${code} LIMIT 1`;
  const r = rows[0];
  if (!r || !r.expiresAt) return null;
  return { code: r.code, expiresAt: r.expiresAt, usedCount: Number(r.usedCount ?? 0) };
}

async function seriesRowsBetween(fromIso: string, toIso: string): Promise<SeriesRow[]> {
  await ensureWelcomeTables();
  return prisma.$queryRaw<SeriesRow[]>`
    SELECT "email", "source", "locale", "confirmedAt", "couponCode" FROM "WelcomeSeries"
    WHERE "confirmedAt" >= ${fromIso} AND "confirmedAt" <= ${toIso}
    ORDER BY "confirmedAt" LIMIT 500`;
}

const isoAgo = (ms: number) => new Date(Date.now() - ms).toISOString();

/** welcome-1 z crona: dogrywka dla potwierdzen, przy ktorych wysylka nie wyszla (max 3 dni wstecz). */
export async function runWelcome1(): Promise<number> {
  let sent = 0;
  for (const r of await seriesRowsBetween(isoAgo(3 * DAY), isoAgo(0))) {
    if ((await sendWelcome1(r.email)) === "sent") sent++;
  }
  return sent;
}

/** welcome-2: 3 dni po potwierdzeniu (okno 3-10 dni, zeby wlaczenie flow nie wysylalo do starych zapisow). */
export async function runWelcome2(): Promise<number> {
  let sent = 0;
  for (const r of await seriesRowsBetween(isoAgo(10 * DAY), isoAgo(3 * DAY))) {
    if (await alreadySent("welcome-2", r.email)) continue;
    if (await hasPaidOrder(r.email)) continue;
    const locale = asLocale(r.locale);
    const mail = buildWelcome2({ email: r.email, locale });
    if ((await sendFlowMail({ flowId: "welcome-2", to: r.email, refKey: r.email, subject: mail.subject, html: mail.html, locale })) === "sent") sent++;
  }
  return sent;
}

/** welcome-3: 7 dni po potwierdzeniu (okno 7-14 dni); przypomnienie o kodzie tylko gdy niewykorzystany i wazny. */
export async function runWelcome3(): Promise<number> {
  let sent = 0;
  for (const r of await seriesRowsBetween(isoAgo(14 * DAY), isoAgo(7 * DAY))) {
    if (await alreadySent("welcome-3", r.email)) continue;
    if (await hasPaidOrder(r.email)) continue;
    let reminder: { code: string; daysLeft: number } | null = null;
    if (r.couponCode) {
      const c = await couponInfo(r.couponCode);
      if (c && c.usedCount === 0) {
        const daysLeft = Math.ceil((new Date(c.expiresAt).getTime() - Date.now()) / DAY);
        if (daysLeft > 0) reminder = { code: c.code, daysLeft };
      }
    }
    const locale = asLocale(r.locale);
    const mail = buildWelcome3({ email: r.email, locale, reminder });
    if ((await sendFlowMail({ flowId: "welcome-3", to: r.email, refKey: r.email, subject: mail.subject, html: mail.html, locale })) === "sent") sent++;
  }
  return sent;
}

// === Rejestracja flow ===

const SAMPLE_EMAIL = "jan.kowalski@example.com";
const sampleExpiry = () => new Date(Date.now() + COUPON_DAYS * DAY).toISOString();

registerFlow({
  id: "welcome-1",
  name: "Seria powitalna 1/3 — powitanie",
  description: "Zaraz po potwierdzeniu zapisu do newslettera (exit-intent, lead magnet, stopka). Exit-intent i lead magnet dostają kod −5% (14 dni) i link do PDF „30 zadań maturalnych”. Pomijane dla osób z opłaconym zamówieniem.",
  category: "marketing",
  defaultEnabled: true,
  run: runWelcome1,
  preview: (locale) => buildWelcome1({
    email: SAMPLE_EMAIL, locale, source: "lead-magnet",
    coupon: { code: "WITAJ-ABC234", expiresAt: sampleExpiry() },
  }),
});

registerFlow({
  id: "welcome-2",
  name: "Seria powitalna 2/3 — jak działa KalkMate",
  description: "3 dni po potwierdzeniu zapisu: zdjęcie zadania → rozwiązanie krok po kroku, przedmioty maturalne. Pomijane dla kupujących.",
  category: "marketing",
  defaultEnabled: true,
  run: runWelcome2,
  preview: (locale) => buildWelcome2({ email: SAMPLE_EMAIL, locale }),
});

registerFlow({
  id: "welcome-3",
  name: "Seria powitalna 3/3 — FAQ i przypomnienie o kodzie",
  description: "7 dni po potwierdzeniu zapisu: najczęstsze pytania + przypomnienie, ile dni zostało do wygaśnięcia kodu −5% (jeśli niewykorzystany). Pomijane dla kupujących.",
  category: "marketing",
  defaultEnabled: true,
  run: runWelcome3,
  preview: (locale) => buildWelcome3({ email: SAMPLE_EMAIL, locale, reminder: { code: "WITAJ-ABC234", daysLeft: 7 } }),
});
