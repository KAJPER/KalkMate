import { registerFlow, sendFlowMail, flowUrl } from "@/lib/mailing/core";
import { flowEmail } from "@/lib/email-templates/flows";
import type { EmailLocale } from "@/lib/email-templates/locale";
import { localeHome } from "@/lib/i18n";
import { PRODUCT_ID, PRODUCT_NAME } from "@/lib/content/shop";
import {
  STOCK_NOTIFY_PRODUCTS, markBackInStockNotified, pendingBackInStock, productStock, purgeBackInStock,
} from "@/lib/backInStock";

// ===========================================================================
// Flow "back-in-stock" — mail serwisowy "produkt jest znowu dostepny" do osob,
// ktore zapisaly sie formularzem "Powiadom mnie" (lib/backInStock.ts).
// Transakcyjny (prosba klienta o jedna informacje) — BEZ rabatow i presji.
// refKey = id zapisu, wiec ten sam zapis nie dostanie maila dwa razy.
// Wyzwalacze: hook w endpointach stanu magazynu (0 -> >0) + run co godzine.
// ===========================================================================

export const BACK_IN_STOCK_FLOW = "back-in-stock";
/** Ile maili na jeden przebieg (FIFO — kto pierwszy sie zapisal, pierwszy dostaje). */
export const BACK_IN_STOCK_BATCH = 100;

interface Copy {
  subject: (product: string) => string;
  preheader: string;
  eyebrow: string;
  title: (product: string) => string;
  body: (product: string) => string;
  cta: string;
  footer: string;
}

const COPY: Partial<Record<EmailLocale, Copy>> & { en: Copy } = {
  pl: {
    subject: (p) => `${p} jest znowu dostępny`,
    preheader: "Prosiłeś o informację, gdy produkt wróci — właśnie wrócił.",
    eyebrow: "Powiadomienie o dostępności",
    title: (p) => `${p} jest znowu dostępny`,
    body: (p) =>
      `Zapisałeś się na powiadomienie o dostępności **${p}**. Produkt jest znowu w sprzedaży i można go zamówić na stronie.\n\n` +
      "To jedyny mail, który wyślemy w tej sprawie — Twój adres usunęliśmy z listy powiadomień.",
    cta: "Zobacz produkt",
    footer: "Dostajesz tę wiadomość, bo poprosiłeś o powiadomienie o dostępności na kalkmate.pl.",
  },
  en: {
    subject: (p) => `${p} is available again`,
    preheader: "You asked us to let you know when it's back — it is.",
    eyebrow: "Availability notice",
    title: (p) => `${p} is available again`,
    body: (p) =>
      `You signed up to be notified when **${p}** is back in stock. It's available again and can be ordered on our website.\n\n` +
      "This is the only email we'll send about it — your address has been removed from the notification list.",
    cta: "View product",
    footer: "You're receiving this because you asked for an availability notice on kalkmate.pl.",
  },
  de: {
    subject: (p) => `${p} ist wieder verfügbar`,
    preheader: "Sie wollten benachrichtigt werden, sobald er wieder da ist — jetzt ist es so weit.",
    eyebrow: "Verfügbarkeitshinweis",
    title: (p) => `${p} ist wieder verfügbar`,
    body: (p) =>
      `Sie haben sich für eine Benachrichtigung zur Verfügbarkeit von **${p}** eingetragen. Das Produkt ist wieder erhältlich und kann auf unserer Website bestellt werden.\n\n` +
      "Dies ist die einzige E-Mail, die wir dazu senden — Ihre Adresse wurde aus der Benachrichtigungsliste gelöscht.",
    cta: "Zum Produkt",
    footer: "Sie erhalten diese Nachricht, weil Sie auf kalkmate.pl eine Verfügbarkeitsbenachrichtigung angefordert haben.",
  },
};

const PRODUCT_NAMES: Record<string, string> = { [PRODUCT_ID]: PRODUCT_NAME };

export function backInStockMail(locale: EmailLocale, productKey: string): { subject: string; html: string } {
  const c = COPY[locale] ?? COPY.en;
  const product = PRODUCT_NAMES[productKey] ?? PRODUCT_NAME;
  const html = flowEmail({
    locale,
    preheader: c.preheader,
    eyebrow: c.eyebrow,
    title: c.title(product),
    body: c.body(product),
    ctaText: c.cta,
    ctaUrl: flowUrl(`${localeHome(locale)}#kup-teraz`, BACK_IN_STOCK_FLOW),
    footerNote: c.footer,
  });
  return { subject: c.subject(product), html };
}

// Jeden przebieg naraz w procesie (hook + cron moga sie zbiec; i tak chroni refKey).
const g = globalThis as unknown as { __kmBackInStockRun?: Promise<number> | null };

/**
 * Wysyla powiadomienia do oczekujacych dla produktow, ktore SA dostepne
 * (stan > 0). Max `limit` maili na przebieg, FIFO. Potem czysci adresy
 * po wysylce i starsze niz 180 dni. Zwraca liczbe wyslanych.
 */
export async function sendBackInStock(opts: { productKey?: string; limit?: number } = {}): Promise<number> {
  if (g.__kmBackInStockRun) return 0;
  const p = (async () => {
    let budget = Math.max(1, opts.limit ?? BACK_IN_STOCK_BATCH);
    let sent = 0;
    const keys = opts.productKey ? [opts.productKey] : Object.keys(STOCK_NOTIFY_PRODUCTS);
    try {
      outer: for (const key of keys) {
        if (budget <= 0) break;
        const stock = await productStock(key);
        if (stock === null || stock <= 0) continue;
        const rows = await pendingBackInStock(key, budget);
        for (const r of rows) {
          const { subject, html } = backInStockMail(r.locale, key);
          const status = await sendFlowMail({
            flowId: BACK_IN_STOCK_FLOW,
            to: r.email,
            refKey: r.id,
            subject,
            html,
            locale: r.locale,
            category: "transactional",
          });
          budget--;
          if (status === "disabled") break outer; // flow wylaczony w panelu — nic nie ruszamy
          if (status === "sent") sent++;
          // "failed" zostaje w kolejce (ponowna proba w nastepnym przebiegu).
          if (status === "sent" || status === "duplicate" || status === "invalid") {
            await markBackInStockNotified(r.id);
          }
        }
      }
    } finally {
      await purgeBackInStock().catch((e) => console.error("[back-in-stock purge]", e));
    }
    return sent;
  })();
  g.__kmBackInStockRun = p;
  try {
    return await p;
  } finally {
    g.__kmBackInStockRun = null;
  }
}

/**
 * Hook dla endpointow zmiany stanu magazynu: odpala wysylke w tle (nie blokuje
 * odpowiedzi, bledy tylko w logu). Wolaj gdy stan przeszedl z 0 na > 0.
 */
export function triggerBackInStock(productKey: string = PRODUCT_ID): void {
  void sendBackInStock({ productKey }).catch((e) => console.error("[back-in-stock trigger]", e));
}

/** Pomocnik dla hookow: czy zmiana stanu to powrot z 0 na > 0. */
export function backInStockTransition(before: number, after: number): boolean {
  return before <= 0 && after > 0;
}

registerFlow({
  id: BACK_IN_STOCK_FLOW,
  name: "Powiadomienie o dostępności",
  description:
    "Jeden mail „produkt jest znowu dostępny” do osób zapisanych formularzem „Powiadom mnie” — gdy stan magazynu wzrośnie z 0 (od razu) i co godzinę zapasowo, max 100 na przebieg, FIFO. Adresy usuwane po wysyłce lub po 180 dniach.",
  category: "transactional",
  defaultEnabled: true,
  run: () => sendBackInStock(),
  preview: (locale) => backInStockMail(locale, PRODUCT_ID),
});
