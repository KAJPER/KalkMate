// Tresci maili onboardingu (lib/mailing/flows/onboarding.ts):
//   - onboarding-delivered  (serwisowy) — pierwsze kroki po dostawie
//   - onboarding-tips-7d    (serwisowy) — 5 trikow tydzien po dostawie
//   - low-ai-tokens         (serwisowy; akapit z oferta TYLKO przy zgodzie marketingowej)
//   - rental-to-purchase    (marketing) — kup na wlasnosc z odliczeniem czynszu
// Jezyki: PL, EN, DE; pozostale -> EN. Body w mini-markdownie flowEmail()
// (pusta linia = akapit, "## " srodtytul, "- " lista, **bold**, [tekst](https://...)).
// Fakty o obsludze zgodne z /pomoc (components/pomoc/dict/*) i CLAUDE.md.

import type { EmailLocale } from "./locale";
import type { FlowEmailContent } from "./flows";

export type OnbLang = "pl" | "en" | "de";

export function onbLang(locale: EmailLocale): OnbLang {
  return locale === "pl" || locale === "de" ? locale : "en";
}

/** Strona pomocy w jezyku maila (PL bez prefiksu). */
export function helpUrl(locale: EmailLocale): string {
  const l = onbLang(locale);
  return l === "pl" ? "https://kalkmate.pl/pomoc" : `https://kalkmate.pl/${l}/pomoc`;
}

export const PANEL_AI_URL = "https://kalkmate.pl/panel/ai";
export const SHOP_URL = "https://kalkmate.pl/koszyk";
const CONTACT = "kontakt@kalkmate.pl";

export type OnbMail = Omit<FlowEmailContent, "locale" | "unsubscribeUrl"> & { subject: string };

const firstName = (name: string | null | undefined): string => {
  const n = String(name || "").trim().split(/\s+/)[0] || "";
  return n.length > 40 ? "" : n;
};

function hello(l: OnbLang, name: string | null | undefined): string {
  const n = firstName(name);
  if (l === "pl") return n ? `Cześć ${n},` : "Cześć,";
  if (l === "de") return n ? `Hallo ${n},` : "Hallo,";
  return n ? `Hi ${n},` : "Hi,";
}

function fmtDate(iso: string, l: OnbLang): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString(l === "pl" ? "pl-PL" : l === "de" ? "de-DE" : "en-GB", {
    day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Warsaw",
  });
}

function fmtPln(grosze: number): string {
  return `${(grosze / 100).toFixed(grosze % 100 ? 2 : 0).replace(".", ",")} zł`;
}

function fmtTokens(n: number, l: OnbLang): string {
  return Math.max(0, Math.round(n)).toLocaleString(l === "pl" ? "pl-PL" : l === "de" ? "de-DE" : "en-GB");
}

// ===========================================================================
// 1. Pierwsze kroki (po dostawie)
// ===========================================================================

export function deliveredMail(locale: EmailLocale, d: { name: string | null; orderNumber: string }): OnbMail {
  const l = onbLang(locale);
  const help = helpUrl(locale);
  if (l === "pl") {
    return {
      subject: "Pierwsze kroki z KalkMate",
      preheader: "Włączenie, Wi-Fi, kod AI i jak zrobić dobre zdjęcie zadania.",
      eyebrow: `Zamówienie ${d.orderNumber}`,
      title: "Twój KalkMate dotarł — zaczynamy",
      body: `${hello(l, d.name)}

paczka z kalkulatorem jest już u Ciebie. Poniżej najważniejsze rzeczy na pierwsze 10 minut.

## 1. Włączenie
Przesuń suwak „F 5/4 CUT” nad klawiszem MC w prawo. Po ok. 2 sekundach zobaczysz ekran powitalny, a potem zwykły ekran kalkulatora. Jeśli ekran zostaje czarny, naładuj kalkulator przez 30 minut: gniazdo USB-C jest pod tylną obudową (odkręć 2 śrubki u góry z tyłu i podważ ją od góry).

## 2. Wi-Fi i konto
- Ustawienia → WiFi i konto → Sieć WiFi → wybierz sieć i wpisz hasło (kalkulator obsługuje sieci 2,4 GHz).
- Załóż konto na kalkmate.pl i sparuj kalkulator: Ustawienia → WiFi i konto → Device ID + QR, potem potwierdź w panelu.

## 3. Kod AI
W trybie kalkulatora wpisz 4 cyfry kodu AI (fabrycznie **1111**) bez żadnego działania między cyframi — otworzy się menu AI. Kod zmienisz w Ustawieniach.

## 4. Dobre zdjęcie zadania
- Równe, jasne światło, bez cienia ręki na kartce.
- Trzymaj kalkulator równolegle do kartki, tak żeby zadanie wypełniało większość podglądu.
- Jedno zadanie na zdjęcie. Poczekaj, aż wskaźnik ostrości po prawej się ustabilizuje, i wciśnij **5 (OK)**.

## 5. Zapomniany kod AI
Na ekranie kalkulatora „0" przytrzymaj **C/CE przez 5 sekund** → **OK** = reset fabryczny (usuwa z urządzenia Wi-Fi, kod AI, historię i odpina je od konta; notatki i sprawdziany zostają na koncie). C/CE anuluje.

Pełna instrukcja, wideo i rozwiązywanie problemów: [kalkmate.pl/pomoc](${help}). Masz pytanie? Napisz na ${CONTACT}.`,
      ctaText: "Otwórz instrukcję",
      ctaUrl: help,
      footerNote: `Wiadomość serwisowa dotycząca zamówienia ${d.orderNumber}.`,
    };
  }
  if (l === "de") {
    return {
      subject: "Erste Schritte mit KalkMate",
      preheader: "Einschalten, WLAN, KI-Code und wie Sie eine Aufgabe gut fotografieren.",
      eyebrow: `Bestellung ${d.orderNumber}`,
      title: "Ihr KalkMate ist da — los geht's",
      body: `${hello(l, d.name)}

Ihr Paket mit dem Rechner ist angekommen. Hier das Wichtigste für die ersten 10 Minuten.

## 1. Einschalten
Schieben Sie den Schalter „F 5/4 CUT“ über der Taste MC nach rechts. Nach ca. 2 Sekunden erscheint der Startbildschirm, danach der normale Rechner. Bleibt das Display schwarz, laden Sie das Gerät 30 Minuten: Der USB-C-Anschluss liegt unter dem hinteren Gehäuse (2 Schrauben oben auf der Rückseite lösen und das Gehäuse von oben anheben).

## 2. WLAN und Konto
- Einstellungen → WLAN und Konto → WLAN-Netz → Netz wählen und Passwort eingeben (unterstützt werden 2,4-GHz-Netze).
- Legen Sie ein Konto auf kalkmate.pl an und koppeln Sie den Rechner: Einstellungen → WLAN und Konto → Device ID + QR, dann im Kundenbereich bestätigen.

## 3. KI-Code
Geben Sie im Rechnermodus die 4 Ziffern des KI-Codes ein (ab Werk **1111**), ohne Rechenoperation dazwischen — das KI-Menü öffnet sich. Den Code ändern Sie in den Einstellungen.

## 4. Ein gutes Foto der Aufgabe
- Gleichmäßiges, helles Licht, kein Handschatten auf dem Blatt.
- Rechner parallel zum Blatt halten, sodass die Aufgabe den Großteil der Vorschau füllt.
- Eine Aufgabe pro Foto. Warten, bis sich die Schärfeanzeige rechts stabilisiert, dann **5 (OK)** drücken.

## 5. KI-Code vergessen?
Auf dem Rechnerbildschirm „0" **C/CE 5 Sekunden** gedrückt halten → **OK** = Werksreset (löscht WLAN, KI-Code und Verlauf vom Gerät und trennt es vom Konto; Notizen und Tests bleiben im Konto). C/CE bricht ab.

Vollständige Anleitung, Video und Fehlerbehebung: [kalkmate.pl/de/pomoc](${help}). Fragen? Schreiben Sie an ${CONTACT}.`,
      ctaText: "Anleitung öffnen",
      ctaUrl: help,
      footerNote: `Servicenachricht zu Ihrer Bestellung ${d.orderNumber}.`,
    };
  }
  return {
    subject: "Getting started with KalkMate",
    preheader: "Power on, Wi-Fi, AI code and how to take a good photo of a problem.",
    eyebrow: `Order ${d.orderNumber}`,
    title: "Your KalkMate has arrived — let's start",
    body: `${hello(l, d.name)}

your calculator has been delivered. Here is what you need for the first 10 minutes.

## 1. Power on
Slide the “F 5/4 CUT” switch above the MC key to the right. After about 2 seconds you will see the welcome screen and then the regular calculator. If the screen stays black, charge it for 30 minutes: the USB-C port is under the back cover (remove the 2 screws at the top of the back and lift the cover from the top).

## 2. Wi-Fi and account
- Settings → WiFi & account → WiFi network → pick your network and enter the password (2.4 GHz networks are supported).
- Create an account at kalkmate.pl and pair the calculator: Settings → WiFi & account → Device ID + QR, then confirm in your dashboard.

## 3. AI code
In calculator mode type the 4 digits of your AI code (factory default **1111**) with no operation in between — the AI menu opens. You can change the code in Settings.

## 4. A good photo of the problem
- Even, bright light and no hand shadow on the page.
- Hold the calculator parallel to the page so the problem fills most of the preview.
- One problem per photo. Wait until the focus indicator on the right settles, then press **5 (OK)**.

## 5. Forgot your AI code?
On the calculator's "0" screen hold **C/CE for 5 seconds** → **OK** = factory reset (clears Wi-Fi, AI code and history from the device and unpairs it from your account; notes and tests stay in your account). C/CE cancels.

Full manual, video and troubleshooting: [kalkmate.pl/en/pomoc](${help}). Questions? Write to ${CONTACT}.`,
    ctaText: "Open the manual",
    ctaUrl: help,
    footerNote: `Service message about your order ${d.orderNumber}.`,
  };
}

// ===========================================================================
// 2. Triki po 7 dniach
// ===========================================================================

export function tipsMail(locale: EmailLocale, d: { name: string | null; orderNumber: string }): OnbMail {
  const l = onbLang(locale);
  const help = helpUrl(locale);
  if (l === "pl") {
    return {
      subject: "5 rzeczy, które warto wiedzieć o KalkMate",
      preheader: "Tryb offline, historia, notatki, aktualizacje i kontakt.",
      eyebrow: "Tydzień z KalkMate",
      title: "5 trików na co dzień",
      body: `${hello(l, d.name)}

minął tydzień, odkąd KalkMate jest u Ciebie. Oto pięć rzeczy, o których łatwo nie wiedzieć.

## 1. Kalkulator działa bez internetu
Zwykłe obliczenia, historia i notatki działają offline. Wi-Fi jest potrzebne tylko do AI, synchronizacji i aktualizacji — wyłączone oszczędza baterię.

## 2. Historia rozwiązań
Menu AI → **Historia**: każda odpowiedź zapisuje się automatycznie i jest dostępna bez internetu. Strzałka w prawo otwiera edycję pytania i ponowne wysłanie do AI.

## 3. Notatki i sprawdziany
Dodaj je w [panelu](https://kalkmate.pl/panel) (zakładka Notatki / Sprawdziany), a na kalkulatorze: Menu → Notatki → strzałka w dół (sync). Mieści się do 50 notatek i 50 sprawdzianów do czytania offline.

## 4. Aktualizacje OTA
Ustawienia → System → Aktualizacja. Aktualizacje są darmowe i trwają ok. minuty — nie wyłączaj kalkulatora w trakcie.

## 5. Coś nie działa? Daj znać
Napisz na ${CONTACT} albo przez formularz na [kalkmate.pl/pomoc](${help}). Podaj Device ID (Ustawienia → WiFi i konto) i wersję firmware — szybciej pomożemy.`,
      ctaText: "Otwórz panel",
      ctaUrl: "https://kalkmate.pl/panel",
      footerNote: `Wiadomość serwisowa dotycząca zamówienia ${d.orderNumber}.`,
    };
  }
  if (l === "de") {
    return {
      subject: "5 Dinge, die Sie über KalkMate wissen sollten",
      preheader: "Offline-Modus, Verlauf, Notizen, Updates und Kontakt.",
      eyebrow: "Eine Woche mit KalkMate",
      title: "5 Tipps für den Alltag",
      body: `${hello(l, d.name)}

seit einer Woche haben Sie Ihren KalkMate. Hier fünf Dinge, die man leicht übersieht.

## 1. Der Rechner funktioniert ohne Internet
Normale Berechnungen, Verlauf und Notizen funktionieren offline. WLAN wird nur für KI, Synchronisierung und Updates benötigt — ausgeschaltet spart es Akku.

## 2. Verlauf der Lösungen
KI-Menü → **Verlauf**: jede Antwort wird automatisch gespeichert und ist offline verfügbar. Pfeil nach rechts öffnet die Frage zum Bearbeiten und erneuten Senden.

## 3. Notizen und Tests
Im [Kundenbereich](https://kalkmate.pl/panel) (Reiter Notizen / Tests) anlegen, dann am Rechner: Menü → Notizen → Pfeil nach unten (Sync). Bis zu 50 Notizen und 50 Tests offline lesbar.

## 4. OTA-Updates
Einstellungen → System → Update. Updates sind kostenlos und dauern ca. eine Minute — Rechner währenddessen nicht ausschalten.

## 5. Etwas funktioniert nicht? Melden Sie sich
Schreiben Sie an ${CONTACT} oder über das Formular auf [kalkmate.pl/de/pomoc](${help}). Mit Device ID (Einstellungen → WLAN und Konto) und Firmware-Version helfen wir schneller.`,
      ctaText: "Kundenbereich öffnen",
      ctaUrl: "https://kalkmate.pl/panel",
      footerNote: `Servicenachricht zu Ihrer Bestellung ${d.orderNumber}.`,
    };
  }
  return {
    subject: "5 things worth knowing about KalkMate",
    preheader: "Offline mode, history, notes, updates and support.",
    eyebrow: "One week with KalkMate",
    title: "5 everyday tips",
    body: `${hello(l, d.name)}

it's been a week since your KalkMate arrived. Here are five things that are easy to miss.

## 1. The calculator works without internet
Regular calculations, history and notes work offline. Wi-Fi is only needed for AI, sync and updates — turning it off saves battery.

## 2. Solution history
AI menu → **History**: every answer is saved automatically and available offline. The right arrow lets you edit the question and send it to the AI again.

## 3. Notes and tests
Add them in your [dashboard](https://kalkmate.pl/panel) (Notes / Tests tab), then on the calculator: Menu → Notes → down arrow (sync). Up to 50 notes and 50 tests can be read offline.

## 4. OTA updates
Settings → System → Update. Updates are free and take about a minute — don't switch the calculator off while updating.

## 5. Something not working? Tell us
Write to ${CONTACT} or use the form at [kalkmate.pl/en/pomoc](${help}). Include your Device ID (Settings → WiFi & account) and firmware version so we can help faster.`,
    ctaText: "Open dashboard",
    ctaUrl: "https://kalkmate.pl/panel",
    footerNote: `Service message about your order ${d.orderNumber}.`,
  };
}

// ===========================================================================
// 3. Niskie saldo tokenow AI
// ===========================================================================

export interface LowTokensData {
  name: string | null;
  balance: number;
  minForAi: number;
  packs: { tokens: number; priceGrosze: number; popular?: boolean }[];
  // Akapit z oferta — TYLKO gdy odbiorca ma aktywna zgode marketingowa.
  withOffer: boolean;
}

function bestPack(packs: LowTokensData["packs"]) {
  if (!packs.length) return null;
  const perM = (p: LowTokensData["packs"][number]) => p.priceGrosze / (p.tokens / 1_000_000);
  const base = packs.reduce((a, b) => (a.tokens <= b.tokens ? a : b));
  const pick = packs.find((p) => p.popular) ?? packs.reduce((a, b) => (perM(a) <= perM(b) ? a : b));
  const save = Math.round((1 - perM(pick) / perM(base)) * 100);
  return save > 0 && pick !== base ? { pick, perMGrosze: Math.round(perM(pick)), baseGrosze: Math.round(perM(base)), save } : null;
}

export function lowTokensMail(locale: EmailLocale, d: LowTokensData): OnbMail {
  const l = onbLang(locale);
  const bal = fmtTokens(d.balance, l);
  const min = fmtTokens(d.minForAi, l);
  const packList = d.packs.map((p) => `- ${fmtTokens(p.tokens, l)}`).join("\n");
  const best = d.withOffer ? bestPack(d.packs) : null;
  if (l === "pl") {
    const offer = best
      ? `\n\n## Najkorzystniejsza paczka\nPaczka ${fmtTokens(best.pick.tokens, l)} tokenów wychodzi ${fmtPln(best.perMGrosze)} za 1 mln zamiast ${fmtPln(best.baseGrosze)} — ok. ${best.save}% taniej niż najmniejsza.`
      : "";
    return {
      subject: "Kończą się tokeny AI na Twoim koncie KalkMate",
      preheader: `Zostało ok. ${bal} tokenów. Sprawdź, jak doładować konto.`,
      eyebrow: "Saldo AI",
      title: "Kończą się tokeny AI",
      body: `${hello(l, d.name)}

na Twoim koncie KalkMate zostało ok. **${bal} tokenów AI**. Gdy saldo spadnie poniżej ${min}, kalkulator i czat w panelu przestaną rozwiązywać zadania, dopóki nie doładujesz konta. Zwykły kalkulator, historia i notatki działają dalej.

## Jak doładować
- Zaloguj się na kalkmate.pl → panel → zakładka **AI** → Kup tokeny.
- Tokeny pojawią się na koncie zaraz po zaksięgowaniu płatności — na kalkulatorze nic nie trzeba zmieniać.

Dostępne paczki (ceny w panelu):
${packList}${offer}`,
      ctaText: "Doładuj tokeny",
      ctaUrl: PANEL_AI_URL,
      footerNote: "Wiadomość serwisowa o saldzie Twojego konta KalkMate (wysyłamy ją najwyżej raz na 30 dni).",
    };
  }
  if (l === "de") {
    const offer = best
      ? `\n\n## Das günstigste Paket\nMit dem Paket ${fmtTokens(best.pick.tokens, l)} Tokens zahlen Sie ca. ${best.save}% weniger pro Million Tokens als beim kleinsten Paket.`
      : "";
    return {
      subject: "Ihre KI-Tokens bei KalkMate gehen zur Neige",
      preheader: `Noch ca. ${bal} Tokens. So laden Sie Ihr Konto auf.`,
      eyebrow: "KI-Guthaben",
      title: "Ihre KI-Tokens gehen zur Neige",
      body: `${hello(l, d.name)}

auf Ihrem KalkMate-Konto sind noch ca. **${bal} KI-Tokens**. Fällt das Guthaben unter ${min}, lösen Rechner und Chat keine Aufgaben mehr, bis Sie aufladen. Normaler Rechner, Verlauf und Notizen funktionieren weiter.

## So laden Sie auf
- Auf kalkmate.pl anmelden → Kundenbereich → Reiter **KI** → Tokens kaufen.
- Die Tokens sind direkt nach Zahlungseingang verfügbar — am Rechner müssen Sie nichts ändern.

Verfügbare Pakete (Preise im Kundenbereich):
${packList}${offer}`,
      ctaText: "Tokens aufladen",
      ctaUrl: PANEL_AI_URL,
      footerNote: "Servicenachricht zum Guthaben Ihres KalkMate-Kontos (höchstens einmal in 30 Tagen).",
    };
  }
  const offer = best
    ? `\n\n## Best-value pack\nThe ${fmtTokens(best.pick.tokens, l)} token pack costs about ${best.save}% less per million tokens than the smallest pack.`
    : "";
  return {
    subject: "Your KalkMate AI tokens are running low",
    preheader: `About ${bal} tokens left. Here's how to top up.`,
    eyebrow: "AI balance",
    title: "Your AI tokens are running low",
    body: `${hello(l, d.name)}

your KalkMate account has about **${bal} AI tokens** left. Once the balance drops below ${min}, the calculator and the dashboard chat stop solving problems until you top up. The regular calculator, history and notes keep working.

## How to top up
- Sign in at kalkmate.pl → dashboard → **AI** tab → Buy tokens.
- Tokens are added as soon as the payment is confirmed — nothing to change on the calculator.

Available packs (prices in your dashboard):
${packList}${offer}`,
    ctaText: "Top up tokens",
    ctaUrl: PANEL_AI_URL,
    footerNote: "Service message about your KalkMate account balance (sent at most once every 30 days).",
  };
}

// ===========================================================================
// 4. Wypozyczenie -> zakup (marketing)
// ===========================================================================

export interface RentalBuyData {
  name: string | null;
  rentalNumber: string;
  endAt: string;          // ISO
  priceGrosze: number;    // cena nowego kalkulatora
  creditGrosze: number;   // odliczenie (zaplacony czynsz, max 50% ceny)
  code: string;
  codeExpiresAt: string;  // ISO
  email: string;
}

export function rentalBuyMail(locale: EmailLocale, d: RentalBuyData): OnbMail {
  const l = onbLang(locale);
  const end = fmtDate(d.endAt, l);
  const exp = fmtDate(d.codeExpiresAt, l);
  const price = fmtPln(d.priceGrosze);
  const credit = fmtPln(d.creditGrosze);
  const final = fmtPln(Math.max(0, d.priceGrosze - d.creditGrosze));
  if (l === "pl") {
    return {
      subject: "Zostań przy KalkMate — czynsz odejmiemy od ceny",
      preheader: `Twój najem kończy się ${end}. Kup własny KalkMate taniej o ${credit}.`,
      eyebrow: `Najem ${d.rentalNumber}`,
      title: "Zostań przy KalkMate",
      body: `${hello(l, d.name)}

Twój najem kończy się **${end}**. Jeśli KalkMate się sprawdził, możesz mieć własny — a zapłacony czynsz odejmiemy od ceny.

- Cena kalkulatora: ${price}
- Odliczenie za czynsz: −${credit}
- **Zapłacisz: ${final}** (+ dostawa)

Zamów w sklepie z kodem poniżej. Wypożyczony egzemplarz odeślij jak zwykle, zgodnie z instrukcją zwrotu (kaucja wraca bez zmian). Konto, notatki, sprawdziany i saldo tokenów zostają — wystarczy sparować nowy kalkulator.`,
      code: {
        code: d.code,
        label: `Twój kod — ${credit} zniżki`,
        note: `Ważny do ${exp}, jednorazowy, tylko dla zamówienia na adres ${d.email}.`,
      },
      ctaText: "Kup KalkMate",
      ctaUrl: SHOP_URL,
      footerNote: "Dostajesz tę wiadomość, bo wyraziłeś(-aś) zgodę na informacje handlowe KalkMate.",
    };
  }
  if (l === "de") {
    return {
      subject: "Bleiben Sie bei KalkMate — wir rechnen die Miete an",
      preheader: `Ihre Miete endet am ${end}. Eigenen KalkMate ${credit} günstiger kaufen.`,
      eyebrow: `Miete ${d.rentalNumber}`,
      title: "Bleiben Sie bei KalkMate",
      body: `${hello(l, d.name)}

Ihre Miete endet am **${end}**. Wenn KalkMate Ihnen hilft, können Sie einen eigenen haben — die bezahlte Miete ziehen wir vom Preis ab.

- Preis des Rechners: ${price}
- Anrechnung der Miete: −${credit}
- **Sie zahlen: ${final}** (+ Versand)

Bestellen Sie im Shop mit dem Code unten. Das Mietgerät senden Sie wie gewohnt gemäß Rücksendeanleitung zurück (die Kaution wird unverändert erstattet). Konto, Notizen, Tests und Token-Guthaben bleiben erhalten — einfach den neuen Rechner koppeln.`,
      code: {
        code: d.code,
        label: `Ihr Code — ${credit} Rabatt`,
        note: `Gültig bis ${exp}, einmalig, nur für Bestellungen an ${d.email}.`,
      },
      ctaText: "KalkMate kaufen",
      ctaUrl: SHOP_URL,
      footerNote: "Sie erhalten diese Nachricht, weil Sie Werbe-E-Mails von KalkMate zugestimmt haben.",
    };
  }
  return {
    subject: "Keep your KalkMate — we'll deduct the rent",
    preheader: `Your rental ends on ${end}. Get your own KalkMate ${credit} cheaper.`,
    eyebrow: `Rental ${d.rentalNumber}`,
    title: "Stay with KalkMate",
    body: `${hello(l, d.name)}

your rental ends on **${end}**. If KalkMate has helped you, you can have your own — and we'll deduct the rent you paid from the price.

- Calculator price: ${price}
- Rent credit: −${credit}
- **You pay: ${final}** (+ shipping)

Order in the shop with the code below. Return the rented unit as usual, following the return instructions (your deposit is refunded as normal). Your account, notes, tests and token balance stay — just pair the new calculator.`,
    code: {
      code: d.code,
      label: `Your code — ${credit} off`,
      note: `Valid until ${exp}, single use, only for orders placed with ${d.email}.`,
    },
    ctaText: "Buy KalkMate",
    ctaUrl: SHOP_URL,
    footerNote: "You're receiving this because you agreed to receive marketing emails from KalkMate.",
  };
}
