// Maile o płatnościach: przypomnienie o niedokończonej płatności (P24)
// i porzucona płatność Stripe (klienci zagraniczni).

import { C, FONT_BODY, FONT_MONO, body, ctaButton, escHtml, eyebrowBlock, headline, infoRow, infoTable, lead, shell, strongName } from "./layout";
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

// ---------------------------------------------------------------------------
// Porzucona platnosc + osobisty kod −5% (flow "abandoned-checkout-coupon",
// lib/mailing/flows/abandoned.ts). TYLKO dla osob z aktywna zgoda
// marketingowa — to mail marketingowy (link wypisu z wiadomosci
// marketingowych w stopce). Kod: jednorazowy, wazny max 4 dni, tylko dla
// adresu odbiorcy. lastCall = drugie (ostatnie) przypomnienie przed wygasnieciem.
// ---------------------------------------------------------------------------
export interface AbandonedCouponData {
  customerName: string;
  shopUrl: string;
  email: string;            // adres, do ktorego przypiety jest kod
  code: string;
  pct: number;
  expiresAt: string;        // ISO
  unsubscribeUrl: string;   // wypis z wiadomosci marketingowych (lib/newsletter)
  lastCall?: boolean;
}

interface AbandonedCouponTx {
  subject: (pct: number) => string;
  lastSubject: (pct: number, until: string) => string;
  lastEyebrow: string;
  lastHeadline: string;
  lastAccent: string;
  lastLead: (pct: number, until: string) => string;
  intro: (pct: number) => string;
  label: (pct: number) => string;
  note: (until: string, email: string) => string;
  how: string;
  why: string;
  unsub: string;
}

export const ABANDONED_COUPON_TX: Record<EmailLocale, AbandonedCouponTx> = {
  pl: {
    subject: (p) => `Twoje zamówienie czeka — kod −${p}% tylko dla Ciebie`,
    lastSubject: (p, u) => `Twój kod −${p}% na KalkMate wygasa ${u}`,
    lastEyebrow: "Kod wkrótce wygaśnie",
    lastHeadline: "Twój kod wkrótce wygaśnie.",
    lastAccent: "wkrótce wygaśnie",
    lastLead: (p, u) => `Przypominamy tylko raz: Twój osobisty kod −${p}% jest ważny do ${u}. Potem po prostu przestanie działać.`,
    intro: (p) => `Jeśli to ułatwi decyzję — mamy dla Ciebie osobisty kod rabatowy −${p}% na to zamówienie.`,
    label: (p) => `Twój kod −${p}%`,
    note: (u, e) => `Ważny do ${u}, jednorazowy, tylko dla adresu ${e}.`,
    how: "Wpisz kod w polu „Masz kod rabatowy?” w formularzu zamówienia, podając ten sam adres e-mail — dla innego adresu kod nie zadziała.",
    why: "Dostajesz tę wiadomość, bo wyraziłeś(-aś) zgodę na otrzymywanie informacji handlowych od KalkMate. Zgodę możesz wycofać w każdej chwili.",
    unsub: "Wypisz się z wiadomości marketingowych",
  },
  en: {
    subject: (p) => `Your order is waiting — a ${p}% code just for you`,
    lastSubject: (p, u) => `Your ${p}% KalkMate code expires ${u}`,
    lastEyebrow: "Code expiring soon",
    lastHeadline: "Your code expires soon.",
    lastAccent: "expires soon",
    lastLead: (p, u) => `Just one reminder: your personal ${p}% code is valid until ${u}. After that it simply stops working.`,
    intro: (p) => `If it helps you decide — here is a personal ${p}% discount code for this order.`,
    label: (p) => `Your ${p}% code`,
    note: (u, e) => `Valid until ${u}, single use, only for ${e}.`,
    how: "Enter the code in the “Have a discount code?” field of the order form using this same email address — it won't work with any other address.",
    why: "You're receiving this because you agreed to receive marketing messages from KalkMate. You can withdraw your consent at any time.",
    unsub: "Unsubscribe from marketing emails",
  },
  de: {
    subject: (p) => `Deine Bestellung wartet — ${p} % Code nur für dich`,
    lastSubject: (p, u) => `Dein ${p} % KalkMate-Code läuft ${u} ab`,
    lastEyebrow: "Code läuft bald ab",
    lastHeadline: "Dein Code läuft bald ab.",
    lastAccent: "läuft bald ab",
    lastLead: (p, u) => `Nur eine Erinnerung: Dein persönlicher ${p} % Code gilt bis ${u}. Danach funktioniert er einfach nicht mehr.`,
    intro: (p) => `Falls es dir die Entscheidung erleichtert — hier ist ein persönlicher Rabattcode über ${p} % für diese Bestellung.`,
    label: (p) => `Dein ${p} % Code`,
    note: (u, e) => `Gültig bis ${u}, einmalig, nur für ${e}.`,
    how: "Gib den Code im Feld „Hast du einen Gutscheincode?“ des Bestellformulars mit genau dieser E-Mail-Adresse ein — mit einer anderen Adresse funktioniert er nicht.",
    why: "Du erhältst diese Nachricht, weil du dem Empfang von Werbe-E-Mails von KalkMate zugestimmt hast. Du kannst die Einwilligung jederzeit widerrufen.",
    unsub: "Von Marketing-E-Mails abmelden",
  },
  cs: {
    subject: (p) => `Tvoje objednávka čeká — kód −${p} % jen pro tebe`,
    lastSubject: (p, u) => `Tvůj kód −${p} % na KalkMate vyprší ${u}`,
    lastEyebrow: "Kód brzy vyprší",
    lastHeadline: "Tvůj kód brzy vyprší.",
    lastAccent: "brzy vyprší",
    lastLead: (p, u) => `Připomínáme jen jednou: tvůj osobní kód −${p} % platí do ${u}. Pak přestane fungovat.`,
    intro: (p) => `Pokud ti to usnadní rozhodnutí — máme pro tebe osobní slevový kód −${p} % na tuto objednávku.`,
    label: (p) => `Tvůj kód −${p} %`,
    note: (u, e) => `Platí do ${u}, jednorázový, jen pro adresu ${e}.`,
    how: "Zadej kód v objednávkovém formuláři se stejnou e-mailovou adresou — s jinou adresou nebude fungovat.",
    why: "Tuto zprávu dostáváš, protože jsi souhlasil(a) se zasíláním obchodních sdělení od KalkMate. Souhlas můžeš kdykoli odvolat.",
    unsub: "Odhlásit se z marketingových e-mailů",
  },
  sk: {
    subject: (p) => `Tvoja objednávka čaká — kód −${p} % len pre teba`,
    lastSubject: (p, u) => `Tvoj kód −${p} % na KalkMate vyprší ${u}`,
    lastEyebrow: "Kód čoskoro vyprší",
    lastHeadline: "Tvoj kód čoskoro vyprší.",
    lastAccent: "čoskoro vyprší",
    lastLead: (p, u) => `Pripomíname len raz: tvoj osobný kód −${p} % platí do ${u}. Potom prestane fungovať.`,
    intro: (p) => `Ak ti to uľahčí rozhodnutie — máme pre teba osobný zľavový kód −${p} % na túto objednávku.`,
    label: (p) => `Tvoj kód −${p} %`,
    note: (u, e) => `Platí do ${u}, jednorazový, len pre adresu ${e}.`,
    how: "Zadaj kód v objednávkovom formulári s rovnakou e-mailovou adresou — s inou adresou nebude fungovať.",
    why: "Túto správu dostávaš, pretože si súhlasil(a) so zasielaním obchodných oznámení od KalkMate. Súhlas môžeš kedykoľvek odvolať.",
    unsub: "Odhlásiť sa z marketingových e-mailov",
  },
  lt: {
    subject: (p) => `Tavo užsakymas laukia — −${p} % kodas tik tau`,
    lastSubject: (p, u) => `Tavo −${p} % KalkMate kodas baigia galioti ${u}`,
    lastEyebrow: "Kodas netrukus nebegalios",
    lastHeadline: "Tavo kodas netrukus nebegalios.",
    lastAccent: "netrukus nebegalios",
    lastLead: (p, u) => `Primename tik kartą: tavo asmeninis −${p} % kodas galioja iki ${u}. Po to jis nebeveiks.`,
    intro: (p) => `Jei tai padės apsispręsti — turime tau asmeninį −${p} % nuolaidos kodą šiam užsakymui.`,
    label: (p) => `Tavo −${p} % kodas`,
    note: (u, e) => `Galioja iki ${u}, vienkartinis, tik adresui ${e}.`,
    how: "Įvesk kodą užsakymo formoje naudodamas(-a) tą patį el. pašto adresą — su kitu adresu jis neveiks.",
    why: "Gauni šį laišką, nes sutikai gauti KalkMate rinkodaros pranešimus. Sutikimą gali bet kada atšaukti.",
    unsub: "Atsisakyti rinkodaros laiškų",
  },
  be: {
    subject: (p) => `Тваё замова чакае — код −${p}% толькі для цябе`,
    lastSubject: (p, u) => `Твой код −${p}% на KalkMate сканчаецца ${u}`,
    lastEyebrow: "Код хутка скончыцца",
    lastHeadline: "Твой код хутка скончыцца.",
    lastAccent: "хутка скончыцца",
    lastLead: (p, u) => `Нагадваем толькі адзін раз: твой асабісты код −${p}% дзейнічае да ${u}. Потым ён перастане працаваць.`,
    intro: (p) => `Калі гэта дапаможа вырашыць — у нас ёсць для цябе асабісты код зніжкі −${p}% на гэтую замову.`,
    label: (p) => `Твой код −${p}%`,
    note: (u, e) => `Дзейнічае да ${u}, аднаразовы, толькі для адраса ${e}.`,
    how: "Увядзі код у форме замовы з тым жа адрасам электроннай пошты — з іншым адрасам ён не спрацуе.",
    why: "Ты атрымліваеш гэты ліст, бо даў(-ла) згоду на рэкламныя паведамленні ад KalkMate. Згоду можна адклікаць у любы момант.",
    unsub: "Адпісацца ад рэкламных лістоў",
  },
  es: {
    subject: (p) => `Tu pedido te espera: un código del ${p}% solo para ti`,
    lastSubject: (p, u) => `Tu código del ${p}% de KalkMate caduca el ${u}`,
    lastEyebrow: "El código caduca pronto",
    lastHeadline: "Tu código caduca pronto.",
    lastAccent: "caduca pronto",
    lastLead: (p, u) => `Solo te lo recordamos una vez: tu código personal del ${p}% es válido hasta el ${u}. Después dejará de funcionar.`,
    intro: (p) => `Por si te ayuda a decidir: aquí tienes un código de descuento personal del ${p}% para este pedido.`,
    label: (p) => `Tu código del ${p}%`,
    note: (u, e) => `Válido hasta el ${u}, de un solo uso, solo para ${e}.`,
    how: "Introduce el código en el formulario de pedido con esta misma dirección de correo; con otra dirección no funcionará.",
    why: "Recibes este mensaje porque aceptaste recibir comunicaciones comerciales de KalkMate. Puedes retirar tu consentimiento en cualquier momento.",
    unsub: "Darte de baja de los correos de marketing",
  },
  pt: {
    subject: (p) => `A tua encomenda está à espera — código de ${p}% só para ti`,
    lastSubject: (p, u) => `O teu código de ${p}% KalkMate expira a ${u}`,
    lastEyebrow: "O código expira em breve",
    lastHeadline: "O teu código expira em breve.",
    lastAccent: "expira em breve",
    lastLead: (p, u) => `Lembramos só uma vez: o teu código pessoal de ${p}% é válido até ${u}. Depois disso deixa de funcionar.`,
    intro: (p) => `Se ajudar a decidir — temos um código de desconto pessoal de ${p}% para esta encomenda.`,
    label: (p) => `O teu código de ${p}%`,
    note: (u, e) => `Válido até ${u}, de utilização única, apenas para ${e}.`,
    how: "Introduz o código no formulário de encomenda com este mesmo endereço de e-mail — com outro endereço não funciona.",
    why: "Recebes esta mensagem porque aceitaste receber comunicações de marketing da KalkMate. Podes retirar o consentimento a qualquer momento.",
    unsub: "Cancelar subscrição de e-mails de marketing",
  },
  fr: {
    subject: (p) => `Ta commande t’attend — un code de ${p} % rien que pour toi`,
    lastSubject: (p, u) => `Ton code KalkMate de ${p} % expire le ${u}`,
    lastEyebrow: "Le code expire bientôt",
    lastHeadline: "Ton code expire bientôt.",
    lastAccent: "expire bientôt",
    lastLead: (p, u) => `Un seul rappel : ton code personnel de ${p} % est valable jusqu’au ${u}. Ensuite, il ne fonctionnera plus.`,
    intro: (p) => `Si cela peut t’aider à te décider, voici un code de réduction personnel de ${p} % pour cette commande.`,
    label: (p) => `Ton code de ${p} %`,
    note: (u, e) => `Valable jusqu’au ${u}, à usage unique, uniquement pour ${e}.`,
    how: "Saisis le code dans le formulaire de commande avec cette même adresse e-mail — il ne fonctionnera pas avec une autre adresse.",
    why: "Tu reçois ce message parce que tu as accepté de recevoir des communications commerciales de KalkMate. Tu peux retirer ton consentement à tout moment.",
    unsub: "Se désinscrire des e-mails marketing",
  },
  it: {
    subject: (p) => `Il tuo ordine ti aspetta — un codice del ${p}% solo per te`,
    lastSubject: (p, u) => `Il tuo codice KalkMate del ${p}% scade il ${u}`,
    lastEyebrow: "Il codice scade presto",
    lastHeadline: "Il tuo codice scade presto.",
    lastAccent: "scade presto",
    lastLead: (p, u) => `Te lo ricordiamo una sola volta: il tuo codice personale del ${p}% è valido fino al ${u}. Dopo smetterà di funzionare.`,
    intro: (p) => `Se ti aiuta a decidere, ecco un codice sconto personale del ${p}% per questo ordine.`,
    label: (p) => `Il tuo codice del ${p}%`,
    note: (u, e) => `Valido fino al ${u}, monouso, solo per ${e}.`,
    how: "Inserisci il codice nel modulo d’ordine con questo stesso indirizzo email: con un altro indirizzo non funziona.",
    why: "Ricevi questo messaggio perché hai acconsentito a ricevere comunicazioni commerciali da KalkMate. Puoi revocare il consenso in qualsiasi momento.",
    unsub: "Annulla l’iscrizione alle email di marketing",
  },
};

const DATE_LOCALE: Record<EmailLocale, string> = {
  pl: "pl-PL", en: "en-GB", de: "de-DE", cs: "cs-CZ", sk: "sk-SK", lt: "lt-LT",
  be: "be-BY", es: "es-ES", pt: "pt-PT", fr: "fr-FR", it: "it-IT",
};

/** Data waznosci kodu (czas warszawski, z dopiskiem strefy), np. "23.12.2026, 14:05 CET". */
export function couponValidUntil(expiresAt: string, locale: EmailLocale): string {
  const d = new Date(expiresAt);
  if (isNaN(d.getTime())) return expiresAt;
  try {
    return new Intl.DateTimeFormat(DATE_LOCALE[locale] ?? "en-GB", {
      timeZone: "Europe/Warsaw", day: "numeric", month: "long", year: "numeric",
      hour: "2-digit", minute: "2-digit", timeZoneName: "short",
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 16).replace("T", " ") + " UTC";
  }
}

export function abandonedCouponSubject(locale: EmailLocale, pct: number, expiresAt: string, lastCall = false): string {
  const tx = ABANDONED_COUPON_TX[locale] ?? ABANDONED_COUPON_TX.en;
  return lastCall ? tx.lastSubject(pct, couponValidUntil(expiresAt, locale)) : tx.subject(pct);
}

function abandonedCodeBox(label: string, code: string, note: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0;">
    <tr><td align="center" style="border:1px dashed ${C.signal};padding:18px 12px;border-radius:4px;">
      <div style="font-family:${FONT_MONO};font-size:10px;letter-spacing:0.2em;text-transform:uppercase;color:${C.paperDim};margin-bottom:8px;">${escHtml(label)}</div>
      <div style="font-family:${FONT_MONO};font-size:26px;font-weight:800;letter-spacing:0.12em;color:${C.signal};">${escHtml(code)}</div>
      <div style="font-family:${FONT_BODY};font-size:12.5px;color:${C.paperSub};margin-top:8px;">${escHtml(note)}</div>
    </td></tr>
  </table>`;
}

export function abandonedCouponEmail(d: AbandonedCouponData, locale: EmailLocale = "en"): string {
  const loc: EmailLocale = ABANDONED_COUPON_TX[locale] ? locale : "en";
  const base = ABANDONED_TX[loc] ?? ABANDONED_TX.en;
  const tx = ABANDONED_COUPON_TX[loc];
  const until = couponValidUntil(d.expiresAt, loc);
  const first = (d.customerName || "").trim().split(/\s+/)[0] || "";
  const hi = base.hi(first ? strongName(first) : "");
  const top = d.lastCall
    ? `${eyebrowBlock(tx.lastEyebrow)}
    ${headline(tx.lastHeadline, tx.lastAccent)}
    ${lead(`${hi} ${escHtml(tx.lastLead(d.pct, until))}`)}`
    : `${eyebrowBlock(base.eyebrow)}
    ${headline(base.headline, base.accent)}
    ${lead(`${hi} ${base.lead}`)}
    ${body(escHtml(tx.intro(d.pct)))}`;
  const inner = `
    ${top}
    ${abandonedCodeBox(tx.label(d.pct), d.code, tx.note(until, d.email))}
    ${ctaButton(base.cta, escHtml(d.shopUrl))}
    ${body(escHtml(tx.how))}
    ${body(base.help)}
  `;
  return shell(inner, loc, {
    footerExtraHtml: `
        <div style="font-family:${FONT_BODY};font-size:11.5px;color:${C.paperDim};margin-top:8px;line-height:1.5;">${escHtml(tx.why)}<br>
          <a href="${escHtml(d.unsubscribeUrl)}" style="color:${C.paperSub};text-decoration:underline;">${escHtml(tx.unsub)}</a>
        </div>`,
  });
}

// ---------------------------------------------------------------------------
// Przypomnienie o niedokonczonej platnosci P24 — wersja z kodem −5%
// (flow abandoned-checkout-coupon, tylko z aktywna zgoda marketingowa).
// Bez zgody idzie paymentReminderEmail (wyzej) bez zmian. Link w przycisku
// (/api/p24/resume z podpisanym &c=KOD) nalicza rabat automatycznie.
// ---------------------------------------------------------------------------
export interface PaymentReminderCouponData extends PaymentReminderData {
  amountAfter: string;    // kwota po rabacie (sformatowana)
  email: string;          // adres, do ktorego przypiety jest kod
  code: string;
  pct: number;
  expiresAt: string;      // ISO
  unsubscribeUrl: string; // wypis z marketingu (lib/newsletter)
}

interface PaymentCouponTx {
  subject: (order: string, pct: number) => string;
  eyebrow: string;
  headline: string;
  accent: string;
  hi: (name: string) => string;
  lead: string;
  intro: (pct: number) => string;
  rowOrder: string;
  rowProduct: string;
  rowAmount: string;
  rowAfter: (pct: number) => string;
  rowLocker: string;
  label: (pct: number) => string;
  note: (until: string, email: string) => string;
  cta: (pct: number) => string;
  how: string;
  help: (days: number) => string;
  why: string;
  unsub: string;
}

const PAYMENT_COUPON_TX: Partial<Record<EmailLocale, PaymentCouponTx>> & { en: PaymentCouponTx } = {
  pl: {
    subject: (n, p) => `Dokończ płatność za zamówienie ${n} — kod −${p}% dla Ciebie`,
    eyebrow: "Płatność niedokończona",
    headline: "Twój KalkMate czeka.",
    accent: "czeka",
    hi: (n) => (n ? `Cześć ${n}!` : "Cześć!"),
    lead: "Zamówienie zostało złożone, ale płatność nie została dokończona — np. przerwana transakcja BLIK albo zamknięta strona banku. Dane i personalizacja są zapisane.",
    intro: (p) => `Jeśli to ułatwi decyzję — mamy dla Ciebie osobisty kod −${p}% na to zamówienie.`,
    rowOrder: "Zamówienie",
    rowProduct: "Produkt",
    rowAmount: "Kwota zamówienia",
    rowAfter: (p) => `Po rabacie −${p}%`,
    rowLocker: "Paczkomat",
    label: (p) => `Twój kod −${p}%`,
    note: (u, e) => `Ważny do ${u}, jednorazowy, tylko dla adresu ${e}.`,
    cta: (p) => `Dokończ płatność z rabatem −${p}%`,
    how: "Przycisk otwiera płatność Przelewy24 dla tego samego zamówienia i nalicza kod automatycznie — nie trzeba niczego wpisywać. Rabat liczymy od ceny produktu (bez wysyłki). Po wygaśnięciu kodu link nadal działa, tylko bez rabatu.",
    help: (d) => `Jeśli płatność jest już zrobiona, zignoruj tę wiadomość. Jeśli rezygnujesz, nic nie musisz robić: nieopłacone zamówienie anulujemy automatycznie po ${d} dniach. Problem z płatnością? Odpisz na tego maila.`,
    why: "Dostajesz kod, bo wyraziłeś(-aś) zgodę na otrzymywanie informacji handlowych od KalkMate. Zgodę możesz wycofać w każdej chwili.",
    unsub: "Wypisz się z wiadomości marketingowych",
  },
  en: {
    subject: (n, p) => `Complete the payment for order ${n} — a ${p}% code for you`,
    eyebrow: "Payment not completed",
    headline: "Your KalkMate is waiting.",
    accent: "waiting",
    hi: (n) => (n ? `Hi ${n}!` : "Hi!"),
    lead: "Your order was placed, but the payment wasn't completed — e.g. an interrupted BLIK payment or a closed bank page. Your details and personalisation are saved.",
    intro: (p) => `If it helps you decide — here is a personal ${p}% discount code for this order.`,
    rowOrder: "Order",
    rowProduct: "Product",
    rowAmount: "Order total",
    rowAfter: (p) => `After ${p}% off`,
    rowLocker: "Parcel locker",
    label: (p) => `Your ${p}% code`,
    note: (u, e) => `Valid until ${u}, single use, only for ${e}.`,
    cta: (p) => `Complete payment with ${p}% off`,
    how: "The button opens a Przelewy24 payment for the same order and applies the code automatically — nothing to type. The discount applies to the product price (not shipping). After the code expires the link still works, just without the discount.",
    help: (d) => `If you've already paid, please ignore this message. If you've changed your mind, there's nothing to do: unpaid orders are cancelled automatically after ${d} days. Payment trouble? Just reply to this email.`,
    why: "You're receiving this code because you agreed to receive marketing messages from KalkMate. You can withdraw your consent at any time.",
    unsub: "Unsubscribe from marketing emails",
  },
  de: {
    subject: (n, p) => `Schließe die Zahlung für Bestellung ${n} ab — ${p} % Code für dich`,
    eyebrow: "Zahlung nicht abgeschlossen",
    headline: "Dein KalkMate wartet.",
    accent: "wartet",
    hi: (n) => (n ? `Hallo ${n}!` : "Hallo!"),
    lead: "Deine Bestellung wurde aufgegeben, aber die Zahlung wurde nicht abgeschlossen — z. B. eine abgebrochene BLIK-Zahlung oder eine geschlossene Bankseite. Deine Daten und die Personalisierung sind gespeichert.",
    intro: (p) => `Falls es dir die Entscheidung erleichtert — hier ist ein persönlicher ${p} % Rabattcode für diese Bestellung.`,
    rowOrder: "Bestellung",
    rowProduct: "Produkt",
    rowAmount: "Bestellsumme",
    rowAfter: (p) => `Nach ${p} % Rabatt`,
    rowLocker: "Paketstation",
    label: (p) => `Dein ${p} % Code`,
    note: (u, e) => `Gültig bis ${u}, einmalig, nur für ${e}.`,
    cta: (p) => `Zahlung mit ${p} % Rabatt abschließen`,
    how: "Der Button öffnet eine Przelewy24-Zahlung für dieselbe Bestellung und löst den Code automatisch ein — du musst nichts eintippen. Der Rabatt gilt für den Produktpreis (ohne Versand). Nach Ablauf des Codes funktioniert der Link weiterhin, nur ohne Rabatt.",
    help: (d) => `Falls du bereits bezahlt hast, ignoriere diese Nachricht. Wenn du es dir anders überlegt hast, musst du nichts tun: Unbezahlte Bestellungen werden nach ${d} Tagen automatisch storniert. Probleme mit der Zahlung? Antworte einfach auf diese E-Mail.`,
    why: "Du erhältst diesen Code, weil du dem Empfang von Werbung von KalkMate zugestimmt hast. Du kannst deine Einwilligung jederzeit widerrufen.",
    unsub: "Von Werbe-E-Mails abmelden",
  },
};

function paymentCouponTx(locale: EmailLocale): { loc: EmailLocale; tx: PaymentCouponTx } {
  const tx = PAYMENT_COUPON_TX[locale];
  return tx ? { loc: locale, tx } : { loc: "en", tx: PAYMENT_COUPON_TX.en };
}

export function paymentReminderCouponSubject(locale: EmailLocale, orderNumber: string, pct: number): string {
  return paymentCouponTx(locale).tx.subject(orderNumber, pct);
}

export function paymentReminderCouponEmail(d: PaymentReminderCouponData, locale: EmailLocale = "pl"): string {
  const { loc, tx } = paymentCouponTx(locale);
  const first = (d.customerName || "").trim().split(/\s+/)[0] || "";
  const until = couponValidUntil(d.expiresAt, loc);
  const qty = Number.isInteger(d.quantity) && (d.quantity as number) > 1 ? ` &times;&nbsp;${d.quantity}` : "";
  const rows =
    infoRow(escHtml(tx.rowOrder), escHtml(d.orderNumber)) +
    infoRow(escHtml(tx.rowProduct), `KalkMate v3.0${qty}`) +
    infoRow(escHtml(tx.rowAmount), escHtml(d.amount)) +
    infoRow(escHtml(tx.rowAfter(d.pct)), `<strong style="color:${C.signal};">${escHtml(d.amountAfter)}</strong>`) +
    (d.pickupPoint ? infoRow(escHtml(tx.rowLocker), escHtml(d.pickupPoint)) : "");
  const inner = `
    ${eyebrowBlock(tx.eyebrow)}
    ${headline(tx.headline, tx.accent)}
    ${lead(`${tx.hi(first ? strongName(first) : "")} ${escHtml(tx.lead)}`)}
    ${body(escHtml(tx.intro(d.pct)))}
    ${abandonedCodeBox(tx.label(d.pct), d.code, tx.note(until, d.email))}
    ${infoTable(rows)}
    ${ctaButton(escHtml(tx.cta(d.pct)), escHtml(d.resumeUrl))}
    ${body(escHtml(tx.how))}
    ${body(escHtml(tx.help(d.cancelAfterDays)))}
  `;
  return shell(inner, loc, {
    footerLabel: loc === "pl" ? "Wiadomość automatyczna" : undefined,
    footerExtraHtml: `
        <div style="font-family:${FONT_BODY};font-size:11.5px;color:${C.paperDim};margin-top:8px;line-height:1.5;">${escHtml(tx.why)}<br>
          <a href="${escHtml(d.unsubscribeUrl)}" style="color:${C.paperSub};text-decoration:underline;">${escHtml(tx.unsub)}</a>
        </div>`,
  });
}
