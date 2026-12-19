// Maile o płatnościach: przypomnienie o niedokończonej płatności (P24)
// i porzucona płatność Stripe (klienci zagraniczni).

import { C, FONT_BODY, body, ctaButton, escHtml, eyebrowBlock, headline, infoRow, infoTable, lead, shell, strongName } from "./layout";
import { type EmailLocale } from "./locale";

// ---------------------------------------------------------------------------
// Przypomnienie o niedokonczonej platnosci (P24, klienci z Polski)
// ---------------------------------------------------------------------------
export interface PaymentReminderData {
  customerName: string;
  orderNumber: string;
  amount: string;        // sformatowana kwota, np. "699 zł"
  pickupPoint?: string;  // paczkomat (PL)
  resumeUrl: string;
  cancelAfterDays: number;
  quantity?: number;     // ile sztuk (brak = 1)
}

export const PAYMENT_REMINDER_SUBJECT = (orderNumber: string) => `Dokończ płatność za zamówienie ${orderNumber} – KalkMate`;

export function paymentReminderEmail(d: PaymentReminderData): string {
  const first = escHtml((d.customerName || "").trim().split(/\s+/)[0] || "");
  const rows =
    infoRow("Zamówienie", escHtml(d.orderNumber)) +
    infoRow("Produkt", `KalkMate v3.0${Number.isInteger(d.quantity) && (d.quantity as number) > 1 ? ` &times;&nbsp;${d.quantity}` : ""}`) +
    infoRow("Do zapłaty", escHtml(d.amount)) +
    (d.pickupPoint ? infoRow("Paczkomat", escHtml(d.pickupPoint)) : "");
  const inner = `
    ${eyebrowBlock("Płatność niedokończona")}
    ${headline("Twój KalkMate czeka.", "czeka")}
    ${lead(`${first ? `Cześć <strong style="color:${C.paper};font-weight:700;">${first}</strong>! ` : ""}Zamówienie zostało złożone, ale płatność nie została dokończona — np. przerwana transakcja BLIK albo zamknięta strona banku. Zamówienie wciąż czeka, dane i personalizacja są zapisane.`)}
    ${infoTable(rows)}
    ${ctaButton("Dokończ płatność", escHtml(d.resumeUrl))}
    ${body(`Link otwiera płatność Przelewy24 (BLIK, przelew, karta) dla tego samego zamówienia — nie trzeba niczego wypełniać od nowa.`)}
    ${body(`Jeśli płatność jest już zrobiona, zignoruj tę wiadomość — potwierdzenie przyjdzie osobnym mailem. Jeśli rezygnujesz, nic nie musisz robić: nieopłacone zamówienie anulujemy automatycznie po ${d.cancelAfterDays} dniach. Problem z płatnością? Odpisz na tego maila.`)}
  `;
  return shell(inner, "en", { htmlLang: "pl", footerLabel: "Wiadomość automatyczna" });
}

// ---------------------------------------------------------------------------
// Porzucona platnosc Stripe (klienci zagraniczni) — lib/abandonedCheckouts.ts
// Jedno przypomnienie na adres, bez tresci marketingowych i bez rabatu
// (uzasadniony interes). Link wraca do sekcji #kup-teraz w jezyku klienta.
// ---------------------------------------------------------------------------
export interface AbandonedCheckoutData {
  customerName: string;   // imie z formularza (bierzemy pierwsze slowo)
  shopUrl: string;        // https://kalkmate.pl/<lang>?utm_...#kup-teraz
  unsubscribeUrl: string; // /api/abandoned/unsubscribe?...
}

export const ABANDONED_TX: Record<EmailLocale, {
  subject: string;
  eyebrow: string;
  headline: string;
  accent: string;
  hi: (name: string) => string; // name = gotowy HTML (strongName) albo ""
  lead: string;
  cta: string;
  help: string;
  once: string;
  optOut: string;
  unsub: string;
}> = {
  pl: {
    subject: "Twoje zamówienie KalkMate nie zostało dokończone",
    eyebrow: "Płatność niedokończona",
    headline: "Twoje zamówienie nie zostało dokończone.",
    accent: "nie zostało dokończone",
    hi: (n) => (n ? `Cześć ${n}!` : "Cześć!"),
    lead: "Zamówienie KalkMate zostało rozpoczęte, ale płatność nie została dokończona — nic nie zostało pobrane ani zamówione.",
    cta: "Wróć do zamówienia",
    help: "Jeśli coś poszło nie tak przy płatności albo masz pytania, odpisz na tego maila lub napisz na kontakt@kalkmate.pl — chętnie pomożemy.",
    once: "To jednorazowe przypomnienie. Jeśli zamówienie jest już opłacone albo nie chcesz go dokończyć, zignoruj tę wiadomość.",
    optOut: "Nie chcesz takich przypomnień?",
    unsub: "Wypisz się",
  },
  en: {
    subject: "Your KalkMate order wasn't completed",
    eyebrow: "Payment not completed",
    headline: "Your order wasn't completed.",
    accent: "wasn't completed",
    hi: (n) => (n ? `Hi ${n}!` : "Hi!"),
    lead: "You started a KalkMate order, but the payment wasn't completed — so nothing was charged and no order was placed.",
    cta: "Back to your order",
    help: "If something went wrong with the payment or you have any questions, just reply to this email or write to kontakt@kalkmate.pl — we're happy to help.",
    once: "This is a one-time reminder. If you've already paid or don't want to complete the order, simply ignore this message.",
    optOut: "Don’t want reminders like this?",
    unsub: "Unsubscribe",
  },
  de: {
    subject: "Deine KalkMate-Bestellung wurde nicht abgeschlossen",
    eyebrow: "Zahlung nicht abgeschlossen",
    headline: "Deine Bestellung wurde nicht abgeschlossen.",
    accent: "nicht abgeschlossen",
    hi: (n) => (n ? `Hallo ${n}!` : "Hallo!"),
    lead: "Du hast eine KalkMate-Bestellung begonnen, aber die Zahlung wurde nicht abgeschlossen — es wurde also nichts abgebucht und keine Bestellung aufgegeben.",
    cta: "Zurück zur Bestellung",
    help: "Wenn bei der Zahlung etwas schiefgelaufen ist oder du Fragen hast, antworte einfach auf diese E-Mail oder schreib an kontakt@kalkmate.pl — wir helfen gern.",
    once: "Dies ist eine einmalige Erinnerung. Wenn du bereits bezahlt hast oder die Bestellung nicht abschließen möchtest, ignoriere diese Nachricht einfach.",
    optOut: "Du möchtest solche Erinnerungen nicht?",
    unsub: "Abmelden",
  },
  cs: {
    subject: "Tvoje objednávka KalkMate nebyla dokončena",
    eyebrow: "Platba nedokončena",
    headline: "Tvoje objednávka nebyla dokončena.",
    accent: "nebyla dokončena",
    hi: (n) => (n ? `Ahoj ${n}!` : "Ahoj!"),
    lead: "Objednávka KalkMate byla zahájena, ale platba nebyla dokončena — nic nebylo strženo a objednávka nevznikla.",
    cta: "Zpět k objednávce",
    help: "Pokud se při platbě něco pokazilo nebo máš dotazy, odpověz na tento e-mail nebo napiš na kontakt@kalkmate.pl — rádi pomůžeme.",
    once: "Toto je jednorázová připomínka. Pokud už je zaplaceno nebo objednávku dokončit nechceš, tuto zprávu ignoruj.",
    optOut: "Nechceš takové připomínky?",
    unsub: "Odhlásit se",
  },
  sk: {
    subject: "Tvoja objednávka KalkMate nebola dokončená",
    eyebrow: "Platba nedokončená",
    headline: "Tvoja objednávka nebola dokončená.",
    accent: "nebola dokončená",
    hi: (n) => (n ? `Ahoj ${n}!` : "Ahoj!"),
    lead: "Objednávka KalkMate bola začatá, ale platba nebola dokončená — nič nebolo stiahnuté a objednávka nevznikla.",
    cta: "Späť k objednávke",
    help: "Ak sa pri platbe niečo pokazilo alebo máš otázky, odpovedz na tento e-mail alebo napíš na kontakt@kalkmate.pl — radi pomôžeme.",
    once: "Toto je jednorazová pripomienka. Ak už je zaplatené alebo objednávku dokončiť nechceš, túto správu ignoruj.",
    optOut: "Nechceš takéto pripomienky?",
    unsub: "Odhlásiť sa",
  },
  lt: {
    subject: "Tavo KalkMate užsakymas nebuvo užbaigtas",
    eyebrow: "Mokėjimas neužbaigtas",
    headline: "Tavo užsakymas nebuvo užbaigtas.",
    accent: "nebuvo užbaigtas",
    hi: (n) => (n ? `Labas, ${n}!` : "Labas!"),
    lead: "Pradėjai KalkMate užsakymą, bet mokėjimas nebuvo užbaigtas — nieko nenuskaičiuota ir užsakymas nepateiktas.",
    cta: "Grįžti prie užsakymo",
    help: "Jei mokant kas nors nepavyko arba turi klausimų, atsakyk į šį laišką arba rašyk kontakt@kalkmate.pl — mielai padėsime.",
    once: "Tai vienkartinis priminimas. Jei jau sumokėjai arba nenori užbaigti užsakymo, tiesiog ignoruok šį laišką.",
    optOut: "Nenori tokių priminimų?",
    unsub: "Atsisakyti",
  },
  be: {
    subject: "Тваё замова KalkMate не было завершана",
    eyebrow: "Аплата не завершана",
    headline: "Тваё замова не было завершана.",
    accent: "не было завершана",
    hi: (n) => (n ? `Прывітанне, ${n}!` : "Прывітанне!"),
    lead: "Замова KalkMate была распачата, але аплата не была завершана — нічога не спісана і замова не аформлена.",
    cta: "Вярнуцца да замовы",
    help: "Калі пры аплаце нешта пайшло не так ці ў цябе ёсць пытанні, адкажы на гэты ліст або напішы на kontakt@kalkmate.pl — з радасцю дапаможам.",
    once: "Гэта аднаразовае напамінанне. Калі ўжо аплачана або ты не хочаш завяршаць замову, проста праігнаруй гэты ліст.",
    optOut: "Не хочаш такіх напамінанняў?",
    unsub: "Адпісацца",
  },
  es: {
    subject: "Tu pedido de KalkMate no se completó",
    eyebrow: "Pago no completado",
    headline: "Tu pedido no se completó.",
    accent: "no se completó",
    hi: (n) => (n ? `¡Hola, ${n}!` : "¡Hola!"),
    lead: "Empezaste un pedido de KalkMate, pero el pago no se completó, así que no se ha cobrado nada ni se ha realizado ningún pedido.",
    cta: "Volver al pedido",
    help: "Si algo falló con el pago o tienes alguna pregunta, responde a este correo o escribe a kontakt@kalkmate.pl: te ayudaremos con gusto.",
    once: "Este es un recordatorio único. Si ya has pagado o no quieres completar el pedido, simplemente ignora este mensaje.",
    optOut: "¿No quieres recibir recordatorios como este?",
    unsub: "Darte de baja",
  },
  pt: {
    subject: "A tua encomenda KalkMate não foi concluída",
    eyebrow: "Pagamento não concluído",
    headline: "A tua encomenda não foi concluída.",
    accent: "não foi concluída",
    hi: (n) => (n ? `Olá ${n}!` : "Olá!"),
    lead: "Começaste uma encomenda KalkMate, mas o pagamento não foi concluído — por isso nada foi cobrado e nenhuma encomenda foi feita.",
    cta: "Voltar à encomenda",
    help: "Se algo correu mal com o pagamento ou tens dúvidas, responde a este e-mail ou escreve para kontakt@kalkmate.pl — teremos todo o gosto em ajudar.",
    once: "Este é um lembrete único. Se já pagaste ou não queres concluir a encomenda, ignora esta mensagem.",
    optOut: "Não queres receber lembretes como este?",
    unsub: "Cancelar subscrição",
  },
  fr: {
    subject: "Ta commande KalkMate n’a pas été finalisée",
    eyebrow: "Paiement non finalisé",
    headline: "Ta commande n’a pas été finalisée.",
    accent: "n’a pas été finalisée",
    hi: (n) => (n ? `Bonjour ${n} !` : "Bonjour !"),
    lead: "Tu as commencé une commande KalkMate, mais le paiement n’a pas été finalisé : rien n’a été débité et aucune commande n’a été passée.",
    cta: "Revenir à la commande",
    help: "Si quelque chose s’est mal passé lors du paiement ou si tu as des questions, réponds à cet e-mail ou écris à kontakt@kalkmate.pl — nous t’aiderons volontiers.",
    once: "Ceci est un rappel unique. Si tu as déjà payé ou si tu ne souhaites pas finaliser la commande, ignore simplement ce message.",
    optOut: "Tu ne veux pas recevoir ce genre de rappel ?",
    unsub: "Se désinscrire",
  },
  it: {
    subject: "Il tuo ordine KalkMate non è stato completato",
    eyebrow: "Pagamento non completato",
    headline: "Il tuo ordine non è stato completato.",
    accent: "non è stato completato",
    hi: (n) => (n ? `Ciao ${n}!` : "Ciao!"),
    lead: "Hai iniziato un ordine KalkMate, ma il pagamento non è stato completato: non è stato addebitato nulla e nessun ordine è stato effettuato.",
    cta: "Torna all’ordine",
    help: "Se qualcosa è andato storto con il pagamento o hai domande, rispondi a questa email o scrivi a kontakt@kalkmate.pl: saremo felici di aiutarti.",
    once: "Questo è un promemoria unico. Se hai già pagato o non vuoi completare l’ordine, ignora semplicemente questo messaggio.",
    optOut: "Non vuoi ricevere promemoria come questo?",
    unsub: "Annulla l’iscrizione",
  },
};

export function abandonedCheckoutSubject(locale: EmailLocale): string {
  return (ABANDONED_TX[locale] ?? ABANDONED_TX.en).subject;
}

export function abandonedCheckoutEmail(d: AbandonedCheckoutData, locale: EmailLocale = "en"): string {
  const tx = ABANDONED_TX[locale] ?? ABANDONED_TX.en;
  const first = (d.customerName || "").trim().split(/\s+/)[0] || "";
  const inner = `
    ${eyebrowBlock(tx.eyebrow)}
    ${headline(tx.headline, tx.accent)}
    ${lead(`${tx.hi(first ? strongName(first) : "")} ${tx.lead}`)}
    ${ctaButton(tx.cta, escHtml(d.shopUrl))}
    ${body(tx.help)}
    ${body(`<span style="color:${C.paperDim};">${tx.once}</span>`)}
  `;
  return shell(inner, ABANDONED_TX[locale] ? locale : "en", {
    footerExtraHtml: `
        <div style="font-family:${FONT_BODY};font-size:11.5px;color:${C.paperDim};margin-top:8px;line-height:1.5;">${tx.optOut}
          <a href="${escHtml(d.unsubscribeUrl)}" style="color:${C.paperSub};text-decoration:underline;">${tx.unsub}</a>
        </div>`,
  });
}
