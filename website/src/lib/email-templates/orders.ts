// Mail potwierdzenia zamówienia (+ drugorzędna wzmianka o programie polecającym).

import { C, FONT_MONO, body, ctaButton, escHtml, eyebrowBlock, headline, infoRow, infoTable, lead, shell, statusBadge, strongItem, strongName } from "./layout";
import { type EmailLocale, formatMoney } from "./locale";
import { t } from "./translations";

export interface OrderData {
  customerName: string;
  customerEmail: string;
  product: string;
  amount: number;           // w groszach / centach waluty `currency`
  currency?: string;        // waluta płatności (pln, eur…) — NIE wynika z języka maila
  pickupPoint: string;
  pickupPointAddress: string;
  deliveryAddress?: string; // adres dla kuriera, gdy nie ma paczkomatu (zamówienia zagraniczne)
  orderId: string;
  quantity?: number;        // ile sztuk (brak = 1)
  unitNames?: string[];     // imiona/nicki na etykietach sztuk (BEZ kodów AI — to sekret)
  hasAccount?: boolean;     // false = zakup jako gosc (brak = ma konto)
}

// Program polecajacy — drugorzedna wzmianka (akapit z linkiem, bez przycisku).
// [tekst linku, reszta zdania]; member = ma konto, guest = zakup jako gosc.
export const REFERRAL_NOTE: Record<EmailLocale, { member: [string, string]; guest: [string, string] }> = {
  pl: {
    member: ["Poleć KalkMate znajomym", " — dostaną 7% rabatu, a Ty prowizję od każdej sprzedanej sztuki."],
    guest:  ["Załóż konto i poleć KalkMate znajomym", " — dostaną 7% rabatu, a Ty prowizję od każdej sprzedanej sztuki."],
  },
  de: {
    member: ["Empfiehl KalkMate deinen Freunden", " — sie bekommen 7&nbsp;% Rabatt und du eine Provision für jedes verkaufte Gerät."],
    guest:  ["Erstelle ein Konto und empfiehl KalkMate deinen Freunden", " — sie bekommen 7&nbsp;% Rabatt und du eine Provision für jedes verkaufte Gerät."],
  },
  en: {
    member: ["Recommend KalkMate to your friends", " — they get 7% off, and you earn a commission on every unit sold."],
    guest:  ["Create an account and recommend KalkMate to your friends", " — they get 7% off, and you earn a commission on every unit sold."],
  },
  cs: {
    member: ["Doporuč KalkMate kamarádům", " — dostanou slevu 7&nbsp;% a ty provizi z každého prodaného kusu."],
    guest:  ["Založ si účet a doporuč KalkMate kamarádům", " — dostanou slevu 7&nbsp;% a ty provizi z každého prodaného kusu."],
  },
  sk: {
    member: ["Odporuč KalkMate kamarátom", " — dostanú zľavu 7&nbsp;% a ty províziu z každého predaného kusu."],
    guest:  ["Založ si účet a odporuč KalkMate kamarátom", " — dostanú zľavu 7&nbsp;% a ty províziu z každého predaného kusu."],
  },
  lt: {
    member: ["Rekomenduok KalkMate draugams", " — jie gaus 7&nbsp;% nuolaidą, o tu – komisinį atlygį už kiekvieną parduotą vienetą."],
    guest:  ["Susikurk paskyrą ir rekomenduok KalkMate draugams", " — jie gaus 7&nbsp;% nuolaidą, o tu – komisinį atlygį už kiekvieną parduotą vienetą."],
  },
  be: {
    member: ["Парай KalkMate сябрам", " — яны атрымаюць зніжку 7&nbsp;%, а ты — камісію з кожнай прададзенай штукі."],
    guest:  ["Стварі акаўнт і парай KalkMate сябрам", " — яны атрымаюць зніжку 7&nbsp;%, а ты — камісію з кожнай прададзенай штукі."],
  },
  es: {
    member: ["Recomienda KalkMate a tus amigos", ": tendrán un 7&nbsp;% de descuento y tú, una comisión por cada unidad vendida."],
    guest:  ["Crea una cuenta y recomienda KalkMate a tus amigos", ": tendrán un 7&nbsp;% de descuento y tú, una comisión por cada unidad vendida."],
  },
  pt: {
    member: ["Recomenda o KalkMate aos teus amigos", " — eles têm 7% de desconto e tu ganhas uma comissão por cada unidade vendida."],
    guest:  ["Cria uma conta e recomenda o KalkMate aos teus amigos", " — eles têm 7% de desconto e tu ganhas uma comissão por cada unidade vendida."],
  },
  fr: {
    member: ["Recommande KalkMate à tes amis", " : ils profitent de 7&nbsp;% de réduction, et toi d’une commission sur chaque unité vendue."],
    guest:  ["Crée un compte et recommande KalkMate à tes amis", " : ils profitent de 7&nbsp;% de réduction, et toi d’une commission sur chaque unité vendue."],
  },
  it: {
    member: ["Consiglia KalkMate ai tuoi amici", ": avranno il 7% di sconto e tu una commissione su ogni unità venduta."],
    guest:  ["Crea un account e consiglia KalkMate ai tuoi amici", ": avranno il 7% di sconto e tu una commissione su ogni unità venduta."],
  },
};

export const REFERRAL_URL_MEMBER = "https://kalkmate.pl/panel?tab=affiliate";
// Gosc: rejestracja z powrotem do zakladki polecen (signin pamieta callbackUrl)
export const REFERRAL_URL_GUEST = "https://kalkmate.pl/auth/signin?mode=register&callbackUrl=%2Fpanel%3Ftab%3Daffiliate";

export function referralNote(locale: EmailLocale, isGuest = false): string {
  const n = REFERRAL_NOTE[locale] ?? REFERRAL_NOTE.en;
  const [linkText, rest] = isGuest ? n.guest : n.member;
  const url = isGuest ? REFERRAL_URL_GUEST : REFERRAL_URL_MEMBER;
  return body(`<a href="${escHtml(url)}" style="color:${C.signal};text-decoration:underline;font-weight:600;">${linkText}</a>${rest}`);
}

export function purchaseConfirmationEmail(data: OrderData, locale: EmailLocale = "pl"): string {
  const headlines: Record<EmailLocale, [string, string]> = {
    pl: ["Dziękujemy za zakup.", "zakup"],
    de: ["Danke für deinen Kauf.", "Kauf"],
    en: ["Thanks for your purchase.", "purchase"],
    cs: ["Děkujeme za nákup.", "nákup"],
    sk: ["Ďakujeme za nákup.", "nákup"],
    lt: ["Ačiū už pirkinį.", "pirkinį"],
    be: ["Дзякуй за пакупку.", "пакупку"],
    es: ["Gracias por tu compra.", "compra"],
    pt: ["Obrigado pela tua compra.", "compra"],
    fr: ["Merci pour ton achat.", "achat"],
    it: ["Grazie per il tuo acquisto.", "acquisto"],
  };
  const leads: Record<EmailLocale, string> = {
    pl: `Cześć ${strongName(data.customerName)}, przyjęliśmy Twoje zamówienie. Poniżej szczegóły.`,
    de: `Hallo ${strongName(data.customerName)}, deine Bestellung wurde angenommen. Hier sind die Details.`,
    en: `Hi ${strongName(data.customerName)}, your order has been received. Here are the details.`,
    cs: `Ahoj ${strongName(data.customerName)}, tvou objednávku jsme přijali. Níže najdeš podrobnosti.`,
    sk: `Ahoj ${strongName(data.customerName)}, tvoju objednávku sme prijali. Nižšie nájdeš podrobnosti.`,
    lt: `Labas, ${strongName(data.customerName)}, tavo užsakymą gavome. Žemiau rasi išsamią informaciją.`,
    be: `Прывітанне, ${strongName(data.customerName)}! Мы прынялі твой заказ. Ніжэй — падрабязнасці.`,
    es: `Hola, ${strongName(data.customerName)}: hemos recibido tu pedido. Aquí tienes los detalles.`,
    pt: `Olá ${strongName(data.customerName)}, recebemos a tua encomenda. Seguem os detalhes.`,
    fr: `Bonjour ${strongName(data.customerName)}, nous avons bien reçu ta commande. Voici le détail.`,
    it: `Ciao ${strongName(data.customerName)}, abbiamo ricevuto il tuo ordine. Ecco i dettagli.`,
  };
  const bodies: Record<EmailLocale, string> = {
    pl: "Damy znać, gdy paczka zostanie wysłana. Status zamówienia sprawdzisz w panelu klienta.",
    de: "Wir benachrichtigen dich, sobald das Paket verschickt wird. Du kannst den Status in deinem Kundenkonto verfolgen.",
    en: "We'll let you know once the package is shipped. You can track the status in your account.",
    cs: "Jakmile balík odešleme, dáme ti vědět. Stav objednávky můžeš sledovat ve svém zákaznickém panelu.",
    sk: "Keď balík odošleme, dáme ti vedieť. Stav objednávky môžeš sledovať vo svojom zákazníckom paneli.",
    lt: "Kai siuntinį išsiųsime, pranešime. Užsakymo būseną gali sekti savo kliento skydelyje.",
    be: "Мы паведамім, калі пасылка будзе адпраўлена. Статус заказу можна сачыць у панэлі кліента.",
    es: "Te avisaremos cuando enviemos el paquete. Puedes seguir el estado del pedido en tu panel de cliente.",
    pt: "Avisamos-te quando a encomenda for enviada. Podes acompanhar o estado no teu painel de cliente.",
    fr: "Nous te préviendrons dès que le colis sera expédié. Tu peux suivre l’état de ta commande dans ton espace client.",
    it: "Ti avviseremo quando il pacco sarà spedito. Puoi seguire lo stato dell’ordine nel tuo pannello cliente.",
  };
  // Zakup jako gosc: brak panelu — zachecamy do zalozenia konta na ten sam e-mail
  // (zamowienie podepnie sie samo).
  const isGuest = data.hasAccount === false;
  const guestBodies: Record<EmailLocale, string> = {
    pl: "Damy znać mailem, gdy paczka zostanie wysłana — z numerem przesyłki. Żeby aktywować tokeny AI z kodu licencji w pudełku, załóż konto na ten sam adres e-mail — to zamówienie samo się do niego podepnie.",
    de: "Wir schicken dir eine E-Mail mit der Sendungsnummer, sobald das Paket verschickt wird. Um die KI-Tokens aus dem Lizenzcode in der Verpackung zu aktivieren, erstelle ein Konto mit derselben E-Mail-Adresse — diese Bestellung wird automatisch damit verknüpft.",
    en: "We'll email you when the package ships, with the tracking number. To activate the AI tokens from the license code in the box, create an account with this same email address — this order will be linked to it automatically.",
    cs: "Jakmile balík odešleme, pošleme ti e-mail s číslem zásilky. Pro aktivaci AI tokenů z licenčního kódu v krabičce si založ účet na stejnou e-mailovou adresu — tahle objednávka se k němu sama připojí.",
    sk: "Keď balík odošleme, pošleme ti e-mail s číslom zásielky. Na aktiváciu AI tokenov z licenčného kódu v krabičke si založ účet na rovnakú e-mailovú adresu — táto objednávka sa k nemu sama pripojí.",
    lt: "Kai siuntinį išsiųsime, atsiųsime el. laišką su siuntos numeriu. Kad aktyvuotum DI žetonus iš licencijos kodo dėžutėje, susikurk paskyrą tuo pačiu el. pašto adresu — šis užsakymas prie jos prisijungs automatiškai.",
    be: "Мы напішам табе на пошту, калі пасылка будзе адпраўлена, — з нумарам адпраўлення. Каб актываваць ШІ-токены з ліцэнзійнага кода ў каробцы, стварі акаўнт на гэты ж адрас e-mail — заказ аўтаматычна прывяжацца да яго.",
    es: "Te enviaremos un correo con el número de seguimiento cuando enviemos el paquete. Para activar los tokens de IA del código de licencia de la caja, crea una cuenta con este mismo correo: el pedido se vinculará a ella automáticamente.",
    pt: "Enviamos-te um e-mail com o número de seguimento quando a encomenda for enviada. Para ativar os tokens de IA do código de licença na caixa, cria uma conta com este mesmo e-mail — esta encomenda fica associada automaticamente.",
    fr: "Nous t’enverrons un e-mail avec le numéro de suivi dès que le colis sera expédié. Pour activer les tokens IA du code de licence dans la boîte, crée un compte avec cette même adresse e-mail : cette commande y sera rattachée automatiquement.",
    it: "Ti invieremo un’e-mail con il numero di tracciamento quando il pacco sarà spedito. Per attivare i token IA dal codice di licenza nella scatola, crea un account con questo stesso indirizzo e-mail: l’ordine verrà collegato automaticamente.",
  };
  const btnRegister: Record<EmailLocale, string> = {
    pl: "Załóż konto",
    de: "Konto erstellen",
    en: "Create account",
    cs: "Založit účet",
    sk: "Založiť účet",
    lt: "Sukurti paskyrą",
    be: "Стварыць акаўнт",
    es: "Crear cuenta",
    pt: "Criar conta",
    fr: "Créer un compte",
    it: "Crea account",
  };
  // Model tokenowy (2026-10): bez triala/subskrypcji — tokeny AI z licencji w pudelku.
  const licenseNote: Record<EmailLocale, string> = {
    pl: "W pudełku znajdziesz kod licencji — po aktywacji w panelu dostaniesz 2 mln tokenów AI na swoje konto. Tokeny nie wygasają; kolejne możesz dokupić w panelu.",
    de: "In der Verpackung findest du einen Lizenzcode — nach der Aktivierung im Kundenkonto erhältst du 2 Mio. KI-Tokens. Die Tokens verfallen nicht; weitere kannst du im Kundenkonto nachkaufen.",
    en: "Inside the box you'll find a license code — activate it in your account panel to get 2 million AI tokens. Tokens never expire; you can top up more in the panel.",
    cs: "V krabičce najdeš licenční kód — po aktivaci v panelu získáš na svůj účet 2 mil. AI tokenů. Tokeny nevyprší; další si můžeš dokoupit v panelu.",
    sk: "V krabičke nájdeš licenčný kód — po aktivácii v paneli získaš na svoj účet 2 mil. AI tokenov. Tokeny nevypršia; ďalšie si môžeš dokúpiť v paneli.",
    lt: "Dėžutėje rasi licencijos kodą — aktyvavus jį skydelyje, į savo paskyrą gausi 2 mln. DI žetonų. Žetonai nenustoja galioti; daugiau gali nusipirkti skydelyje.",
    be: "У каробцы ты знойдзеш ліцэнзійны код — пасля актывацыі ў панэлі атрымаеш на акаўнт 2 млн ШІ-токенаў. Токены не згараюць; дадатковыя можна дакупіць у панэлі.",
    es: "Dentro de la caja encontrarás un código de licencia: actívalo en tu panel y recibirás 2 millones de tokens de IA. Los tokens no caducan; puedes comprar más en el panel.",
    pt: "Dentro da caixa vais encontrar um código de licença — ativa-o no painel e recebes 2 milhões de tokens de IA. Os tokens não expiram; podes comprar mais no painel.",
    fr: "Dans la boîte, tu trouveras un code de licence : active-le dans ton espace client pour recevoir 2 millions de tokens IA. Les tokens n’expirent pas ; tu peux en racheter dans ton espace.",
    it: "Nella scatola trovi un codice di licenza: attivalo nel pannello e riceverai 2 milioni di token IA. I token non scadono; puoi acquistarne altri nel pannello.",
  };
  const eyebrows: Record<EmailLocale, string> = {
    pl: "Zamówienie · Potwierdzenie",
    de: "Bestellung · Bestätigung",
    en: "Order · Confirmation",
    cs: "Objednávka · Potvrzení",
    sk: "Objednávka · Potvrdenie",
    lt: "Užsakymas · Patvirtinimas",
    be: "Заказ · Пацвярджэнне",
    es: "Pedido · Confirmación",
    pt: "Encomenda · Confirmação",
    fr: "Commande · Confirmation",
    it: "Ordine · Conferma",
  };
  const [hl, hlAccent] = headlines[locale];

  // Wiele sztuk: "KalkMate v3.0 × 3" + lista imion na etykietach (kod AI
  // zamaskowany — nie wysylamy sekretu mailem).
  const qty = Number.isInteger(data.quantity) && (data.quantity as number) > 1 ? (data.quantity as number) : 1;
  const productHtml = strongItem(data.product) + (qty > 1 ? ` <strong style="color:${C.signal};font-family:${FONT_MONO};">&times;&nbsp;${qty}</strong>` : "");
  const labelsTitle: Record<EmailLocale, string> = { pl: "Etykiety", de: "Etiketten", en: "Labels", cs: "Štítky", sk: "Štítky", lt: "Etiketės", be: "Этыкеткі", es: "Etiquetas", pt: "Etiquetas", fr: "Étiquettes", it: "Etichette" };
  const codeWord: Record<EmailLocale, string> = { pl: "kod AI", de: "KI-Code", en: "AI code", cs: "AI kód", sk: "AI kód", lt: "DI kodas", be: "ШІ-код", es: "código IA", pt: "código IA", fr: "code IA", it: "codice IA" };
  const names = (data.unitNames || []).map((n) => String(n ?? "").trim()).filter(Boolean);
  const labelsRow = names.length
    ? infoRow(labelsTitle[locale], names.map((n, i) =>
        `<div style="font-size:13px;color:${C.paper};line-height:1.6;">${names.length > 1 ? `${i + 1}. ` : ""}${escHtml(n)} <span style="color:${C.paperDim};font-family:${FONT_MONO};font-size:11px;">· ${codeWord[locale]} ••••</span></div>`,
      ).join(""))
    : "";

  const inner = `
    ${eyebrowBlock(eyebrows[locale])}
    ${headline(hl, hlAccent)}
    ${lead(leads[locale])}

    ${infoTable([
      infoRow(t(locale, "rowProduct"), productHtml),
      labelsRow,
      infoRow(t(locale, "rowAmount"),  `<strong style="color:${C.signal};font-family:${FONT_MONO};font-size:15px;">${escHtml(formatMoney(data.amount, data.currency, locale))}</strong>`),
      ...(data.pickupPoint
        ? [infoRow(t(locale, "rowLocker"),  escHtml(data.pickupPoint)),
           infoRow(t(locale, "rowAddress"), `<span style="font-size:13px;color:${C.paperSub};">${escHtml(data.pickupPointAddress)}</span>`)]
        : data.deliveryAddress
          ? [infoRow(t(locale, "rowDelivery"), `<span style="font-size:13px;color:${C.paperSub};">${escHtml(data.deliveryAddress)}</span>`)]
          : []),
      infoRow(t(locale, "rowStatus"),  statusBadge(t(locale, "badgePaid"))),
    ].join(""))}

    ${body(isGuest ? guestBodies[locale] : bodies[locale])}
    ${body(licenseNote[locale])}
    ${isGuest
      ? ctaButton(btnRegister[locale], "https://kalkmate.pl/auth/signin?mode=register")
      : ctaButton(t(locale, "btnPanel"), "https://kalkmate.pl/panel")}
    ${referralNote(locale, isGuest)}

    <p style="margin:24px 0 0 0;font-family:${FONT_MONO};font-size:10px;letter-spacing:0.15em;color:${C.paperDim};text-transform:uppercase;text-align:center;">${t(locale, "labelOrderId")} <span style="color:${C.paper};font-weight:600;">${escHtml(data.orderId)}</span></p>
  `;
  return shell(inner, locale);
}
