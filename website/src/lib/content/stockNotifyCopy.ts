import type { Locale } from "@/lib/i18n";

// Teksty formularza "Powiadom mnie, gdy bedzie dostepny" (buynow/StockNotifyForm).
// PL / EN / DE — pozostale jezyki: fallback EN.

export interface StockNotifyCopy {
  title: string;
  lead: string;
  emailPlaceholder: string;
  submit: string;
  sending: string;
  done: string;
  info: string;
  errEmail: string;
  errRate: string;
  errAvailable: string;
  errGeneric: string;
}

const COPY: Partial<Record<Locale, StockNotifyCopy>> & { en: StockNotifyCopy } = {
  pl: {
    title: "Powiadom mnie, gdy będzie dostępny",
    lead: "Gotowe egzemplarze chwilowo się skończyły.",
    emailPlaceholder: "twój@email.pl",
    submit: "Powiadom mnie",
    sending: "Zapisuję…",
    done: "Gotowe — damy znać mailem, gdy produkt wróci.",
    info: "Wyślemy jeden e-mail, gdy produkt wróci. Adres usuniemy po wysyłce lub po 180 dniach.",
    errEmail: "Podaj poprawny adres e-mail.",
    errRate: "Za dużo prób — spróbuj za kilka minut.",
    errAvailable: "Produkt jest już dostępny — odśwież stronę.",
    errGeneric: "Nie udało się zapisać. Spróbuj ponownie.",
  },
  en: {
    title: "Notify me when it's available",
    lead: "Ready-made units are temporarily out of stock.",
    emailPlaceholder: "you@email.com",
    submit: "Notify me",
    sending: "Saving…",
    done: "Done — we'll email you when it's back.",
    info: "We'll send one email when the product is back. We'll delete your address after sending or after 180 days.",
    errEmail: "Please enter a valid email address.",
    errRate: "Too many attempts — try again in a few minutes.",
    errAvailable: "The product is already available — refresh the page.",
    errGeneric: "Couldn't save. Please try again.",
  },
  de: {
    title: "Benachrichtigen, wenn verfügbar",
    lead: "Fertige Geräte sind vorübergehend ausverkauft.",
    emailPlaceholder: "ihre@email.de",
    submit: "Benachrichtigen",
    sending: "Wird gespeichert…",
    done: "Erledigt — wir melden uns per E-Mail, sobald das Produkt wieder da ist.",
    info: "Wir senden eine E-Mail, sobald das Produkt wieder verfügbar ist. Ihre Adresse löschen wir nach dem Versand oder nach 180 Tagen.",
    errEmail: "Bitte geben Sie eine gültige E-Mail-Adresse ein.",
    errRate: "Zu viele Versuche — bitte in ein paar Minuten erneut versuchen.",
    errAvailable: "Das Produkt ist bereits verfügbar — bitte Seite neu laden.",
    errGeneric: "Speichern fehlgeschlagen. Bitte erneut versuchen.",
  },
};

export function stockNotifyCopy(lang: Locale): StockNotifyCopy {
  return COPY[lang] ?? COPY.en;
}
