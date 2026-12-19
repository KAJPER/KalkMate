import { prisma } from "@/lib/db";
import { registerFlow, sendFlowMail, alreadySent, canSendMarketing, flowUrl, getFlowConfig } from "@/lib/mailing/core";
import { flowEmail } from "@/lib/email-templates/flows";
import { localeFromCountry, type EmailLocale } from "@/lib/email-templates/locale";
import { unsubscribeUrl } from "@/lib/newsletter";
import {
  REFERRAL_DISCOUNT_PCT,
  REFERRAL_HOLD_DAYS,
  REFERRAL_REWARD_TOKENS,
  ensureReferralCode,
  grantDueReferralRewards,
} from "@/lib/affiliates";

// ===========================================================================
// "Polec znajomemu" (lib/affiliates.ts, sekcja ReferralCode/ReferralReward).
//  - referral-invite (marketing, wymaga zgody): X dni po dostarczeniu (albo
//    oplaceniu, gdy brak daty doreczenia) zamowienia — kod polecajacy klienta,
//    znajomy -5%, polecajacy tokeny AI. Raz na konto (refKey = userId).
//  - referral-reward (transakcyjny): przyznanie tokenow po 14 dniach od
//    oplacenia zamowienia znajomego. run() tego flow PRZYZNAJE nagrody
//    (grantDueReferralRewards — idempotentne), a potem wysyla powiadomienia.
//    Gdyby flow byl wylaczony w adminie, nagrody i tak przyznaje panel
//    polecajacego (/api/referral GET) i przebieg referral-invite.
// ===========================================================================

export const REFERRAL_INVITE_FLOW = "referral-invite";
export const REFERRAL_REWARD_FLOW = "referral-reward";

const INVITE_DEFAULTS = { delayDays: 10, windowDays: 60, maxPerRun: 50 };

type L3 = "pl" | "en" | "de";
const l3 = (l: EmailLocale): L3 => (l === "pl" || l === "de" ? l : "en");

function fmtTokens(n: number, l: L3): string {
  return n.toLocaleString(l === "pl" ? "pl-PL" : l === "de" ? "de-DE" : "en-GB");
}

const PANEL_PATH = "/panel?tab=referral";

// --- Tresci ----------------------------------------------------------------

function inviteContent(locale: EmailLocale, code: string, email: string) {
  const l = l3(locale);
  const pct = REFERRAL_DISCOUNT_PCT;
  const tok = fmtTokens(REFERRAL_REWARD_TOKENS, l);
  const link = flowUrl(`/?ref=${code}`, REFERRAL_INVITE_FLOW);
  const T = {
    pl: {
      subject: `Poleć KalkMate znajomemu — on −${pct}%, Ty ${tok} tokenów AI`,
      pre: `Twój osobisty kod: ${code}`,
      eyebrow: "Poleć znajomemu",
      title: "Znasz kogoś, komu przyda się KalkMate?",
      body: `Mamy nadzieję, że KalkMate dobrze Ci służy. Jeśli ktoś ze znajomych też szykuje się do matury — podziel się swoim kodem.\n\n- **Znajomy** dostaje **−${pct}%** na pierwszy zakup (wpisuje kod w polu „Kod rabatowy" albo wchodzi z Twojego linku).\n- **Ty** dostajesz **${tok} tokenów AI** na konto — ${REFERRAL_HOLD_DAYS} dni po opłaceniu jego zamówienia (czas na ewentualne odstąpienie od umowy).\n\nTwój link: [${link.split("?")[0]}?ref=${code}](${link})\n\nKod i licznik poleceń znajdziesz w panelu, w zakładce „Poleć znajomemu".`,
      label: "Twój kod polecający",
      note: `Znajomy −${pct}% · Ty +${tok} tokenów`,
      cta: "Otwórz panel",
    },
    en: {
      subject: `Recommend KalkMate to a friend — they get ${pct}% off, you get ${tok} AI tokens`,
      pre: `Your personal code: ${code}`,
      eyebrow: "Refer a friend",
      title: "Know someone who'd like KalkMate?",
      body: `We hope KalkMate is serving you well. If a friend is preparing for exams too — share your code.\n\n- **Your friend** gets **${pct}% off** their first purchase (they enter the code in the "Discount code" field or use your link).\n- **You** get **${tok} AI tokens** added to your account — ${REFERRAL_HOLD_DAYS} days after their order is paid (the withdrawal period).\n\nYour link: [${link.split("?")[0]}?ref=${code}](${link})\n\nYour code and referral counter are in your account panel, under "Refer a friend".`,
      label: "Your referral code",
      note: `Friend ${pct}% off · You +${tok} tokens`,
      cta: "Open panel",
    },
    de: {
      subject: `Empfiehl KalkMate weiter — dein Freund spart ${pct} %, du bekommst ${tok} KI-Tokens`,
      pre: `Dein persönlicher Code: ${code}`,
      eyebrow: "Freunde werben",
      title: "Kennst du jemanden, dem KalkMate helfen würde?",
      body: `Wir hoffen, KalkMate leistet dir gute Dienste. Wenn sich auch jemand aus deinem Freundeskreis auf Prüfungen vorbereitet — teile deinen Code.\n\n- **Dein Freund** erhält **${pct} % Rabatt** auf den ersten Kauf (Code im Feld „Rabattcode" eingeben oder über deinen Link bestellen).\n- **Du** bekommst **${tok} KI-Tokens** gutgeschrieben — ${REFERRAL_HOLD_DAYS} Tage nach Bezahlung seiner Bestellung (Widerrufsfrist).\n\nDein Link: [${link.split("?")[0]}?ref=${code}](${link})\n\nCode und Zähler findest du im Kundenkonto unter „Freunde werben".`,
      label: "Dein Empfehlungscode",
      note: `Freund −${pct} % · Du +${tok} Tokens`,
      cta: "Kundenkonto öffnen",
    },
  }[l];
  return {
    subject: T.subject,
    html: flowEmail({
      locale,
      preheader: T.pre,
      eyebrow: T.eyebrow,
      title: T.title,
      body: T.body,
      code: { code, label: T.label, note: T.note },
      ctaText: T.cta,
      ctaUrl: flowUrl(PANEL_PATH, REFERRAL_INVITE_FLOW),
      unsubscribeUrl: unsubscribeUrl(email),
    }),
  };
}

// Mail serwisowy: tylko informacja o doladowaniu salda — bez zachet/ofert.
function rewardContent(locale: EmailLocale, tokens: number, orderNumber: string | null) {
  const l = l3(locale);
  const tok = fmtTokens(tokens, l);
  const T = {
    pl: {
      subject: `Dodaliśmy ${tok} tokenów AI za polecenie`,
      eyebrow: "Poleć znajomemu",
      title: `+${tok} tokenów AI na Twoim koncie`,
      body: `Osoba, której poleciłeś KalkMate, opłaciła zamówienie${orderNumber ? ` (${orderNumber})` : ""}, a ${REFERRAL_HOLD_DAYS}-dniowy termin na odstąpienie od umowy minął. Zgodnie z zasadami programu „Poleć znajomemu" dopisaliśmy do Twojego salda **${tok} tokenów AI**.\n\nSaldo i historię poleceń widzisz w panelu klienta.`,
      cta: "Zobacz saldo",
      foot: "Wiadomość serwisowa dotycząca Twojego konta KalkMate.",
    },
    en: {
      subject: `${tok} AI tokens added for your referral`,
      eyebrow: "Refer a friend",
      title: `+${tok} AI tokens in your account`,
      body: `The person you referred paid for their order${orderNumber ? ` (${orderNumber})` : ""} and the ${REFERRAL_HOLD_DAYS}-day withdrawal period has passed. As per the "Refer a friend" rules, we've added **${tok} AI tokens** to your balance.\n\nYou can see your balance and referral history in your account panel.`,
      cta: "View balance",
      foot: "Service message about your KalkMate account.",
    },
    de: {
      subject: `${tok} KI-Tokens für deine Empfehlung gutgeschrieben`,
      eyebrow: "Freunde werben",
      title: `+${tok} KI-Tokens auf deinem Konto`,
      body: `Die von dir geworbene Person hat ihre Bestellung bezahlt${orderNumber ? ` (${orderNumber})` : ""} und die ${REFERRAL_HOLD_DAYS}-tägige Widerrufsfrist ist abgelaufen. Gemäß den Regeln von „Freunde werben" haben wir deinem Guthaben **${tok} KI-Tokens** gutgeschrieben.\n\nGuthaben und Verlauf siehst du in deinem Kundenkonto.`,
      cta: "Guthaben ansehen",
      foot: "Servicenachricht zu deinem KalkMate-Konto.",
    },
  }[l];
  return {
    subject: T.subject,
    html: flowEmail({
      locale,
      eyebrow: T.eyebrow,
      title: T.title,
      body: T.body,
      ctaText: T.cta,
      ctaUrl: flowUrl(PANEL_PATH, REFERRAL_REWARD_FLOW),
      footerNote: T.foot,
    }),
  };
}

// Jezyk klienta: kraj jego ostatniego zamowienia (jak potwierdzenia zamowien).
async function localeForUser(userId: string): Promise<EmailLocale> {
  const o = await prisma.order.findFirst({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: { customerCountry: true },
  });
  return localeFromCountry(o?.customerCountry);
}

// --- Przebiegi -------------------------------------------------------------

/** Przyznaje nalezne nagrody i wysyla powiadomienia. Zwraca liczbe maili. */
export async function runReferralRewards(now = Date.now()): Promise<number> {
  const granted = await grantDueReferralRewards({ now });
  let sent = 0;
  for (const g of granted) {
    const { subject, html } = rewardContent(await localeForUser(g.referrerId), g.tokens, g.orderNumber);
    const st = await sendFlowMail({
      flowId: REFERRAL_REWARD_FLOW, to: g.email, refKey: g.rewardId, subject, html,
      locale: await localeForUser(g.referrerId),
    });
    if (st === "sent") sent++;
  }
  return sent;
}

/** Zaproszenia do polecania — X dni po dostarczeniu/oplaceniu zamowienia. */
export async function runReferralInvites(now = Date.now()): Promise<number> {
  // Nagrody przyznajemy niezaleznie od tego, czy flow powiadomien jest wlaczony.
  await grantDueReferralRewards({ now }).catch((e) => console.error("[referral] grant failed:", e));

  const cfg = await getFlowConfig(REFERRAL_INVITE_FLOW, INVITE_DEFAULTS);
  const DAY = 86_400_000;
  const newest = now - cfg.delayDays * DAY;
  const oldest = now - cfg.windowDays * DAY;
  const orders = await prisma.order.findMany({
    where: {
      status: "paid",
      userId: { not: null },
      NOT: { fulfillmentStatus: "cancelled" },
      createdAt: { gte: new Date(oldest - 30 * DAY) }, // zapas na dostawe
    },
    select: { userId: true, createdAt: true, paidAt: true, deliveredAt: true },
    orderBy: { createdAt: "asc" },
  });
  const due = new Set<string>();
  for (const o of orders) {
    if (!o.userId) continue;
    const base = (o.deliveredAt ?? o.paidAt ?? o.createdAt).getTime();
    if (base <= newest && base >= oldest) due.add(o.userId);
  }

  let sent = 0;
  for (const userId of due) {
    if (sent >= cfg.maxPerRun) break;
    if (await alreadySent(REFERRAL_INVITE_FLOW, userId)) continue;
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
    if (!user?.email) continue;
    // Bez zgody marketingowej nie generujemy nawet kodu z mailem (kod i tak
    // jest w panelu).
    if (!(await canSendMarketing(user.email))) continue;
    const code = await ensureReferralCode(userId);
    if (!code) continue;
    const locale = await localeForUser(userId);
    const { subject, html } = inviteContent(locale, code, user.email);
    const st = await sendFlowMail({ flowId: REFERRAL_INVITE_FLOW, to: user.email, refKey: userId, subject, html, locale });
    if (st === "sent") sent++;
  }
  return sent;
}

registerFlow({
  id: REFERRAL_INVITE_FLOW,
  name: "Poleć znajomemu — zaproszenie",
  description: `${INVITE_DEFAULTS.delayDays} dni po dostarczeniu (lub opłaceniu) zamówienia: osobisty kod polecający — znajomy −${REFERRAL_DISCOUNT_PCT}%, klient tokeny AI. Raz na konto, tylko ze zgodą marketingową.`,
  category: "marketing",
  defaultEnabled: true,
  run: () => runReferralInvites(),
  preview: (locale) => inviteContent(locale, "POLECAB7KM", "jan@example.com"),
});

registerFlow({
  id: REFERRAL_REWARD_FLOW,
  name: "Poleć znajomemu — przyznane tokeny",
  description: `Przyznaje polecającemu ${REFERRAL_REWARD_TOKENS.toLocaleString("pl-PL")} tokenów AI ${REFERRAL_HOLD_DAYS} dni po opłaceniu (niezwróconego) zamówienia znajomego i wysyła powiadomienie (mail serwisowy).`,
  category: "transactional",
  defaultEnabled: true,
  run: () => runReferralRewards(),
  preview: (locale) => rewardContent(locale, REFERRAL_REWARD_TOKENS, "KM-20261219-0042"),
});
