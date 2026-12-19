// Karty podarunkowe (lib/giftCards.ts) — dwa flow transakcyjne:
//  - gift-card-purchase-confirmation: kupujacy po oplaceniu (kod + data wysylki),
//  - gift-card-delivery: obdarowany w dniu sendAt (run co godzine), refKey = id karty.
// Oba to maile serwisowe (realizacja kupionej uslugi) — bez tresci promocyjnych,
// bez wymogu zgody marketingowej.
//
// UWAGA: nie uzywac wartosci z @/lib/giftCards na poziomie modulu — import jest
// cykliczny (lib/giftCards importuje ten plik, zeby flow byly w rejestrze).

import { registerFlow, sendFlowMail, type FlowSendStatus } from "@/lib/mailing/core";
import {
  C, FONT_BODY, FONT_MONO, ctaButton, escHtml, eyebrowBlock, headline, infoRow, infoTable, lead, body as para, shell,
} from "@/lib/email-templates/layout";
import { INTL_LOCALE, type EmailLocale } from "@/lib/email-templates/locale";
import { dueGiftCards, markGiftCardSent, sendDateOf, type GiftCardRow } from "@/lib/giftCards";

export const GIFT_CARD_DELIVERY_FLOW = "gift-card-delivery";
export const GIFT_CARD_CONFIRMATION_FLOW = "gift-card-purchase-confirmation";

const SHOP_URL = "https://kalkmate.pl/#kup-teraz";
const GIFT_PAGE_URL = "https://kalkmate.pl/karta-podarunkowa";

type L = "pl" | "en" | "de";
const lang = (l: string | null | undefined): L => (l === "pl" || l === "de" ? l : "en");

function money(cents: number): string {
  const zl = cents / 100;
  return Number.isInteger(zl) ? `${zl} zł` : `${zl.toFixed(2)} zł`;
}

// "YYYY-MM-DD" -> data w jezyku maila.
function fmtDate(date: string | null | undefined, l: L): string {
  if (!date) return "—";
  const d = new Date(`${date}T12:00:00Z`);
  if (isNaN(d.getTime())) return date;
  return new Intl.DateTimeFormat(INTL_LOCALE[l as EmailLocale] ?? "en-IE", {
    day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
  }).format(d);
}

// Dedykacja od kupujacego — tekst od klienta, WYLACZNIE escapowany (bez
// markdownu/linkow), nowe linie -> <br>.
function dedicationBox(message: string, from: string, l: L): string {
  if (!message.trim()) return "";
  const label = { pl: "Dedykacja", en: "Message", de: "Widmung" }[l];
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0;">
    <tr><td style="border-left:3px solid ${C.signal};padding:6px 0 6px 18px;">
      <div style="font-family:${FONT_MONO};font-size:10px;letter-spacing:0.2em;text-transform:uppercase;color:${C.paperDim};margin-bottom:8px;">${label}</div>
      <div style="font-family:${FONT_BODY};font-size:16px;line-height:1.6;color:${C.paper};font-style:italic;">${escHtml(message).replace(/\n/g, "<br>")}</div>
      <div style="font-family:${FONT_BODY};font-size:13px;color:${C.paperSub};margin-top:8px;">— ${escHtml(from)}</div>
    </td></tr>
  </table>`;
}

function cardBox(card: Pick<GiftCardRow, "amountCents" | "code" | "expiresAt">, l: L): string {
  const t = {
    pl: { label: "Karta podarunkowa KalkMate", code: "Twój kod", valid: "Ważna do" },
    en: { label: "KalkMate gift card", code: "Your code", valid: "Valid until" },
    de: { label: "KalkMate-Geschenkkarte", code: "Dein Code", valid: "Gültig bis" },
  }[l];
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0;">
    <tr><td align="center" bgcolor="${C.ink}" style="background:${C.ink};border:1px solid ${C.signal};border-radius:6px;padding:26px 16px;">
      <div style="font-family:${FONT_MONO};font-size:10px;letter-spacing:0.22em;text-transform:uppercase;color:${C.paperDim};">${t.label}</div>
      <div style="font-family:${FONT_BODY};font-size:44px;font-weight:800;letter-spacing:-1px;color:${C.signal};margin:10px 0 14px 0;">${escHtml(money(card.amountCents))}</div>
      <div style="font-family:${FONT_MONO};font-size:10px;letter-spacing:0.2em;text-transform:uppercase;color:${C.paperDim};margin-bottom:6px;">${t.code}</div>
      <div style="font-family:${FONT_MONO};font-size:24px;font-weight:800;letter-spacing:0.12em;color:${C.paper};">${escHtml(card.code || "")}</div>
      <div style="font-family:${FONT_BODY};font-size:12.5px;color:${C.paperSub};margin-top:12px;">${t.valid}: ${escHtml(fmtDate(card.expiresAt, l))}</div>
    </td></tr>
  </table>`;
}

function footer(html: string): { footerExtraHtml: string } {
  return { footerExtraHtml: `<div style="font-family:${FONT_BODY};font-size:11.5px;color:${C.paperDim};margin-top:8px;line-height:1.5;">${html}</div>` };
}

// === Mail do obdarowanego ===

export function giftCardDeliveryEmail(card: GiftCardRow): { subject: string; html: string } {
  const l = lang(card.locale);
  const from = card.buyerName;
  const amount = money(card.amountCents);
  const tx = {
    pl: {
      subject: `${from} ma dla Ciebie prezent — karta KalkMate ${amount}`,
      pre: `Karta podarunkowa KalkMate o wartości ${amount} od ${from}.`,
      eyebrow: "Karta podarunkowa",
      title: `Cześć ${card.recipientName}, to prezent dla Ciebie!`,
      lead: `${from} podarowuje Ci kartę podarunkową KalkMate o wartości ${amount} — na polski kalkulator z AI, który pomaga w nauce do matury z matematyki, fizyki, chemii i biologii.`,
      how: [
        "Jak wykorzystać kartę:",
        "1. Wejdź na kalkmate.pl i kliknij „Zamów”.",
        "2. W formularzu zamówienia wpisz kod karty w polu kodu rabatowego.",
        `3. Kwota zamówienia zmniejszy się o wartość karty (do ${amount}).`,
      ],
      rules: "Karta jest jednorazowa i działa dla zamówień w złotówkach (dostawa w Polsce). Jeśli wartość karty przekracza cenę zamówienia, do zapłaty zostaje symboliczne 2 zł, a nadwyżka nie jest wypłacana. Karty nie można wymienić na gotówkę.",
      cta: "Wybierz KalkMate",
      foot: `Dostajesz tę wiadomość, bo ${from} kupił(a) dla Ciebie kartę podarunkową KalkMate i podał(a) ten adres. Nie zapisaliśmy Cię do żadnego newslettera.`,
    },
    en: {
      subject: `${from} has a gift for you — KalkMate gift card ${amount}`,
      pre: `A KalkMate gift card worth ${amount} from ${from}.`,
      eyebrow: "Gift card",
      title: `Hi ${card.recipientName}, this gift is for you!`,
      lead: `${from} is giving you a KalkMate gift card worth ${amount} — for the AI calculator that helps students prepare for exams in maths, physics, chemistry and biology.`,
      how: [
        "How to use it:",
        "1. Go to kalkmate.pl and click “Order”.",
        "2. Enter the card code in the discount code field of the order form.",
        `3. The order total is reduced by the card value (up to ${amount}).`,
      ],
      rules: "The card can be used once, for orders paid in PLN (delivery within Poland). If the card value exceeds the order price, a token 2 zł remains to be paid and the difference is not refunded. The card cannot be exchanged for cash.",
      cta: "Choose KalkMate",
      foot: `You are receiving this email because ${from} bought you a KalkMate gift card and entered this address. You have not been subscribed to any newsletter.`,
    },
    de: {
      subject: `${from} hat ein Geschenk für dich — KalkMate-Geschenkkarte ${amount}`,
      pre: `Eine KalkMate-Geschenkkarte im Wert von ${amount} von ${from}.`,
      eyebrow: "Geschenkkarte",
      title: `Hallo ${card.recipientName}, dieses Geschenk ist für dich!`,
      lead: `${from} schenkt dir eine KalkMate-Geschenkkarte im Wert von ${amount} — für den KI-Rechner, der beim Lernen für Prüfungen in Mathe, Physik, Chemie und Biologie hilft.`,
      how: [
        "So löst du die Karte ein:",
        "1. Öffne kalkmate.pl und klicke auf „Bestellen“.",
        "2. Gib den Code im Feld für den Rabattcode im Bestellformular ein.",
        `3. Der Bestellbetrag verringert sich um den Kartenwert (bis zu ${amount}).`,
      ],
      rules: "Die Karte ist einmalig einlösbar, für Bestellungen in PLN (Lieferung innerhalb Polens). Übersteigt der Kartenwert den Bestellpreis, bleiben symbolische 2 zł zu zahlen; der Restbetrag wird nicht ausgezahlt. Keine Barauszahlung.",
      cta: "KalkMate auswählen",
      foot: `Du erhältst diese E-Mail, weil ${from} dir eine KalkMate-Geschenkkarte gekauft und diese Adresse angegeben hat. Du wurdest für keinen Newsletter angemeldet.`,
    },
  }[l];
  const inner = `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escHtml(tx.pre)}</div>
    ${eyebrowBlock(escHtml(tx.eyebrow))}
    ${headline(escHtml(tx.title))}
    ${lead(escHtml(tx.lead))}
    ${dedicationBox(card.message, from, l)}
    ${cardBox(card, l)}
    ${para(tx.how.map(escHtml).join("<br>"))}
    ${ctaButton(escHtml(tx.cta), SHOP_URL)}
    <p style="margin:0;font-family:${FONT_BODY};font-size:12.5px;line-height:1.6;color:${C.paperDim};">${escHtml(tx.rules)}</p>`;
  return { subject: tx.subject, html: shell(inner, l, footer(escHtml(tx.foot))) };
}

// === Potwierdzenie dla kupujacego ===

export function giftCardConfirmationEmail(card: GiftCardRow, locale: string = "pl"): { subject: string; html: string } {
  const l = lang(locale);
  const amount = money(card.amountCents);
  const sendDate = fmtDate(sendDateOf(card), l);
  const tx = {
    pl: {
      subject: `Karta podarunkowa KalkMate ${amount} — opłacona`,
      eyebrow: "Potwierdzenie zakupu",
      title: "Dziękujemy! Karta podarunkowa jest opłacona.",
      lead: `Cześć ${card.buyerName}, ${card.recipientName} dostanie od nas maila z kartą ${sendDate} (rano). Poniżej kod karty — przyda się, gdyby mail nie dotarł albo gdybyś wolał(a) wręczyć go osobiście.`,
      rows: { amount: "Wartość", to: "Obdarowany", when: "Wysyłka", valid: "Ważna do", code: "Kod" },
      note: "Karta jest jednorazowa, działa dla zamówień w złotówkach (dostawa w Polsce). Jeśli coś się nie zgadza (np. literówka w adresie obdarowanego) — odpisz na tego maila.",
      foot: "Mail transakcyjny — potwierdzenie Twojego zakupu.",
    },
    en: {
      subject: `KalkMate gift card ${amount} — paid`,
      eyebrow: "Purchase confirmation",
      title: "Thank you! Your gift card is paid.",
      lead: `Hi ${card.buyerName}, ${card.recipientName} will receive the card from us by email on ${sendDate} (in the morning). The code is below — in case the email gets lost or you prefer to hand it over in person.`,
      rows: { amount: "Value", to: "Recipient", when: "Delivery", valid: "Valid until", code: "Code" },
      note: "The card can be used once, for orders paid in PLN (delivery within Poland). If something is wrong (e.g. a typo in the recipient's address) — just reply to this email.",
      foot: "Transactional email — confirmation of your purchase.",
    },
    de: {
      subject: `KalkMate-Geschenkkarte ${amount} — bezahlt`,
      eyebrow: "Kaufbestätigung",
      title: "Danke! Die Geschenkkarte ist bezahlt.",
      lead: `Hallo ${card.buyerName}, ${card.recipientName} erhält die Karte von uns per E-Mail am ${sendDate} (morgens). Unten steht der Code — falls die E-Mail verloren geht oder du ihn lieber persönlich überreichst.`,
      rows: { amount: "Wert", to: "Empfänger", when: "Versand", valid: "Gültig bis", code: "Code" },
      note: "Die Karte ist einmalig einlösbar, für Bestellungen in PLN (Lieferung innerhalb Polens). Stimmt etwas nicht (z. B. Tippfehler in der Adresse) — antworte einfach auf diese E-Mail.",
      foot: "Transaktions-E-Mail — Bestätigung deines Kaufs.",
    },
  }[l];
  const rows = [
    infoRow(tx.rows.amount, escHtml(amount)),
    infoRow(tx.rows.to, `${escHtml(card.recipientName)}<br><span style="color:${C.paperSub};font-size:12.5px;">${escHtml(card.recipientEmail)}</span>`),
    infoRow(tx.rows.when, escHtml(sendDate)),
    infoRow(tx.rows.valid, escHtml(fmtDate(card.expiresAt, l))),
    infoRow(tx.rows.code, `<span style="font-family:${FONT_MONO};font-weight:800;letter-spacing:0.08em;color:${C.signal};">${escHtml(card.code || "")}</span>`),
  ].join("");
  const inner = `${eyebrowBlock(escHtml(tx.eyebrow))}
    ${headline(escHtml(tx.title))}
    ${lead(escHtml(tx.lead))}
    ${dedicationBox(card.message, card.buyerName, l)}
    ${infoTable(rows)}
    ${para(escHtml(tx.note))}`;
  return { subject: tx.subject, html: shell(inner, l, footer(escHtml(tx.foot))) };
}

// === Wysylka ===

export async function sendGiftCardPurchaseConfirmation(card: GiftCardRow): Promise<FlowSendStatus> {
  if (!card.code) return "invalid";
  // Strona zakupu jest po polsku — kupujacy dostaje potwierdzenie po polsku.
  const m = giftCardConfirmationEmail(card, "pl");
  return sendFlowMail({
    flowId: GIFT_CARD_CONFIRMATION_FLOW, to: card.buyerEmail, refKey: card.id,
    subject: m.subject, html: m.html, locale: "pl",
  });
}

/** true = mail poszedl (albo juz wczesniej poszedl) — mozna oznaczyc sentAt. */
export async function deliverGiftCard(card: GiftCardRow): Promise<boolean> {
  if (!card.code || card.voidedAt) return false;
  const m = giftCardDeliveryEmail(card);
  const st = await sendFlowMail({
    flowId: GIFT_CARD_DELIVERY_FLOW, to: card.recipientEmail, refKey: card.id,
    subject: m.subject, html: m.html, locale: lang(card.locale),
  });
  if (st !== "sent" && st !== "duplicate") console.warn(`[gift-card-delivery] ${card.id}: ${st}`);
  return st === "sent" || st === "duplicate";
}

// === Rejestracja ===

function sampleCard(locale: string): GiftCardRow {
  const today = new Date().toISOString().slice(0, 10);
  const exp = new Date(Date.now() + 365 * 86400_000).toISOString().slice(0, 10);
  const l = lang(locale);
  return {
    id: "preview", code: "KARTA-7KQ2M-X9PHT", amountCents: 30000,
    buyerEmail: "ania@example.com", buyerName: l === "de" ? "Tante Anna" : l === "en" ? "Aunt Anna" : "Ciocia Ania",
    recipientEmail: "kuba@example.com", recipientName: l === "pl" ? "Kuba" : "Jakob",
    message: {
      pl: "Powodzenia na maturze! Niech ten kalkulator liczy za Ciebie, a Ty śpij spokojnie.\nŚciskam!",
      en: "Good luck with your exams! Let this calculator do the maths while you get some sleep.\nHugs!",
      de: "Viel Erfolg bei den Prüfungen! Lass den Rechner rechnen und schlaf ruhig.\nUmarmung!",
    }[l],
    sendAt: `${today}T08:00:00.000Z`, sentAt: null, paidAt: new Date().toISOString(), paymentRef: "preview",
    provider: "p24", locale: l, expiresAt: exp, voidedAt: null, createdAt: new Date().toISOString(),
  };
}

registerFlow({
  id: GIFT_CARD_DELIVERY_FLOW,
  name: "Karta podarunkowa — mail do obdarowanego",
  description: `Mail z kodem karty do obdarowanego w dniu wybranym przez kupującego (od ok. 9:00, cron co godzinę; gdy data = dziś — od razu po opłaceniu). WYŁĄCZENIE wstrzymuje doręczanie kupionych kart (${GIFT_PAGE_URL}).`,
  category: "transactional",
  defaultEnabled: true,
  run: async () => {
    let sent = 0;
    for (const card of await dueGiftCards()) {
      if (await deliverGiftCard(card)) {
        await markGiftCardSent(card.id);
        sent++;
      }
    }
    return sent;
  },
  preview: (locale) => giftCardDeliveryEmail(sampleCard(locale)),
});

registerFlow({
  id: GIFT_CARD_CONFIRMATION_FLOW,
  name: "Karta podarunkowa — potwierdzenie dla kupującego",
  description: "Po opłaceniu karty podarunkowej: kupujący dostaje kod, wartość, datę wysyłki do obdarowanego i datę ważności.",
  category: "transactional",
  defaultEnabled: true,
  preview: (locale) => giftCardConfirmationEmail(sampleCard(locale), locale),
});
