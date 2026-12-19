import { randomBytes, randomUUID } from "crypto";
import { prisma } from "@/lib/db";
import {
  registerFlow, sendFlowMail, canSendMarketing, alreadySent, getFlowConfig, ensureMailingTables, normalizeEmail,
} from "@/lib/mailing/core";
import { ensureCouponEmailColumns } from "@/lib/mailing/coupon";
import { flowEmail } from "@/lib/email-templates/flows";
import { localeFromCountry, isEmailLocale, type EmailLocale } from "@/lib/email-templates/locale";
import {
  deliveredMail, tipsMail, lowTokensMail, rentalBuyMail, type OnbMail,
} from "@/lib/email-templates/onboarding";
import { langForEmail, unsubscribeUrl } from "@/lib/newsletter";
import { ensureRentalTable } from "@/lib/rentals";
import { getProductCents } from "@/lib/shopPrice";
import { TOKEN_PACKS } from "@/lib/tokenPacks";
import { MIN_TOKENS_FOR_AI } from "@/lib/tokenGrants";

// ===========================================================================
// Onboarding i cykl zycia klienta:
//   onboarding-delivered  (transactional) — "Pierwsze kroki" po dostawie
//   onboarding-tips-7d    (transactional) — 5 trikow 7 dni po dostawie
//   low-ai-tokens         (transactional) — niskie saldo User.tokenBalance;
//                                           akapit z oferta TYLKO przy zgodzie
//   rental-to-purchase    (marketing)     — X dni przed koncem najmu: kup na
//                                           wlasnosc, czynsz odliczony kuponem
// Kazdy przebieg ma limit wysylek (MAX_PER_RUN), refKey zapobiega duplikatom.
// ===========================================================================

const DAY = 86_400_000;
const MAX_PER_RUN = 50;

export const ONB_DELIVERED = "onboarding-delivered";
export const ONB_TIPS = "onboarding-tips-7d";
export const LOW_TOKENS = "low-ai-tokens";
export const RENTAL_BUY = "rental-to-purchase";

function render(locale: EmailLocale, m: OnbMail, unsub?: string): { subject: string; html: string } {
  const { subject, ...content } = m;
  return { subject, html: flowEmail({ ...content, locale, unsubscribeUrl: unsub }) };
}

// Zamowienia z wypozyczen maja wlasne maile (email-templates/rentals.ts) —
// onboarding "po zakupie" ich nie dotyczy.
async function rentalOrderIds(): Promise<Set<string>> {
  await ensureRentalTable();
  const rows = await prisma.$queryRaw<{ orderId: string }[]>`
    SELECT "orderId" FROM "Rental" WHERE "orderId" IS NOT NULL`;
  return new Set(rows.map((r) => r.orderId));
}

// Dostarczone (fulfilled), oplacone zamowienia z deliveredAt w [from, to].
async function deliveredOrders(from: Date, to: Date) {
  const orders = await prisma.order.findMany({
    where: { fulfillmentStatus: "fulfilled", paidAt: { not: null }, deliveredAt: { gte: from, lte: to } },
    select: { id: true, orderNumber: true, customerName: true, customerEmail: true, customerCountry: true, deliveredAt: true },
    orderBy: { deliveredAt: "asc" },
  });
  const rental = await rentalOrderIds();
  return orders.filter((o) => !rental.has(o.id));
}

async function runDeliveredFlow(
  flowId: string,
  minAgeDays: number,
  maxAgeDays: number,
  build: (l: EmailLocale, d: { name: string | null; orderNumber: string }) => OnbMail,
): Promise<number> {
  const now = Date.now();
  const orders = await deliveredOrders(new Date(now - maxAgeDays * DAY), new Date(now - minAgeDays * DAY));
  let sent = 0;
  for (const o of orders) {
    if (sent >= MAX_PER_RUN) break;
    if (await alreadySent(flowId, o.id)) continue;
    const locale = localeFromCountry(o.customerCountry);
    const { subject, html } = render(locale, build(locale, { name: o.customerName, orderNumber: o.orderNumber }));
    const st = await sendFlowMail({ flowId, to: o.customerEmail, refKey: o.id, subject, html, locale });
    if (st === "sent") sent++;
    if (st === "disabled") break;
  }
  return sent;
}

// --- 1. Pierwsze kroki ------------------------------------------------------

registerFlow({
  id: ONB_DELIVERED,
  name: "Onboarding: pierwsze kroki po dostawie",
  description:
    "Po dostarczeniu zamówienia (status „dostarczone”, max 14 dni wstecz): włączenie, Wi-Fi, kod AI, dobre zdjęcie zadania, reset fabryczny, link do /pomoc. Bez promocji. Raz na zamówienie.",
  category: "transactional",
  defaultEnabled: true,
  // 0..14 dni po dostawie — po wdrozeniu nie zalewamy starych klientow.
  run: () => runDeliveredFlow(ONB_DELIVERED, 0, 14, deliveredMail),
  preview: (locale) => render(locale, deliveredMail(locale, { name: "Jan Kowalski", orderNumber: "KM-2026-0123" })),
});

// --- 2. Triki po 7 dniach ---------------------------------------------------

registerFlow({
  id: ONB_TIPS,
  name: "Onboarding: 5 trików po 7 dniach",
  description:
    "7 dni po dostawie zamówienia: tryb offline, historia rozwiązań, notatki/sprawdziany, aktualizacje OTA, prośba o kontakt przy problemie. Bez rabatów. Raz na zamówienie.",
  category: "transactional",
  defaultEnabled: true,
  // Okno 7..14 dni — przerwa crona nie gubi maili, a starzy klienci ich nie dostana.
  run: () => runDeliveredFlow(ONB_TIPS, 7, 14, tipsMail),
  preview: (locale) => render(locale, tipsMail(locale, { name: "Jan Kowalski", orderNumber: "KM-2026-0123" })),
});

// --- 3. Niskie saldo tokenow AI ----------------------------------------------

export interface LowTokensConfig {
  threshold: number;     // saldo ponizej = mail
  activeDays: number;    // tylko konta z uzyciem AI w tylu ostatnich dniach
  cooldownDays: number;  // max 1 mail na konto na tyle dni
}
export const LOW_TOKENS_DEFAULTS: LowTokensConfig = { threshold: 150_000, activeDays: 14, cooldownDays: 30 };

/** Jezyk maila dla konta: zapamietany przy rejestracji > kraj ostatniego zamowienia > TLD > PL. */
async function localeForUser(userId: string, email: string): Promise<EmailLocale> {
  try {
    const rows = await prisma.$queryRaw<{ lang: string }[]>`
      SELECT "lang" FROM "UserLanguage" WHERE "email" = ${email} LIMIT 1`;
    if (rows[0] && isEmailLocale(rows[0].lang)) return rows[0].lang;
  } catch { /* tabela jeszcze nie istnieje */ }
  const order = await prisma.order.findFirst({
    where: { OR: [{ userId }, { customerEmail: email }], customerCountry: { not: null } },
    orderBy: { createdAt: "desc" },
    select: { customerCountry: true },
  });
  if (order?.customerCountry) return localeFromCountry(order.customerCountry);
  return langForEmail(email) ?? "pl";
}

async function sentRecentlyToUser(flowId: string, userId: string, days: number): Promise<boolean> {
  await ensureMailingTables();
  const since = new Date(Date.now() - days * DAY).toISOString();
  const rows = await prisma.$queryRaw<{ n: number | bigint }[]>`
    SELECT COUNT(*) AS n FROM "MailingSend"
    WHERE "flowId" = ${flowId} AND "refKey" LIKE ${`${userId}:%`} AND "createdAt" >= ${since}
      AND "status" IN ('sent', 'sending')`;
  return Number(rows[0]?.n ?? 0) > 0;
}

export async function runLowTokens(): Promise<number> {
  const cfg = await getFlowConfig<LowTokensConfig>(LOW_TOKENS, LOW_TOKENS_DEFAULTS);
  const since = new Date(Date.now() - cfg.activeDays * DAY);
  // Aktywni = rozwiazanie z kalkulatora albo rozmowa w czacie panelu w ostatnich dniach.
  const [solves, convs] = await Promise.all([
    prisma.deviceSolve.findMany({ where: { createdAt: { gte: since }, userId: { not: null } }, select: { userId: true }, distinct: ["userId"] }),
    prisma.conversation.findMany({ where: { updatedAt: { gte: since } }, select: { userId: true }, distinct: ["userId"] }),
  ]);
  const active = [...new Set([...solves.map((s) => s.userId!), ...convs.map((c) => c.userId)])];
  if (!active.length) return 0;

  const today = new Date().toISOString().slice(0, 10);
  let sent = 0;
  // Paczkami, zeby nie budowac gigantycznego IN (...).
  for (let i = 0; i < active.length && sent < MAX_PER_RUN; i += 200) {
    const ids = active.slice(i, i + 200);
    const placeholders = ids.map(() => "?").join(",");
    const users = await prisma.$queryRawUnsafe<{ id: string; email: string; name: string | null; tokenBalance: number | bigint | null }[]>(
      `SELECT "id", "email", "name", "tokenBalance" FROM "User" WHERE "id" IN (${placeholders}) AND COALESCE("tokenBalance", 0) < ?`,
      ...ids, cfg.threshold,
    );
    for (const u of users) {
      if (sent >= MAX_PER_RUN) break;
      const to = normalizeEmail(u.email);
      if (!to) continue;
      if (await sentRecentlyToUser(LOW_TOKENS, u.id, cfg.cooldownDays)) continue;
      const locale = await localeForUser(u.id, to);
      // Jedyny wyjatek od "bez promocji": akapit z oferta tylko przy aktywnej zgodzie.
      const withOffer = await canSendMarketing(to);
      const { subject, html } = render(
        locale,
        lowTokensMail(locale, {
          name: u.name, balance: Number(u.tokenBalance ?? 0), minForAi: MIN_TOKENS_FOR_AI, packs: TOKEN_PACKS, withOffer,
        }),
        withOffer ? unsubscribeUrl(to) : undefined,
      );
      const st = await sendFlowMail({ flowId: LOW_TOKENS, to, refKey: `${u.id}:${today}`, subject, html, locale });
      if (st === "sent") sent++;
      if (st === "disabled") return sent;
    }
  }
  return sent;
}

registerFlow({
  id: LOW_TOKENS,
  name: "Niskie saldo tokenów AI",
  description:
    "Gdy saldo tokenów AI aktywnego konta (użycie AI w ostatnich 14 dniach) spadnie poniżej progu (domyślnie 150 000): informacja i jak doładować. Akapit z ofertą tylko przy zgodzie marketingowej. Max raz na 30 dni na konto.",
  category: "transactional",
  defaultEnabled: true,
  run: runLowTokens,
  preview: (locale) =>
    render(
      locale,
      lowTokensMail(locale, { name: "Jan Kowalski", balance: 84_000, minForAi: MIN_TOKENS_FOR_AI, packs: TOKEN_PACKS, withOffer: true }),
      "https://kalkmate.pl/api/newsletter/unsubscribe?e=preview",
    ),
});

// --- 4. Wypozyczenie -> zakup -----------------------------------------------

export interface RentalBuyConfig {
  daysBefore: number;      // ile dni przed koncem najmu
  maxCreditPct: number;    // odliczenie max % ceny
  codeGraceDays: number;   // kod wazny do konca najmu + tyle dni
}
export const RENTAL_BUY_DEFAULTS: RentalBuyConfig = { daysBefore: 5, maxCreditPct: 50, codeGraceDays: 7 };

/** Odliczenie = zaplacony czynsz, max `maxPct`% ceny (cena po odliczeniu nie schodzi ponizej kosztu). */
export function rentalCredit(feeGrosze: number, priceGrosze: number, maxPct = RENTAL_BUY_DEFAULTS.maxCreditPct): number {
  const cap = Math.floor((priceGrosze * Math.max(0, Math.min(100, maxPct))) / 100);
  return Math.max(0, Math.min(Math.round(feeGrosze), cap));
}

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/**
 * Jednorazowy kupon KWOTOWY (Coupon.type 'fixed', value w groszach PLN),
 * opcjonalnie przypiety do e-maila. Odpowiednik createPersonalCoupon (ktory
 * robi tylko %), wzorem lib/mailing/coupon.ts.
 */
export async function createFixedPersonalCoupon(opts: {
  email: string | null;
  grosze: number;
  expiresAt: string;   // ISO
  prefix: string;
  source: string;      // flowId
  maxUses?: number;
}): Promise<{ code: string; grosze: number; expiresAt: string }> {
  await ensureCouponEmailColumns();
  const grosze = Math.max(1, Math.round(opts.grosze));
  const email = opts.email ? opts.email.trim().toLowerCase() : null;
  for (let attempt = 0; attempt < 5; attempt++) {
    const bytes = randomBytes(6);
    let suffix = "";
    for (let i = 0; i < 6; i++) suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    const code = `${opts.prefix.toUpperCase().replace(/[^A-Z0-9]/g, "")}-${suffix}`;
    const n = await prisma.$executeRaw`
      INSERT OR IGNORE INTO "Coupon" ("id", "code", "type", "value", "active", "maxUses", "usedCount", "expiresAt", "createdAt", "email", "source")
      VALUES (${randomUUID()}, ${code}, 'fixed', ${grosze}, 1, ${opts.maxUses ?? 1}, 0, ${opts.expiresAt}, ${new Date().toISOString()}, ${email}, ${opts.source})`;
    if (Number(n) === 1) return { code, grosze, expiresAt: opts.expiresAt };
  }
  throw new Error("createFixedPersonalCoupon: nie udalo sie wygenerowac unikalnego kodu");
}

async function deactivateCoupon(code: string): Promise<void> {
  await prisma.$executeRaw`UPDATE "Coupon" SET "active" = 0 WHERE "code" = ${code}`;
}

interface RentalCandidate {
  id: string; rentalNumber: string; customerName: string; customerEmail: string;
  feeGrosze: number | bigint; endAt: string; createdAt: string; orderId: string | null;
}

/** Czy osoba juz kupila kalkulator (oplacone zamowienie po rozpoczeciu najmu, nie z najmu). */
async function boughtSince(email: string, sinceIso: string, rentalOrderIdsSet: Set<string>): Promise<boolean> {
  const orders = await prisma.order.findMany({
    where: { customerEmail: email, paidAt: { gte: new Date(sinceIso) } },
    select: { id: true },
  });
  return orders.some((o) => !rentalOrderIdsSet.has(o.id));
}

export async function runRentalToPurchase(): Promise<number> {
  const cfg = await getFlowConfig<RentalBuyConfig>(RENTAL_BUY, RENTAL_BUY_DEFAULTS);
  await ensureRentalTable();
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const soonIso = new Date(now + cfg.daysBefore * DAY).toISOString();
  const rentals = await prisma.$queryRaw<RentalCandidate[]>`
    SELECT "id", "rentalNumber", "customerName", "customerEmail", "feeGrosze", "endAt", "createdAt", "orderId"
    FROM "Rental"
    WHERE "status" = 'active' AND "endAt" IS NOT NULL AND "endAt" > ${nowIso} AND "endAt" <= ${soonIso}
    ORDER BY "endAt" ASC`;
  if (!rentals.length) return 0;

  const rentalOrders = await rentalOrderIds();
  const priceGrosze = (await getProductCents()).pln;
  let sent = 0;
  for (const r of rentals) {
    if (sent >= MAX_PER_RUN) break;
    const to = normalizeEmail(r.customerEmail);
    if (!to) continue;
    if (await alreadySent(RENTAL_BUY, r.id)) continue;
    // Kupon generujemy TYLKO gdy mail moze pojsc (zgoda) — bez martwych kodow.
    if (!(await canSendMarketing(to))) continue;
    if (await boughtSince(to, r.createdAt, rentalOrders)) continue;
    const credit = rentalCredit(Number(r.feeGrosze), priceGrosze, cfg.maxCreditPct);
    if (credit <= 0) continue;

    const expiresAt = new Date(new Date(r.endAt).getTime() + cfg.codeGraceDays * DAY).toISOString();
    const coupon = await createFixedPersonalCoupon({
      email: to, grosze: credit, expiresAt, prefix: "ZOSTAN", source: RENTAL_BUY, maxUses: 1,
    });
    const locale: EmailLocale = langForEmail(to) ?? "pl";
    const { subject, html } = render(
      locale,
      rentalBuyMail(locale, {
        name: r.customerName, rentalNumber: r.rentalNumber, endAt: r.endAt, priceGrosze, creditGrosze: credit,
        code: coupon.code, codeExpiresAt: expiresAt, email: to,
      }),
      unsubscribeUrl(to),
    );
    const st = await sendFlowMail({ flowId: RENTAL_BUY, to, refKey: r.id, subject, html, locale });
    if (st === "sent") sent++;
    // Nie poszlo (duplikat z rownoleglego crona, brak zgody, blad) — kod nie moze zostac aktywny.
    else await deactivateCoupon(coupon.code);
    if (st === "disabled") break;
  }
  return sent;
}

registerFlow({
  id: RENTAL_BUY,
  name: "Wypożyczenie → zakup",
  description:
    "5 dni przed końcem aktywnego najmu (tylko ze zgodą marketingową): oferta zakupu na własność z osobistym kuponem kwotowym = zapłacony czynsz (max 50% ceny), ważnym do końca najmu + 7 dni, przypiętym do e-maila. Raz na najem.",
  category: "marketing",
  defaultEnabled: false,
  run: runRentalToPurchase,
  preview: (locale) => {
    const end = new Date(Date.now() + 5 * DAY).toISOString();
    return render(
      locale,
      rentalBuyMail(locale, {
        name: "Jan Kowalski", rentalNumber: "WYP-2026-0042", endAt: end, priceGrosze: 69900,
        creditGrosze: rentalCredit(14900, 69900), code: "ZOSTAN-ABC234",
        codeExpiresAt: new Date(Date.parse(end) + 7 * DAY).toISOString(), email: "jan@example.com",
      }),
      "https://kalkmate.pl/api/newsletter/unsubscribe?e=preview",
    );
  },
});
