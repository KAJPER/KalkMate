import { type Locale, SITE_URL, localeHomeUrl } from "@/lib/i18n";
import { faqs } from "@/lib/content/faq";
import { reviews, aggregateRating } from "@/lib/content/reviews";
import type { VerifiedRating } from "@/lib/reviews";

const productName: Record<Locale, string> = {
  pl: "KalkMate — Kalkulator AI",
  en: "KalkMate — AI Calculator",
  de: "KalkMate — KI-Taschenrechner",
  cs: "KalkMate — AI kalkulačka",
  sk: "KalkMate — AI kalkulačka",
  lt: "KalkMate — DI skaičiuotuvas",
  be: "KalkMate — ШІ-калькулятар",
  es: "KalkMate — Calculadora con IA",
  pt: "KalkMate — Calculadora com IA",
  fr: "KalkMate — Calculatrice IA",
  it: "KalkMate — Calcolatrice con IA",
};

const productDescription: Record<Locale, string> = {
  pl: "Kalkulator z wbudowaną kamerą i AI do nauki — przygotowanie do matury z matematyki, fizyki, chemii i biologii. Zrób zdjęcie zadania z podręcznika lub zbioru zadań, a pełne rozwiązanie krok po kroku pojawi się na ekranie OLED 256×64. Bez telefonu i rozpraszaczy.",
  en: "AI calculator with a built-in camera for studying — photograph a math, physics, chemistry or biology problem from your textbook or workbook and the full step-by-step solution appears on the 256×64 OLED screen. Learn without a phone or distractions.",
  de: "KI-Taschenrechner mit eingebauter Kamera zum Lernen. Fotografiere eine Aufgabe aus Mathematik, Physik, Chemie oder Biologie aus Schulbuch oder Arbeitsheft — die vollständige Schritt-für-Schritt-Lösung erscheint auf dem 256×64 OLED-Display. Lernen ohne Handy und Ablenkung.",
  cs: "AI kalkulačka s vestavěnou kamerou pro učení. Vyfoť úlohu z matematiky, fyziky, chemie nebo biologie z učebnice či sbírky — kompletní řešení krok za krokem se zobrazí na OLED displeji 256×64. Učení bez telefonu a rozptylování.",
  sk: "AI kalkulačka so vstavanou kamerou na učenie. Odfoť úlohu z matematiky, fyziky, chémie alebo biológie z učebnice či zbierky — kompletné riešenie krok za krokom sa zobrazí na OLED displeji 256×64. Učenie bez telefónu a rozptyľovania.",
  lt: "Dirbtinio intelekto skaičiuotuvas su įmontuota kamera mokymuisi. Nufotografuok matematikos, fizikos, chemijos ar biologijos užduotį iš vadovėlio ar uždavinyno — visas sprendimas žingsnis po žingsnio atsiras 256×64 OLED ekrane. Mokymasis be telefono ir blaškymosi.",
  be: "ШІ-калькулятар з убудаванай камерай для вучобы. Сфатаграфуй задачу па матэматыцы, фізіцы, хіміі ці біялогіі з падручніка або зборніка — поўнае рашэнне крок за крокам з’явіцца на OLED-экране 256×64. Вучоба без тэлефона і адцягненняў.",
  es: "Calculadora con IA y cámara integrada para estudiar. Fotografía un problema de matemáticas, física, química o biología del libro o del cuaderno de ejercicios y la solución completa paso a paso aparece en la pantalla OLED de 256×64. Estudia sin móvil ni distracciones.",
  pt: "Calculadora com IA e câmara integrada para estudar. Fotografa um exercício de matemática, física, química ou biologia do manual ou do caderno de exercícios e a resolução completa passo a passo aparece no ecrã OLED de 256×64. Estuda sem telemóvel nem distrações.",
  fr: "Calculatrice IA avec caméra intégrée pour réviser. Photographie un exercice de maths, physique, chimie ou biologie tiré de ton manuel ou de ton cahier d’exercices : la solution complète, étape par étape, s’affiche sur l’écran OLED 256×64. Réviser sans téléphone ni distractions.",
  it: "Calcolatrice con IA e fotocamera integrata per studiare. Fotografa un esercizio di matematica, fisica, chimica o biologia dal libro o dall’eserciziario e la soluzione completa passo dopo passo compare sul display OLED 256×64. Studia senza telefono né distrazioni.",
};

// Wysylka do danych strukturalnych — te same stawki co w koszyku
// (components/BuyNow.tsx: PL 0 zl InPost, UE 20 EUR, reszta swiata 35 EUR).
// Czas obslugi = regulamin §4 / FAQ "Kiedy dostane zamowienie?": standardowo
// 1–2 tygodnie od zaksiegowania platnosci, maksymalnie 4 tygodnie
// (5–20 dni roboczych, pn–pt). Transit PL 1–2 dni robocze (FAQ).
const EU_NON_PL = ["AT","BE","BG","HR","CY","CZ","DK","EE","FI","FR","DE","GR","HU","IE","IT","LV","LT","LU","MT","NL","PT","RO","SK","SI","ES","SE"];
const WORLD_MAIN = ["GB","US","CA","AU","CH","NO","IL"];

const BUSINESS_DAYS = {
  "@type": "OpeningHoursSpecification",
  dayOfWeek: [
    "https://schema.org/Monday",
    "https://schema.org/Tuesday",
    "https://schema.org/Wednesday",
    "https://schema.org/Thursday",
    "https://schema.org/Friday",
  ],
};

function shippingDetails(currency: "PLN" | "EUR", rate: string, countries: string[], transit: [number, number]) {
  return {
    "@type": "OfferShippingDetails",
    shippingRate: { "@type": "MonetaryAmount", value: rate, currency },
    shippingDestination: { "@type": "DefinedRegion", addressCountry: countries },
    deliveryTime: {
      "@type": "ShippingDeliveryTime",
      businessDays: BUSINESS_DAYS,
      handlingTime: { "@type": "QuantitativeValue", minValue: 5, maxValue: 20, unitCode: "DAY" },
      transitTime: { "@type": "QuantitativeValue", minValue: transit[0], maxValue: transit[1], unitCode: "DAY" },
    },
  };
}

// Polityka zwrotow wg regulaminu §5 (zrodlo prawdy: content/legal/regulamin):
// kazdy egzemplarz KalkMate jest personalizowany pod zamowienie (kod AI +
// imie/nick na etykiecie), wiec zgodnie z art. 38 pkt 3 ustawy o prawach
// konsumenta prawo odstapienia NIE obejmuje urzadzenia. 14 dni dotyczy
// tylko pakietow tokenow AI (to nie jest ta oferta). Gwarancja/rekojmia
// (§6) to nie "zwrot" w rozumieniu MerchantReturnPolicy.
// Zmiana regulaminu = zmiana tutaj (np. MerchantReturnFiniteReturnWindow,
// merchantReturnDays: 14).
function returnPolicy(countries: string[], siteUrl: string, locale: Locale) {
  return {
    "@type": "MerchantReturnPolicy",
    applicableCountry: countries,
    returnPolicyCountry: "PL",
    returnPolicyCategory: "https://schema.org/MerchantReturnNotPermitted",
    merchantReturnLink: `${siteUrl}${locale === "pl" ? "" : `/${locale}`}/regulamin#sek-5`,
  };
}

/**
 * Product JSON-LD (schema.org) dla strony głównej w danym języku.
 * verifiedRating: aggregateRating WYLACZNIE z zatwierdzonych opinii
 * CustomerReview (lib/reviews.ts getVerifiedAggregateRating() — null ponizej
 * 5 opinii). Podany = zastepuje ocene z content/reviews.ts (bez mieszania).
 */
// price: aktualna cena z panelu (lib/shopPrice.ts, grosze/centy) — Google
// pokazuje w wynikach cene, ktora klient faktycznie zaplaci. Brak = domyslna.
export interface JsonLdPrice { pln: number; eur: number }
const DEFAULT_JSONLD_PRICE: JsonLdPrice = { pln: 69900, eur: 16900 };
function offerPrice(cents: number): string {
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
}
export function productJsonLd(locale: Locale, siteUrl: string = SITE_URL, verifiedRating?: VerifiedRating | null, price?: JsonLdPrice | null) {
  const p = price ?? DEFAULT_JSONLD_PRICE;
  // /be: Bialorus nie jest krajem wysylki — strona domyslnie pokazuje
  // Polske i cene w PLN, wiec dane strukturalne musza sie z tym zgadzac.
  const isPl = locale === "pl" || locale === "be";
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: productName[locale],
    description: productDescription[locale],
    image: [
      `${siteUrl}/galeria/kalkulator-kalkmate-gotowy-egzemplarz.webp`,
      `${siteUrl}/galeria/kalkulator-kalkmate-opakowanie-pudelko.webp`,
      `${siteUrl}/galeria/kalkulator-kalkmate-ekran-menu-glowne.webp`,
      // Merchant Center (Jakosc sklepu): "liczba zdjec na oferte" — wiecej
      // prawdziwych zdjec produktu (bez prototypow/PCB).
      `${siteUrl}/galeria/kalkulator-kalkmate-ekran-rozwiaz-zadanie.webp`,
      `${siteUrl}/galeria/kalkulator-kalkmate-etykieta-kod-kreskowy.webp`,
    ],
    sku: "KM-V3",
    mpn: "KM-V3",
    brand: { "@type": "Brand", name: "KalkMate" },
    offers: {
      "@type": "Offer",
      url: localeHomeUrl(locale, siteUrl),
      priceCurrency: isPl ? "PLN" : "EUR",
      price: offerPrice(isPl ? p.pln : p.eur),
      // Zawsze koniec przyszlego roku — stala data po uplywie robi z ceny
      // "nieaktualna" i Google przestaje pokazywac wynik z cena.
      priceValidUntil: `${new Date().getFullYear() + 1}-12-31`,
      shippingDetails: isPl
        ? [shippingDetails("PLN", "0", ["PL"], [1, 2])]
        : [shippingDetails("EUR", "20", EU_NON_PL, [3, 8]), shippingDetails("EUR", "35", WORLD_MAIN, [5, 15])],
      hasMerchantReturnPolicy: returnPolicy(isPl ? ["PL"] : [...EU_NON_PL, ...WORLD_MAIN], siteUrl, locale),
      availability: "https://schema.org/InStock",
      seller: { "@type": "Organization", name: "KalkMate" },
    },
    aggregateRating: verifiedRating
      ? {
          "@type": "AggregateRating",
          ratingValue: verifiedRating.ratingValue,
          reviewCount: verifiedRating.reviewCount,
          bestRating: "5",
          worstRating: "1",
        }
      : {
          "@type": "AggregateRating",
          ratingValue: aggregateRating.ratingValue,
          reviewCount: aggregateRating.reviewCount,
          bestRating: aggregateRating.bestRating,
          worstRating: aggregateRating.worstRating,
        },
    // Max 10 najnowszych — pelna lista jest w widocznej sekcji opinii, a w JSON-LD
    // kilkadziesiat recenzji tylko puchloby HTML kazdej strony.
    // Tylko opinie z potwierdzonym zakupem. Na wersjach jezykowych widoczna
    // tresc to tlumaczenie maszynowe — Google dostaje ORYGINAL z jego jezykiem.
    review: reviews[locale].filter((r) => r.verified === true).slice(0, 10).map((r) => ({
      "@type": "Review",
      author: { "@type": "Person", name: r.author },
      reviewRating: {
        "@type": "Rating",
        ratingValue: String(r.rating),
        bestRating: "5",
      },
      reviewBody: r.original ?? r.body,
      ...(r.translatedFrom ? { inLanguage: r.translatedFrom } : {}),
      datePublished: r.date,
    })),
  };
}

/** FAQPage JSON-LD zbudowane z tego samego źródła co widoczne FAQ. */
export function faqJsonLd(locale: Locale) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs[locale].map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
}

/**
 * WebPage JSON-LD — jawny jezyk strony (inLanguage). <html lang> jest
 * renderowane jako "pl" na wszystkich wersjach (patrz HtmlLang), wiec to
 * jest serwerowy sygnal jezyka dla wyszukiwarek.
 */
export function webPageJsonLd(locale: Locale, siteUrl: string = SITE_URL) {
  const url = localeHomeUrl(locale, siteUrl);
  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    "@id": `${url}#webpage`,
    url,
    name: productName[locale],
    description: productDescription[locale],
    inLanguage: locale,
    isPartOf: { "@type": "WebSite", name: "KalkMate", url: siteUrl },
    primaryImageOfPage: `${siteUrl}/galeria/kalkulator-kalkmate-gotowy-egzemplarz.webp`,
  };
}

/** Tablica skryptów JSON-LD jako stringi gotowe do wstrzyknięcia. */
export function homeJsonLd(locale: Locale, siteUrl: string = SITE_URL, verifiedRating?: VerifiedRating | null, price?: JsonLdPrice | null): string[] {
  return [
    webPageJsonLd(locale, siteUrl),
    productJsonLd(locale, siteUrl, verifiedRating, price),
    { ...faqJsonLd(locale), inLanguage: locale },
  ].map((o) => JSON.stringify(o));
}

/**
 * Organization JSON-LD — encja marki (dane zgodne z Footer/wpisem CEIDG).
 * Renderowane raz, w root layout, żeby było obecne na każdej stronie —
 * pomaga wyszukiwarkom i modelom AI rozpoznać "KalkMate" jako konkretny,
 * weryfikowalny podmiot (a nie tylko frazę w tekście).
 */
export function organizationJsonLd(siteUrl: string = SITE_URL): string {
  return JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "KalkMate",
    legalName: "KAJPA Kacper Popko",
    url: siteUrl,
    email: "kontakt@kalkmate.pl",
    telephone: "+48600580888",
    address: {
      "@type": "PostalAddress",
      streetAddress: "ul. Zastawie I 37",
      postalCode: "16-070",
      addressLocality: "Choroszcz",
      addressCountry: "PL",
    },
    taxID: "9662222951",
  });
}

/**
 * Obrazek podgladu linku (src/app/opengraph-image.jpg). Plikowa konwencja
 * Next.js dziala tylko tam, gdzie strona NIE ustawia wlasnego openGraph/
 * twitter — strony jezykowe ustawiaja, wiec podaja go jawnie.
 */
export const ogImages = [
  { url: "/opengraph-image.jpg", width: 1200, height: 630, alt: "KalkMate — AI calculator with a built-in camera for studying" },
];
