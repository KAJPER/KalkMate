// Maile statusów realizacji zamówienia: w realizacji, pakujemy, etykieta nadana, wysłane,
// zrealizowane, anulowane (+ wspólne helpery przewoźnika / linku śledzenia).

import { C, FONT_MONO, body, ctaButton, escHtml, eyebrowBlock, headline, infoRow, infoTable, lead, shell, statusBadge, strongItem, strongName } from "./layout";
import { type EmailLocale } from "./locale";
import { referralNote } from "./orders";
import { t } from "./translations";

export interface FulfillmentData {
  customerName: string;
  product: string;
  trackingNumber?: string;
  pickupPoint: string;       // niepusty = paczkomat; pusty = kurier pod drzwi
  pickupPointAddress: string;
  carrierName?: string | null;   // nazwa przewoznika do wyswietlenia (InPost, DPD, UPS, GLS…); null = nieznany
  trackUrl?: string | null;      // pelny link sledzenia tej paczki; null = brak; undefined = stary caller
  deliveryAddress?: string;      // "ulica, kod miasto, kraj" dla kuriera ("" przy paczkomacie)
}

// ---------------------------------------------------------------------------
// Wysylka: przewoznik / link sledzenia / miejsce dostawy (wspolne dla maili statusu)
// ---------------------------------------------------------------------------

// Etykieta wiersza przewoznika — lokalnie, bez ruszania wspolnego slownika t()
export const ROW_CARRIER: Record<EmailLocale, string> = {
  pl: "Przewoźnik",
  de: "Versanddienstleister",
  en: "Carrier",
  cs: "Dopravce",
  sk: "Prepravca",
  lt: "Vežėjas",
  be: "Перавозчык",
  es: "Transportista",
  pt: "Transportadora",
  fr: "Transporteur",
  it: "Corriere",
};

// Paczkomat (pickupPoint niepusty) -> wiersz paczkomatu (+ adres);
// kurier pod drzwi -> adres dostawy, jesli znany.
export function destinationRows(data: FulfillmentData, locale: EmailLocale, withLockerAddress: boolean): string[] {
  if (data.pickupPoint) {
    return [
      infoRow(t(locale, "rowLocker"), escHtml(data.pickupPoint)),
      ...(withLockerAddress
        ? [infoRow(t(locale, "rowAddress"), `<span style="font-size:13px;color:${C.paperSub};">${escHtml(data.pickupPointAddress)}</span>`)]
        : []),
    ];
  }
  return data.deliveryAddress
    ? [infoRow(t(locale, "rowDelivery"), `<span style="font-size:13px;color:${C.paperSub};">${escHtml(data.deliveryAddress)}</span>`)]
    : [];
}

// Przewoznik + link sledzenia. trackUrl === undefined = stary caller: 24 cyfry
// traktujemy jak InPost (dawne zachowanie). null = swiadomie brak linku.
export function shipmentInfo(data: FulfillmentData): { carrier: string; url: string | null } {
  const tracking = data.trackingNumber || "";
  const legacyInPost = data.trackUrl === undefined && /^\d{24}$/.test(tracking);
  const url = data.trackUrl && /^https?:\/\//i.test(data.trackUrl)
    ? data.trackUrl
    : legacyInPost ? `https://inpost.pl/sledzenie-przesylek?number=${encodeURIComponent(tracking)}` : null;
  const carrier = (data.carrierName || "").trim() || (legacyInPost ? "InPost" : "");
  return { carrier, url };
}

export const carrierRow = (carrier: string, locale: EmailLocale) =>
  carrier ? infoRow(ROW_CARRIER[locale], escHtml(carrier)) : "";

export function statusInProgressEmail(data: FulfillmentData, locale: EmailLocale = "pl"): string {
  const eyebrows: Record<EmailLocale, string> = {
    pl: "Status · Aktualizacja",
    de: "Status · Aktualisierung",
    en: "Status · Update",
    cs: "Stav · Aktualizace",
    sk: "Stav · Aktualizácia",
    lt: "Būsena · Atnaujinimas",
    be: "Статус · Абнаўленне",
    es: "Estado · Actualización",
    pt: "Estado · Atualização",
    fr: "Statut · Mise à jour",
    it: "Stato · Aggiornamento",
  };
  const headlines: Record<EmailLocale, [string, string]> = {
    pl: ["Pakujemy.", "Pakujemy"],
    de: ["Wird verpackt.", "verpackt"],
    en: ["Being packed.", "packed"],
    cs: ["Balíme.", "Balíme"],
    sk: ["Balíme.", "Balíme"],
    lt: ["Pakuojame.", "Pakuojame"],
    be: ["Пакуем.", "Пакуем"],
    es: ["Lo estamos preparando.", "preparando"],
    pt: ["Estamos a embalar.", "embalar"],
    fr: ["En préparation.", "préparation"],
    it: ["Lo stiamo imballando.", "imballando"],
  };
  const leads: Record<EmailLocale, string> = {
    pl: `Cześć ${strongName(data.customerName)}, Twoje zamówienie ${strongItem(data.product)} jest w realizacji.`,
    de: `Hallo ${strongName(data.customerName)}, deine Bestellung ${strongItem(data.product)} wird bearbeitet.`,
    en: `Hi ${strongName(data.customerName)}, your order ${strongItem(data.product)} is being processed.`,
    cs: `Ahoj ${strongName(data.customerName)}, tvoje objednávka ${strongItem(data.product)} se zpracovává.`,
    sk: `Ahoj ${strongName(data.customerName)}, tvoja objednávka ${strongItem(data.product)} sa spracúva.`,
    lt: `Labas, ${strongName(data.customerName)}, tavo užsakymas ${strongItem(data.product)} vykdomas.`,
    be: `Прывітанне, ${strongName(data.customerName)}! Твой заказ ${strongItem(data.product)} выконваецца.`,
    es: `Hola, ${strongName(data.customerName)}: tu pedido ${strongItem(data.product)} está en preparación.`,
    pt: `Olá ${strongName(data.customerName)}, a tua encomenda ${strongItem(data.product)} está a ser processada.`,
    fr: `Bonjour ${strongName(data.customerName)}, ta commande ${strongItem(data.product)} est en cours de préparation.`,
    it: `Ciao ${strongName(data.customerName)}, il tuo ordine ${strongItem(data.product)} è in lavorazione.`,
  };
  const bodies: Record<EmailLocale, string> = {
    // Bez nazwy przewoznika — na tym etapie moze byc jeszcze nieznany
    pl: "Napiszemy ponownie, gdy paczka zostanie nadana — razem z numerem przesyłki.",
    de: "Wir benachrichtigen dich erneut, sobald das Paket verschickt wurde — mit der Sendungsnummer.",
    en: "We'll notify you again once the package has been shipped, with the tracking number.",
    cs: "Znovu ti napíšeme, až balík odešleme — i s číslem zásilky.",
    sk: "Znova ti napíšeme, keď balík odošleme — aj s číslom zásielky.",
    lt: "Vėl parašysime, kai siuntinys bus išsiųstas, — kartu su siuntos numeriu.",
    be: "Мы напішам зноў, калі пасылка будзе адпраўлена, — разам з нумарам адпраўлення.",
    es: "Te volveremos a escribir cuando enviemos el paquete, junto con el número de seguimiento.",
    pt: "Voltamos a escrever-te quando a encomenda for enviada, com o número de seguimento.",
    fr: "Nous t’écrirons à nouveau à l’expédition du colis, avec le numéro de suivi.",
    it: "Ti scriveremo di nuovo alla spedizione del pacco, insieme al numero di tracking.",
  };
  const [hl, hlAccent] = headlines[locale];

  const inner = `
    ${eyebrowBlock(eyebrows[locale])}
    ${headline(hl, hlAccent)}
    ${lead(leads[locale])}

    ${infoTable([
      infoRow(t(locale, "rowStatus"), statusBadge(t(locale, "badgeInProgress"))),
      ...destinationRows(data, locale, false),
    ].join(""))}

    ${body(bodies[locale])}
    ${ctaButton(t(locale, "btnPanel"), "https://kalkmate.pl/panel")}
  `;
  return shell(inner, locale);
}

// Etykieta nadana w panelu (Base Courier) — numer przesylki juz jest, kurier
// jeszcze nie odebral paczki. Wysylane raz, przy nadaniu (notifyShipmentCreated).
export function statusLabelCreatedEmail(data: FulfillmentData, locale: EmailLocale = "pl"): string {
  const eyebrows: Record<EmailLocale, string> = {
    pl: "Status · Nadanie",
    de: "Status · Versandvorbereitung",
    en: "Status · Shipping",
    cs: "Stav · Odeslání",
    sk: "Stav · Odoslanie",
    lt: "Būsena · Siuntimas",
    be: "Статус · Адпраўка",
    es: "Estado · Envío",
    pt: "Estado · Envio",
    fr: "Statut · Expédition",
    it: "Stato · Spedizione",
  };
  const headlines: Record<EmailLocale, [string, string]> = {
    pl: ["Pakujemy i wysyłamy.", "wysyłamy"],
    de: ["Wird verpackt und verschickt.", "verschickt"],
    en: ["Packing and shipping.", "shipping"],
    cs: ["Balíme a odesíláme.", "odesíláme"],
    sk: ["Balíme a odosielame.", "odosielame"],
    lt: ["Pakuojame ir siunčiame.", "siunčiame"],
    be: ["Пакуем і адпраўляем.", "адпраўляем"],
    es: ["Preparando y enviando.", "enviando"],
    pt: ["A embalar e a enviar.", "enviar"],
    fr: ["Emballage et expédition.", "expédition"],
    it: ["Imballiamo e spediamo.", "spediamo"],
  };
  const leads: Record<EmailLocale, string> = {
    pl: `Cześć ${strongName(data.customerName)}, pakujemy Twoje zamówienie ${strongItem(data.product)} i nadaliśmy już przesyłkę.`,
    de: `Hallo ${strongName(data.customerName)}, wir verpacken deine Bestellung ${strongItem(data.product)} — die Sendung ist bereits angemeldet.`,
    en: `Hi ${strongName(data.customerName)}, we're packing your order ${strongItem(data.product)} and the shipment is already booked.`,
    cs: `Ahoj ${strongName(data.customerName)}, balíme tvou objednávku ${strongItem(data.product)} a zásilku už jsme podali.`,
    sk: `Ahoj ${strongName(data.customerName)}, balíme tvoju objednávku ${strongItem(data.product)} a zásielku sme už podali.`,
    lt: `Labas, ${strongName(data.customerName)}, pakuojame tavo užsakymą ${strongItem(data.product)} — siunta jau užregistruota.`,
    be: `Прывітанне, ${strongName(data.customerName)}! Мы пакуем твой заказ ${strongItem(data.product)} — адпраўленне ўжо аформлена.`,
    es: `Hola, ${strongName(data.customerName)}: estamos preparando tu pedido ${strongItem(data.product)} y el envío ya está registrado.`,
    pt: `Olá ${strongName(data.customerName)}, estamos a embalar a tua encomenda ${strongItem(data.product)} e o envio já está registado.`,
    fr: `Bonjour ${strongName(data.customerName)}, nous emballons ta commande ${strongItem(data.product)} et l’envoi est déjà enregistré.`,
    it: `Ciao ${strongName(data.customerName)}, stiamo imballando il tuo ordine ${strongItem(data.product)} e la spedizione è già registrata.`,
  };
  const bodies: Record<EmailLocale, string> = {
    pl: "Kurier odbierze paczkę w ciągu 1–2 dni roboczych. Do tego czasu śledzenie może pokazywać tylko „przesyłka utworzona” — to normalne.",
    de: "Der Kurier holt das Paket innerhalb von 1–2 Werktagen ab. Bis dahin zeigt die Sendungsverfolgung eventuell nur „Sendung erstellt“ — das ist normal.",
    en: "The courier will collect the package within 1–2 business days. Until then, tracking may only show “shipment created” — that's normal.",
    cs: "Kurýr si balík vyzvedne do 1–2 pracovních dnů. Do té doby může sledování ukazovat jen „zásilka vytvořena“ — to je normální.",
    sk: "Kuriér si balík vyzdvihne do 1–2 pracovných dní. Dovtedy môže sledovanie ukazovať len „zásielka vytvorená“ — to je normálne.",
    lt: "Kurjeris paims siuntinį per 1–2 darbo dienas. Iki tol sekimo sistema gali rodyti tik „siunta sukurta“ — tai normalu.",
    be: "Кур’ер забярэ пасылку на працягу 1–2 працоўных дзён. Да таго часу адсочванне можа паказваць толькі «адпраўленне створана» — гэта нармальна.",
    es: "El mensajero recogerá el paquete en 1–2 días laborables. Hasta entonces, el seguimiento puede mostrar solo «envío creado»; es normal.",
    pt: "A transportadora vai recolher a encomenda em 1–2 dias úteis. Até lá, o seguimento pode mostrar apenas «envio criado» — é normal.",
    fr: "Le transporteur récupérera le colis sous 1 à 2 jours ouvrés. D’ici là, le suivi peut n’afficher que « envoi créé » — c’est normal.",
    it: "Il corriere ritirerà il pacco entro 1–2 giorni lavorativi. Fino ad allora il tracking potrebbe mostrare solo «spedizione creata»: è normale.",
  };
  const [hl, hlAccent] = headlines[locale];
  const tracking = data.trackingNumber || "";
  const ship = shipmentInfo(data);

  const inner = `
    ${eyebrowBlock(eyebrows[locale])}
    ${headline(hl, hlAccent)}
    ${lead(leads[locale])}

    ${infoTable([
      infoRow(t(locale, "rowStatus"), statusBadge(t(locale, "badgePacking"))),
      tracking
        ? infoRow(t(locale, "rowTracking"), `<strong style="color:${C.ink};font-family:${FONT_MONO};font-size:13px;background:${C.signal};padding:2px 6px;border-radius:2px;">${escHtml(tracking)}</strong>`)
        : "",
      carrierRow(ship.carrier, locale),
      ...destinationRows(data, locale, false),
    ].join(""))}

    ${body(bodies[locale])}
    ${ship.url
      ? ctaButton(t(locale, "btnTrack"), escHtml(ship.url))
      : ctaButton(t(locale, "btnPanel"), "https://kalkmate.pl/panel")}
  `;
  return shell(inner, locale);
}

// Status "packing" (Pakujemy) ustawiony recznie w panelu — krotki mail bez
// numeru przesylki. Przy etykiecie nadanej w panelu idzie zamiast tego
// statusLabelCreatedEmail (ten sam etap, ale z numerem) — patrz ensureLabelEmail().
export function statusPackingEmail(data: FulfillmentData, locale: EmailLocale = "pl"): string {
  const headlines: Record<EmailLocale, [string, string]> = {
    pl: ["Pakujemy Twoje zamówienie.", "Pakujemy"],
    de: ["Deine Bestellung wird verpackt.", "verpackt"],
    en: ["We're packing your order.", "packing"],
    cs: ["Balíme tvou objednávku.", "Balíme"],
    sk: ["Balíme tvoju objednávku.", "Balíme"],
    lt: ["Pakuojame tavo užsakymą.", "Pakuojame"],
    be: ["Пакуем твой заказ.", "Пакуем"],
    es: ["Estamos preparando tu pedido.", "preparando"],
    pt: ["Estamos a embalar a tua encomenda.", "embalar"],
    fr: ["Nous emballons ta commande.", "emballons"],
    it: ["Stiamo imballando il tuo ordine.", "imballando"],
  };
  const leads: Record<EmailLocale, string> = {
    pl: `Cześć ${strongName(data.customerName)}, Twoje zamówienie ${strongItem(data.product)} jest właśnie pakowane.`,
    de: `Hallo ${strongName(data.customerName)}, deine Bestellung ${strongItem(data.product)} wird gerade verpackt.`,
    en: `Hi ${strongName(data.customerName)}, your order ${strongItem(data.product)} is being packed right now.`,
    cs: `Ahoj ${strongName(data.customerName)}, tvou objednávku ${strongItem(data.product)} právě balíme.`,
    sk: `Ahoj ${strongName(data.customerName)}, tvoju objednávku ${strongItem(data.product)} práve balíme.`,
    lt: `Labas, ${strongName(data.customerName)}, tavo užsakymą ${strongItem(data.product)} kaip tik pakuojame.`,
    be: `Прывітанне, ${strongName(data.customerName)}! Твой заказ ${strongItem(data.product)} якраз пакуецца.`,
    es: `Hola, ${strongName(data.customerName)}: estamos empaquetando tu pedido ${strongItem(data.product)}.`,
    pt: `Olá ${strongName(data.customerName)}, estamos a embalar a tua encomenda ${strongItem(data.product)}.`,
    fr: `Bonjour ${strongName(data.customerName)}, nous emballons ta commande ${strongItem(data.product)}.`,
    it: `Ciao ${strongName(data.customerName)}, stiamo imballando il tuo ordine ${strongItem(data.product)}.`,
  };
  const bodies: Record<EmailLocale, string> = {
    pl: "Gdy paczka zostanie nadana, wyślemy Ci numer przesyłki.",
    de: "Sobald das Paket verschickt ist, senden wir dir die Sendungsnummer.",
    en: "We'll send you the tracking number as soon as the package is shipped.",
    cs: "Jakmile balík odešleme, pošleme ti číslo zásilky.",
    sk: "Hneď ako balík odošleme, pošleme ti číslo zásielky.",
    lt: "Kai siuntinys bus išsiųstas, atsiųsime siuntos numerį.",
    be: "Калі пасылка будзе адпраўлена, мы дашлём нумар адпраўлення.",
    es: "Te enviaremos el número de seguimiento en cuanto salga el paquete.",
    pt: "Enviamos-te o número de seguimento assim que a encomenda seguir.",
    fr: "Nous t’enverrons le numéro de suivi dès l’expédition du colis.",
    it: "Ti invieremo il numero di tracking appena il pacco sarà spedito.",
  };
  const [hl, hlAccent] = headlines[locale];
  const inner = `
    ${eyebrowBlock(`${t(locale, "rowStatus")} · ${t(locale, "badgePacking")}`)}
    ${headline(hl, hlAccent)}
    ${lead(leads[locale])}

    ${infoTable([
      infoRow(t(locale, "rowStatus"), statusBadge(t(locale, "badgePacking"))),
      ...destinationRows(data, locale, false),
    ].join(""))}

    ${body(bodies[locale])}
    ${ctaButton(t(locale, "btnPanel"), "https://kalkmate.pl/panel")}
  `;
  return shell(inner, locale);
}

export function statusShippedEmail(data: FulfillmentData, locale: EmailLocale = "pl"): string {
  const eyebrows: Record<EmailLocale, string> = {
    pl: "Status · Wysłane",
    de: "Status · Versand",
    en: "Status · Shipped",
    cs: "Stav · Odesláno",
    sk: "Stav · Odoslané",
    lt: "Būsena · Išsiųsta",
    be: "Статус · Адпраўлена",
    es: "Estado · Enviado",
    pt: "Estado · Enviado",
    fr: "Statut · Expédiée",
    it: "Stato · Spedito",
  };
  const headlines: Record<EmailLocale, [string, string]> = {
    pl: ["W drodze.", "drodze"],
    de: ["Unterwegs.", "Unterwegs"],
    en: ["On the way.", "way"],
    cs: ["Na cestě.", "cestě"],
    sk: ["Na ceste.", "ceste"],
    lt: ["Jau kelyje.", "kelyje"],
    be: ["У дарозе.", "дарозе"],
    es: ["En camino.", "camino"],
    pt: ["A caminho.", "caminho"],
    fr: ["En route.", "route"],
    it: ["In viaggio.", "viaggio"],
  };
  const leads: Record<EmailLocale, string> = {
    pl: `Cześć ${strongName(data.customerName)}, Twoja paczka ${strongItem(data.product)} została wysłana.`,
    de: `Hallo ${strongName(data.customerName)}, dein Paket ${strongItem(data.product)} wurde verschickt.`,
    en: `Hi ${strongName(data.customerName)}, your package ${strongItem(data.product)} has been shipped.`,
    cs: `Ahoj ${strongName(data.customerName)}, tvůj balík ${strongItem(data.product)} byl odeslán.`,
    sk: `Ahoj ${strongName(data.customerName)}, tvoj balík ${strongItem(data.product)} bol odoslaný.`,
    lt: `Labas, ${strongName(data.customerName)}, tavo siuntinys ${strongItem(data.product)} išsiųstas.`,
    be: `Прывітанне, ${strongName(data.customerName)}! Твая пасылка ${strongItem(data.product)} адпраўлена.`,
    es: `Hola, ${strongName(data.customerName)}: tu paquete ${strongItem(data.product)} ya está enviado.`,
    pt: `Olá ${strongName(data.customerName)}, a tua encomenda ${strongItem(data.product)} foi enviada.`,
    fr: `Bonjour ${strongName(data.customerName)}, ton colis ${strongItem(data.product)} a été expédié.`,
    it: `Ciao ${strongName(data.customerName)}, il tuo pacco ${strongItem(data.product)} è stato spedito.`,
  };
  const ship = shipmentInfo(data);
  // Link do sledzenia u przewoznika (url juz zwalidowany w shipmentInfo)
  const trackLink = (text: string) =>
    `<a href="${escHtml(ship.url)}" style="color:${C.signal};text-decoration:underline;font-weight:600;">${escHtml(text)}</a>`;
  const c = ship.carrier;
  // Jest link: nazwa przewoznika (albo "strona przewoznika") jako link
  const trackLinkBodies: Record<EmailLocale, string> = {
    pl: c ? `Śledź przesyłkę na stronie przewoźnika ${trackLink(c)} po numerze podanym powyżej.` : `Śledź przesyłkę na ${trackLink("stronie przewoźnika")} po numerze podanym powyżej.`,
    de: c ? `Verfolge deine Sendung auf der Website von ${trackLink(c)} mit der oben angegebenen Nummer.` : `Verfolge deine Sendung auf der ${trackLink("Website des Versanddienstleisters")} mit der oben angegebenen Nummer.`,
    en: c ? `Track your shipment on the ${trackLink(c)} website using the number above.` : `Track your shipment on the ${trackLink("carrier's website")} using the number above.`,
    cs: c ? `Zásilku sleduj na webu přepravce ${trackLink(c)} podle čísla uvedeného výše.` : `Zásilku sleduj na ${trackLink("webu přepravce")} podle čísla uvedeného výše.`,
    sk: c ? `Zásielku sleduj na webe prepravcu ${trackLink(c)} podľa čísla uvedeného vyššie.` : `Zásielku sleduj na ${trackLink("webe prepravcu")} podľa čísla uvedeného vyššie.`,
    lt: c ? `Siuntą sek vežėjo ${trackLink(c)} svetainėje pagal aukščiau nurodytą numerį.` : `Siuntą sek ${trackLink("vežėjo svetainėje")} pagal aukščiau nurodytą numerį.`,
    be: c ? `Адсочвай пасылку на сайце перавозчыка ${trackLink(c)} па нумары, пазначаным вышэй.` : `Адсочвай пасылку на ${trackLink("сайце перавозчыка")} па нумары, пазначаным вышэй.`,
    es: c ? `Sigue tu envío en la web del transportista ${trackLink(c)} con el número indicado arriba.` : `Sigue tu envío en la ${trackLink("web del transportista")} con el número indicado arriba.`,
    pt: c ? `Acompanha o envio no site da transportadora ${trackLink(c)} com o número indicado acima.` : `Acompanha o envio no ${trackLink("site da transportadora")} com o número indicado acima.`,
    fr: c ? `Suis ton colis sur le site du transporteur ${trackLink(c)} avec le numéro indiqué ci-dessus.` : `Suis ton colis sur le ${trackLink("site du transporteur")} avec le numéro indiqué ci-dessus.`,
    it: c ? `Traccia la spedizione sul sito del corriere ${trackLink(c)} con il numero indicato sopra.` : `Traccia la spedizione sul ${trackLink("sito del corriere")} con il numero indicato sopra.`,
  };
  // Brak linku, znany przewoznik
  const carrierOnlyBodies: Record<EmailLocale, string> = {
    pl: `Przesyłkę nadaliśmy kurierem ${strongItem(c)} — numer znajdziesz powyżej.`,
    de: `Wir haben das Paket mit ${strongItem(c)} verschickt — die Sendungsnummer findest du oben.`,
    en: `We've shipped your package with ${strongItem(c)} — the tracking number is above.`,
    cs: `Zásilku jsme odeslali přes přepravce ${strongItem(c)} — číslo najdeš výše.`,
    sk: `Zásielku sme odoslali cez prepravcu ${strongItem(c)} — číslo nájdeš vyššie.`,
    lt: `Siuntą išsiuntėme per vežėją ${strongItem(c)} — numerį rasi aukščiau.`,
    be: `Мы адправілі пасылку праз перавозчыка ${strongItem(c)} — нумар пазначаны вышэй.`,
    es: `Hemos enviado tu paquete con ${strongItem(c)}; el número de seguimiento está arriba.`,
    pt: `Enviámos a tua encomenda pela transportadora ${strongItem(c)} — o número está indicado acima.`,
    fr: `Nous avons expédié ton colis via ${strongItem(c)} — le numéro de suivi est indiqué ci-dessus.`,
    it: `Abbiamo spedito il pacco con ${strongItem(c)}: il numero di tracciamento è indicato sopra.`,
  };
  // Brak linku i przewoznika
  const neutralTrackBodies: Record<EmailLocale, string> = {
    pl: "Numer przesyłki znajdziesz powyżej.",
    de: "Die Sendungsnummer findest du oben.",
    en: "You'll find the tracking number above.",
    cs: "Číslo zásilky najdeš výše.",
    sk: "Číslo zásielky nájdeš vyššie.",
    lt: "Siuntos numerį rasi aukščiau.",
    be: "Нумар адпраўлення пазначаны вышэй.",
    es: "Encontrarás el número de seguimiento arriba.",
    pt: "Encontras o número de seguimento acima.",
    fr: "Tu trouveras le numéro de suivi ci-dessus.",
    it: "Trovi il numero di tracciamento qui sopra.",
  };
  const trackBody = ship.url ? trackLinkBodies[locale] : c ? carrierOnlyBodies[locale] : neutralTrackBodies[locale];
  // Kurier pod drzwi — bez obietnic specyficznych dla przewoznika
  const doorBodies: Record<EmailLocale, string> = {
    pl: "Kurier dostarczy paczkę pod podany adres — zwykle dostaniesz od przewoźnika e-mail lub SMS z przewidywaną godziną doręczenia.",
    de: "Der Kurier liefert das Paket an die angegebene Adresse — normalerweise bekommst du vom Versanddienstleister eine E-Mail oder SMS mit der voraussichtlichen Zustellzeit.",
    en: "The courier will deliver the package to the address you provided — the carrier usually sends you an email or SMS with the estimated delivery time.",
    cs: "Kurýr doručí balík na uvedenou adresu — obvykle ti přepravce pošle e-mail nebo SMS s předpokládaným časem doručení.",
    sk: "Kuriér doručí balík na uvedenú adresu — zvyčajne ti prepravca pošle e-mail alebo SMS s predpokladaným časom doručenia.",
    lt: "Kurjeris pristatys siuntinį nurodytu adresu — paprastai vežėjas atsiunčia el. laišką arba SMS su numatomu pristatymo laiku.",
    be: "Кур’ер дастаўіць пасылку на пазначаны адрас — звычайна перавозчык дасылае e-mail або SMS з прыблізным часам дастаўкі.",
    es: "El mensajero entregará el paquete en la dirección indicada; normalmente el transportista te enviará un correo o SMS con la hora prevista de entrega.",
    pt: "O estafeta vai entregar a encomenda na morada indicada — normalmente a transportadora envia-te um e-mail ou SMS com a hora prevista de entrega.",
    fr: "Le livreur apportera le colis à l’adresse indiquée — en général, le transporteur t’envoie un e-mail ou un SMS avec l’heure de livraison prévue.",
    it: "Il corriere consegnerà il pacco all’indirizzo indicato: di solito riceverai dal corriere un’e-mail o un SMS con l’orario di consegna previsto.",
  };
  const pickupBodies: Record<EmailLocale, string> = {
    pl: `Odbierz paczkę z paczkomatu ${strongItem(data.pickupPoint)} po otrzymaniu SMS-a z kodem odbioru.`,
    de: `Hole dein Paket am Paketfach ${strongItem(data.pickupPoint)} ab, nachdem du die SMS mit dem Abholcode erhalten hast.`,
    en: `Pick up your package from parcel locker ${strongItem(data.pickupPoint)} after receiving the SMS with the collection code.`,
    cs: `Balík si vyzvedni ve výdejním boxu ${strongItem(data.pickupPoint)}, jakmile ti přijde SMS s kódem pro vyzvednutí.`,
    sk: `Balík si vyzdvihni vo výdajnom boxe ${strongItem(data.pickupPoint)}, keď ti príde SMS s kódom na vyzdvihnutie.`,
    lt: `Siuntinį atsiimk paštomate ${strongItem(data.pickupPoint)}, kai gausi SMS su atsiėmimo kodu.`,
    be: `Забяры пасылку з паштамата ${strongItem(data.pickupPoint)} пасля SMS з кодам атрымання.`,
    es: `Recoge tu paquete en el punto ${strongItem(data.pickupPoint)} cuando recibas el SMS con el código de recogida.`,
    pt: `Levanta a encomenda no cacifo ${strongItem(data.pickupPoint)} depois de receberes o SMS com o código de levantamento.`,
    fr: `Récupère ton colis au point relais ${strongItem(data.pickupPoint)} dès réception du SMS avec le code de retrait.`,
    it: `Ritira il pacco al locker ${strongItem(data.pickupPoint)} dopo aver ricevuto l’SMS con il codice di ritiro.`,
  };
  const [hl, hlAccent] = headlines[locale];

  const trackingRow = data.trackingNumber
    ? infoRow(t(locale, "rowTracking"), `<strong style="color:${C.ink};font-family:${FONT_MONO};font-size:13px;background:${C.signal};padding:2px 6px;border-radius:2px;">${escHtml(data.trackingNumber)}</strong>`)
    : "";

  const inner = `
    ${eyebrowBlock(eyebrows[locale])}
    ${headline(hl, hlAccent)}
    ${lead(leads[locale])}

    ${infoTable([
      infoRow(t(locale, "rowStatus"), statusBadge(t(locale, "badgeShipped"))),
      trackingRow,
      carrierRow(c, locale),
      ...destinationRows(data, locale, true),
    ].join(""))}

    ${data.trackingNumber ? body(trackBody) : ""}
    ${data.pickupPoint ? body(pickupBodies[locale]) : body(doorBodies[locale])}

    ${ship.url ? ctaButton(t(locale, "btnTrack"), escHtml(ship.url)) : ""}
  `;
  return shell(inner, locale);
}

export function statusFulfilledEmail(data: FulfillmentData, locale: EmailLocale = "pl"): string {
  const eyebrows: Record<EmailLocale, string> = {
    pl: "Status · Zrealizowane",
    de: "Status · Abgeschlossen",
    en: "Status · Completed",
    cs: "Stav · Vyřízeno",
    sk: "Stav · Vybavené",
    lt: "Būsena · Įvykdyta",
    be: "Статус · Выканана",
    es: "Estado · Completado",
    pt: "Estado · Concluído",
    fr: "Statut · Terminée",
    it: "Stato · Completato",
  };
  const headlines: Record<EmailLocale, [string, string]> = {
    pl: ["Gotowe.", "Gotowe"],
    de: ["Fertig.", "Fertig"],
    en: ["Done.", "Done"],
    cs: ["Hotovo.", "Hotovo"],
    sk: ["Hotovo.", "Hotovo"],
    lt: ["Atlikta.", "Atlikta"],
    be: ["Гатова.", "Гатова"],
    es: ["Listo.", "Listo"],
    pt: ["Concluído.", "Concluído"],
    fr: ["C’est fait.", "fait"],
    it: ["Fatto.", "Fatto"],
  };
  const leads: Record<EmailLocale, string> = {
    pl: `Cześć ${strongName(data.customerName)}, Twoje zamówienie ${strongItem(data.product)} zostało zrealizowane.`,
    de: `Hallo ${strongName(data.customerName)}, deine Bestellung ${strongItem(data.product)} wurde abgeschlossen.`,
    en: `Hi ${strongName(data.customerName)}, your order ${strongItem(data.product)} has been completed.`,
    cs: `Ahoj ${strongName(data.customerName)}, tvoje objednávka ${strongItem(data.product)} byla vyřízena.`,
    sk: `Ahoj ${strongName(data.customerName)}, tvoja objednávka ${strongItem(data.product)} bola vybavená.`,
    lt: `Labas, ${strongName(data.customerName)}, tavo užsakymas ${strongItem(data.product)} įvykdytas.`,
    be: `Прывітанне, ${strongName(data.customerName)}! Твой заказ ${strongItem(data.product)} выкананы.`,
    es: `Hola, ${strongName(data.customerName)}: tu pedido ${strongItem(data.product)} se ha completado.`,
    pt: `Olá ${strongName(data.customerName)}, a tua encomenda ${strongItem(data.product)} foi concluída.`,
    fr: `Bonjour ${strongName(data.customerName)}, ta commande ${strongItem(data.product)} est terminée.`,
    it: `Ciao ${strongName(data.customerName)}, il tuo ordine ${strongItem(data.product)} è stato completato.`,
  };
  const mailLink = `<a href="mailto:kontakt@kalkmate.pl" style="color:${C.signal};text-decoration:underline;font-weight:600;">kontakt@kalkmate.pl</a>`;
  const bodies: Record<EmailLocale, string> = {
    pl: `Dziękujemy za zakup. Nie zapomnij aktywować kodu licencji z pudełka w panelu — dostaniesz 2 mln tokenów AI. W razie pytań napisz do nas: ${mailLink}.`,
    de: `Danke für deinen Kauf. Vergiss nicht, den Lizenzcode aus der Verpackung im Kundenkonto zu aktivieren — du erhältst 2 Mio. KI-Tokens. Bei Fragen schreib uns an ${mailLink}.`,
    en: `Thank you for your purchase. Don't forget to activate the license code from the box in your account panel — you'll get 2 million AI tokens. If you have any questions, contact us at ${mailLink}.`,
    cs: `Děkujeme za nákup. Nezapomeň v panelu aktivovat licenční kód z krabičky — získáš 2 mil. AI tokenů. S případnými dotazy nám napiš: ${mailLink}.`,
    sk: `Ďakujeme za nákup. Nezabudni v paneli aktivovať licenčný kód z krabičky — získaš 2 mil. AI tokenov. S prípadnými otázkami nám napíš: ${mailLink}.`,
    lt: `Ačiū už pirkinį. Nepamiršk skydelyje aktyvuoti licencijos kodo iš dėžutės — gausi 2 mln. DI žetonų. Jei turi klausimų, rašyk mums: ${mailLink}.`,
    be: `Дзякуй за пакупку. Не забудзь актываваць у панэлі ліцэнзійны код з каробкі — атрымаеш 2 млн ШІ-токенаў. Калі ёсць пытанні, пішы нам: ${mailLink}.`,
    es: `Gracias por tu compra. No olvides activar en tu panel el código de licencia de la caja: recibirás 2 millones de tokens de IA. Si tienes alguna pregunta, escríbenos a ${mailLink}.`,
    pt: `Obrigado pela tua compra. Não te esqueças de ativar no painel o código de licença da caixa — recebes 2 milhões de tokens de IA. Se tiveres dúvidas, escreve-nos para ${mailLink}.`,
    fr: `Merci pour ton achat. N’oublie pas d’activer dans ton espace le code de licence de la boîte : tu recevras 2 millions de tokens IA. Pour toute question, écris-nous à ${mailLink}.`,
    it: `Grazie per l’acquisto. Non dimenticare di attivare nel pannello il codice di licenza della scatola: riceverai 2 milioni di token IA. Per qualsiasi domanda scrivici a ${mailLink}.`,
  };
  const [hl, hlAccent] = headlines[locale];

  const inner = `
    ${eyebrowBlock(eyebrows[locale])}
    ${headline(hl, hlAccent)}
    ${lead(leads[locale])}

    ${infoTable([
      infoRow(t(locale, "rowStatus"), statusBadge(t(locale, "badgeFulfilled"))),
    ].join(""))}

    ${body(bodies[locale])}
    ${ctaButton(t(locale, "btnPanel"), "https://kalkmate.pl/panel")}
    ${referralNote(locale)}
  `;
  return shell(inner, locale);
}

export function statusCancelledEmail(data: FulfillmentData, locale: EmailLocale = "pl"): string {
  const eyebrows: Record<EmailLocale, string> = {
    pl: "Status · Anulowane",
    de: "Status · Storniert",
    en: "Status · Cancelled",
    cs: "Stav · Zrušeno",
    sk: "Stav · Zrušené",
    lt: "Būsena · Atšaukta",
    be: "Статус · Скасавана",
    es: "Estado · Cancelado",
    pt: "Estado · Cancelado",
    fr: "Statut · Annulée",
    it: "Stato · Annullato",
  };
  const headlines: Record<EmailLocale, [string, string]> = {
    pl: ["Anulowane.", "Anulowane"],
    de: ["Storniert.", "Storniert"],
    en: ["Cancelled.", "Cancelled"],
    cs: ["Zrušeno.", "Zrušeno"],
    sk: ["Zrušené.", "Zrušené"],
    lt: ["Atšaukta.", "Atšaukta"],
    be: ["Скасавана.", "Скасавана"],
    es: ["Cancelado.", "Cancelado"],
    pt: ["Cancelada.", "Cancelada"],
    fr: ["Annulée.", "Annulée"],
    it: ["Annullato.", "Annullato"],
  };
  const leads: Record<EmailLocale, string> = {
    pl: `Cześć ${strongName(data.customerName)}, Twoje zamówienie ${strongItem(data.product)} zostało anulowane.`,
    de: `Hallo ${strongName(data.customerName)}, deine Bestellung ${strongItem(data.product)} wurde storniert.`,
    en: `Hi ${strongName(data.customerName)}, your order ${strongItem(data.product)} has been cancelled.`,
    cs: `Ahoj ${strongName(data.customerName)}, tvoje objednávka ${strongItem(data.product)} byla zrušena.`,
    sk: `Ahoj ${strongName(data.customerName)}, tvoja objednávka ${strongItem(data.product)} bola zrušená.`,
    lt: `Labas, ${strongName(data.customerName)}, tavo užsakymas ${strongItem(data.product)} atšauktas.`,
    be: `Прывітанне, ${strongName(data.customerName)}! Твой заказ ${strongItem(data.product)} скасаваны.`,
    es: `Hola, ${strongName(data.customerName)}: tu pedido ${strongItem(data.product)} se ha cancelado.`,
    pt: `Olá ${strongName(data.customerName)}, a tua encomenda ${strongItem(data.product)} foi cancelada.`,
    fr: `Bonjour ${strongName(data.customerName)}, ta commande ${strongItem(data.product)} a été annulée.`,
    it: `Ciao ${strongName(data.customerName)}, il tuo ordine ${strongItem(data.product)} è stato annullato.`,
  };
  const mailLink = `<a href="mailto:kontakt@kalkmate.pl" style="color:${C.signal};text-decoration:underline;font-weight:600;">kontakt@kalkmate.pl</a>`;
  const bodies: Record<EmailLocale, string> = {
    pl: `Jeśli masz pytania albo się tego nie spodziewałeś(-aś), napisz do nas: ${mailLink}.`,
    de: `Falls du dazu Fragen hast oder das nicht erwartet hast, melde dich bitte bei uns unter ${mailLink}.`,
    en: `If you have any questions about this or didn't expect it, please reach out to us at ${mailLink}.`,
    cs: `Pokud máš dotazy nebo jsi to nečekal(a), napiš nám: ${mailLink}.`,
    sk: `Ak máš otázky alebo si to nečakal(a), napíš nám: ${mailLink}.`,
    lt: `Jei turi klausimų arba to nesitikėjai, parašyk mums: ${mailLink}.`,
    be: `Калі ў цябе ёсць пытанні або ты гэтага не чакаў(-ла), напішы нам: ${mailLink}.`,
    es: `Si tienes preguntas o no te lo esperabas, escríbenos a ${mailLink}.`,
    pt: `Se tiveres dúvidas ou não estavas à espera disto, escreve-nos para ${mailLink}.`,
    fr: `Si tu as des questions ou si tu ne t’y attendais pas, écris-nous à ${mailLink}.`,
    it: `Se hai domande o non te lo aspettavi, scrivici a ${mailLink}.`,
  };
  const [hl, hlAccent] = headlines[locale];

  const inner = `
    ${eyebrowBlock(eyebrows[locale])}
    ${headline(hl, hlAccent)}
    ${lead(leads[locale])}

    ${infoTable([
      infoRow(t(locale, "rowStatus"), statusBadge(t(locale, "badgeCancelled"))),
    ].join(""))}

    ${body(bodies[locale])}
  `;
  return shell(inner, locale);
}
