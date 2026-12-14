import { type ReactNode } from "react";
import { getImageProps } from "next/image";
import { type Locale } from "@/lib/i18n";
import { RENTAL_FROM_PLN } from "@/lib/content/rentalPlans";
import { PRODUCT_CENTS, formatMoney, type ShopCurrency } from "@/lib/content/shop";

// Hero: na pierwszym ekranie telefonu (~390x700) ma byc widoczne H1, podtytul
// z fraza (nauka / przedmioty), cena + "Kup teraz" (#kup-teraz) i linia zaufania.
// Teksty tylko z faktow podanych gdzie indziej na stronie (gwarancja 24 mc,
// wysylka InPost PL gratis / UE 20 EUR / swiat 35 EUR, 2 mln tokenow bez
// abonamentu, kamera 2MP). Bez "ukryta kamera" / "wyglada jak zwykly kalkulator"
// — pozycjonowanie: pomoc w nauce, alternatywa dla korepetycji.
// UWAGA <br />: przed kazdym {" "} — inaczej tekst H1 skleja sie przy ekstrakcji
// (Google / czytniki ekranu widzialy "Zróbzdjęcie.").
type HeroContent = {
  eyebrow: string;
  section: string;
  h1: ReactNode;
  /** Podtytul pod H1 — fraza kluczowa (kalkulator AI + nauka + przedmioty). */
  subline: string;
  para1: string;
  para2: string;
  ctaBuy: string;
  ctaHow: string;
  // Tylko PL — wypozyczenie (lib/content/rentalPlans.ts).
  ctaRent?: string;
  /** Linia zaufania pod CTA (3 krotkie fakty). */
  trust: string[];
  specBattery: string;
  specCamera: string;
  specSubjects: string;
  imageAlt: string;
  labelCamera: string;
  labelCameraSub: string;
  labelOled: string;
  ticker: string[];
};

const content: Record<Locale, HeroContent> = {
  pl: {
    eyebrow: "Edycja 2026 · Polska",
    section: "[ 01 ] · Kalkulator. Z mózgiem.",
    h1: (
      <>
        Zrób{" "}<br />
        zdjęcie. <span className="italic text-[#D8FF3D]">Dostań</span>{" "}<br />
        <span className="italic">odpowiedź.</span>
      </>
    ),
    subline:
      "Kalkulator AI z kamerą do nauki matematyki, fizyki, chemii i biologii — rozwiązanie krok po kroku zamiast drogich korepetycji.",
    para1:
      "KalkMate to kalkulator z wbudowaną kamerą 2MP i AI przygotowanym pod zadania maturalne. Pokazuje cały tok rozumowania, nie tylko wynik — żebyś rozumiał(a), skąd bierze się odpowiedź.",
    para2:
      "Nic nie przepisujesz. Kierujesz obiektyw na zadanie z arkusza albo podręcznika — po kilku sekundach widzisz rozwiązanie krok po kroku na ekranie OLED.",
    ctaBuy: "Kup teraz",
    ctaHow: "Zobacz jak działa",
    ctaRent: `Albo wypożycz od ${RENTAL_FROM_PLN} zł`,
    trust: ["Gwarancja 24 miesiące", "Darmowa dostawa do Paczkomatu", "2 mln tokenów AI · bez abonamentu"],
    specBattery: "Bateria",
    specCamera: "Kamera",
    specSubjects: "Przedmioty",
    imageAlt: "KalkMate — kalkulator AI z wbudowaną kamerą do nauki do matury",
    labelCamera: "Kamera OV2640",
    labelCameraSub: "WBUDOWANA · 2MP",
    labelOled: "OLED · 256×64",
    ticker: [
      "MATEMATYKA · ROZSZ.",
      "FIZYKA",
      "CHEMIA · 2014–2025",
      "BIOLOGIA",
      "KROK PO KROKU",
      "OLED 256×64",
      "ESP32-S3",
      "MADE IN PL",
    ],
  },
  en: {
    eyebrow: "Edition 2026 · Poland",
    section: "[ 01 ] · A calculator. With a brain.",
    h1: (
      <>
        Snap{" "}<br />
        the photo. <span className="italic text-[#D8FF3D]">Get</span>{" "}<br />
        <span className="italic">the answer.</span>
      </>
    ),
    subline:
      "The AI camera calculator for studying maths, physics, chemistry and biology — step-by-step solutions, a cheaper alternative to private tutoring.",
    para1:
      "KalkMate is a calculator with a built-in 2MP camera and AI prepared for exam-style problems. It shows the full reasoning, not just the result — so you understand where the answer comes from.",
    para2:
      "No retyping. Point the lens at a problem from your worksheet or textbook — within seconds the step-by-step solution appears on the OLED screen.",
    ctaBuy: "Buy now",
    ctaHow: "See how it works",
    trust: ["24-month warranty", "Shipping: EU €20 · world €35", "2M AI tokens · no subscription"],
    specBattery: "Battery",
    specCamera: "Camera",
    specSubjects: "Subjects",
    imageAlt: "KalkMate — AI calculator with a built-in camera for studying",
    labelCamera: "OV2640 camera",
    labelCameraSub: "BUILT-IN · 2MP",
    labelOled: "OLED · 256×64",
    ticker: [
      "MATHEMATICS · ADV.",
      "PHYSICS",
      "CHEMISTRY · 2014–2025",
      "BIOLOGY",
      "STEP BY STEP",
      "OLED 256×64",
      "ESP32-S3",
      "MADE IN PL",
    ],
  },
  de: {
    eyebrow: "Edition 2026 · Polen",
    section: "[ 01 ] · Ein Taschenrechner. Mit Verstand.",
    // Nutzen zuerst: Aufgabe fotografieren -> Loesungsweg verstehen -> Pruefung bestehen.
    h1: (
      <>
        Fotografieren.{" "}<br />
        <span className="italic text-[#D8FF3D]">Verstehen.</span>{" "}<br />
        <span className="italic">Bestehen.</span>
      </>
    ),
    subline:
      "Der KI-Taschenrechner mit Kamera zum Lernen für Mathe, Physik, Chemie und Bio — Lösungswege Schritt für Schritt statt teurer Nachhilfe.",
    para1:
      "KalkMate ist ein Taschenrechner mit eingebauter 2-MP-Kamera und einer KI, die auf Prüfungsaufgaben ausgelegt ist. Er zeigt dir den kompletten Lösungsweg, nicht nur das Ergebnis — so verstehst du, wie man auf die Antwort kommt.",
    para2:
      "Nichts abtippen. Richte die Kamera auf die Aufgabe im Arbeitsblatt oder Schulbuch — nach wenigen Sekunden steht die Lösung Schritt für Schritt auf dem OLED-Display.",
    ctaBuy: "Jetzt kaufen",
    ctaHow: "So funktioniert's",
    trust: ["24 Monate Garantie", "Versand EU 20 € · weltweit 35 €", "2 Mio. KI-Tokens inkl. · ohne Abo"],
    specBattery: "Akku",
    specCamera: "Kamera",
    specSubjects: "Fächer",
    imageAlt: "KalkMate — KI-Taschenrechner mit eingebauter Kamera zum Lernen",
    labelCamera: "Kamera OV2640",
    labelCameraSub: "EINGEBAUT · 2MP",
    labelOled: "OLED · 256×64",
    ticker: [
      "MATHEMATIK · ERW.",
      "PHYSIK",
      "CHEMIE · 2014–2025",
      "BIOLOGIE",
      "SCHRITT FÜR SCHRITT",
      "OLED 256×64",
      "ESP32-S3",
      "MADE IN PL",
    ],
  },
  cs: {
    eyebrow: "Edice 2026 · Polsko",
    section: "[ 01 ] · Kalkulačka. S mozkem.",
    h1: (
      <>
        Vyfoť{" "}<br />
        úlohu. <span className="italic text-[#D8FF3D]">Získej</span>{" "}<br />
        <span className="italic">odpověď.</span>
      </>
    ),
    subline:
      "AI kalkulačka s kamerou pro učení matematiky, fyziky, chemie a biologie — řešení krok za krokem jako levnější alternativa k doučování.",
    para1:
      "KalkMate je kalkulačka s vestavěnou 2MP kamerou a AI připravenou na maturitní úlohy. Ukáže celý postup, ne jen výsledek — abys pochopil(a), odkud se odpověď bere.",
    para2:
      "Nic nepřepisuješ. Namíříš objektiv na úlohu z pracovního listu nebo učebnice — a za pár sekund uvidíš na OLED displeji řešení krok za krokem.",
    ctaBuy: "Koupit nyní",
    ctaHow: "Jak to funguje",
    trust: ["Záruka 24 měsíců", "Doprava EU 20 € · svět 35 €", "2 mil. AI tokenů · bez předplatného"],
    specBattery: "Baterie",
    specCamera: "Kamera",
    specSubjects: "Předměty",
    imageAlt: "KalkMate — AI kalkulačka s vestavěnou kamerou pro učení",
    labelCamera: "Kamera OV2640",
    labelCameraSub: "VESTAVĚNÁ · 2MP",
    labelOled: "OLED · 256×64",
    ticker: [
      "MATEMATIKA",
      "FYZIKA",
      "CHEMIE · 2014–2025",
      "BIOLOGIE",
      "KROK ZA KROKEM",
      "OLED 256×64",
      "ESP32-S3",
      "MADE IN PL",
    ],
  },
  sk: {
    eyebrow: "Edícia 2026 · Poľsko",
    section: "[ 01 ] · Kalkulačka. S mozgom.",
    h1: (
      <>
        Odfoť{" "}<br />
        úlohu. <span className="italic text-[#D8FF3D]">Získaj</span>{" "}<br />
        <span className="italic">odpoveď.</span>
      </>
    ),
    subline:
      "AI kalkulačka s kamerou na učenie matematiky, fyziky, chémie a biológie — riešenie krok za krokom ako lacnejšia alternatíva k doučovaniu.",
    para1:
      "KalkMate je kalkulačka so zabudovanou 2MP kamerou a AI pripravenou na maturitné úlohy. Ukáže celý postup, nielen výsledok — aby si pochopil(a), odkiaľ sa odpoveď berie.",
    para2:
      "Nič neprepisuješ. Namieriš objektív na úlohu z pracovného listu alebo učebnice — a o pár sekúnd uvidíš na OLED displeji riešenie krok za krokom.",
    ctaBuy: "Kúpiť teraz",
    ctaHow: "Ako to funguje",
    trust: ["Záruka 24 mesiacov", "Doprava EÚ 20 € · svet 35 €", "2 mil. AI tokenov · bez predplatného"],
    specBattery: "Batéria",
    specCamera: "Kamera",
    specSubjects: "Predmety",
    imageAlt: "KalkMate — AI kalkulačka so zabudovanou kamerou na učenie",
    labelCamera: "Kamera OV2640",
    labelCameraSub: "ZABUDOVANÁ · 2MP",
    labelOled: "OLED · 256×64",
    ticker: [
      "MATEMATIKA",
      "FYZIKA",
      "CHÉMIA · 2014–2025",
      "BIOLÓGIA",
      "KROK ZA KROKOM",
      "OLED 256×64",
      "ESP32-S3",
      "MADE IN PL",
    ],
  },
  lt: {
    eyebrow: "2026 m. leidimas · Lenkija",
    section: "[ 01 ] · Skaičiuotuvas. Su smegenimis.",
    h1: (
      <>
        Fotografuok{" "}<br />
        užduotį. <span className="italic text-[#D8FF3D]">Gauk</span>{" "}<br />
        <span className="italic">atsakymą.</span>
      </>
    ),
    subline:
      "DI skaičiuotuvas su kamera matematikos, fizikos, chemijos ir biologijos mokymuisi — sprendimai žingsnis po žingsnio kaip pigesnė alternatyva korepetitoriui.",
    para1:
      "KalkMate — tai skaičiuotuvas su įmontuota 2MP kamera ir DI, paruoštu brandos egzaminų užduotims. Jis parodo visą sprendimo eigą, ne tik rezultatą, kad suprastum, iš kur gaunamas atsakymas.",
    para2:
      "Nieko neperrašinėji. Nukreipi objektyvą į užduotį iš darbo lapo ar vadovėlio — ir po kelių sekundžių OLED ekrane matai sprendimą žingsnis po žingsnio.",
    ctaBuy: "Pirkti dabar",
    ctaHow: "Kaip tai veikia",
    trust: ["24 mėn. garantija", "Pristatymas ES 20 € · pasaulis 35 €", "2 mln. DI žetonų · be prenumeratos"],
    specBattery: "Baterija",
    specCamera: "Kamera",
    specSubjects: "Dalykai",
    imageAlt: "KalkMate — DI skaičiuotuvas su įmontuota kamera mokymuisi",
    labelCamera: "Kamera OV2640",
    labelCameraSub: "ĮMONTUOTA · 2MP",
    labelOled: "OLED · 256×64",
    ticker: [
      "MATEMATIKA",
      "FIZIKA",
      "CHEMIJA · 2014–2025",
      "BIOLOGIJA",
      "ŽINGSNIS PO ŽINGSNIO",
      "OLED 256×64",
      "ESP32-S3",
      "MADE IN PL",
    ],
  },
  be: {
    eyebrow: "Выданне 2026 · Польшча",
    section: "[ 01 ] · Калькулятар. З розумам.",
    h1: (
      <>
        Зрабі{" "}<br />
        фота. <span className="italic text-[#D8FF3D]">Атрымай</span>{" "}<br />
        <span className="italic">адказ.</span>
      </>
    ),
    subline:
      "Калькулятар ШІ з камерай для вучобы па матэматыцы, фізіцы, хіміі і біялогіі — рашэнне крок за крокам як танейшая альтэрнатыва рэпетытару.",
    para1:
      "KalkMate — гэта калькулятар з убудаванай камерай 2 МП і ШІ, падрыхтаваным пад экзаменацыйныя задачы. Ён паказвае ўвесь ход рашэння, а не толькі вынік, — каб ты разумеў, адкуль бярэцца адказ.",
    para2:
      "Нічога не перапісваеш. Наводзіш аб’ектыў на задачу з аркуша або падручніка — і праз некалькі секунд бачыш на OLED-экране рашэнне крок за крокам.",
    ctaBuy: "Купіць зараз",
    ctaHow: "Як гэта працуе",
    trust: ["Гарантыя 24 месяцы", "Бясплатная дастаўка ў пачкамат InPost", "2 млн AI-токенаў · без падпіскі"],
    specBattery: "Батарэя",
    specCamera: "Камера",
    specSubjects: "Прадметы",
    imageAlt: "KalkMate — калькулятар ШІ з убудаванай камерай для вучобы",
    labelCamera: "Камера OV2640",
    labelCameraSub: "УБУДАВАНАЯ · 2MP",
    labelOled: "OLED · 256×64",
    ticker: [
      "МАТЭМАТЫКА",
      "ФІЗІКА",
      "ХІМІЯ · 2014–2025",
      "БІЯЛОГІЯ",
      "КРОК ЗА КРОКАМ",
      "OLED 256×64",
      "ESP32-S3",
      "MADE IN PL",
    ],
  },
  es: {
    eyebrow: "Edición 2026 · Polonia",
    section: "[ 01 ] · Una calculadora. Con cerebro.",
    h1: (
      <>
        Haz{" "}<br />
        la foto. <span className="italic text-[#D8FF3D]">Obtén</span>{" "}<br />
        <span className="italic">la respuesta.</span>
      </>
    ),
    subline:
      "La calculadora con IA y cámara para estudiar matemáticas, física, química y biología: soluciones paso a paso, una alternativa más barata a las clases particulares.",
    para1:
      "KalkMate es una calculadora con cámara integrada de 2 MP e IA preparada para problemas de examen. Muestra todo el razonamiento, no solo el resultado, para que entiendas de dónde sale la respuesta.",
    para2:
      "No copias nada a mano. Apuntas el objetivo al problema de la hoja o del libro y, en pocos segundos, ves la solución paso a paso en la pantalla OLED.",
    ctaBuy: "Comprar ahora",
    ctaHow: "Ver cómo funciona",
    trust: ["Garantía de 24 meses", "Envío UE 20 € · mundo 35 €", "2 M de tokens de IA · sin suscripción"],
    specBattery: "Batería",
    specCamera: "Cámara",
    specSubjects: "Asignaturas",
    imageAlt: "KalkMate — calculadora con IA y cámara integrada para estudiar",
    labelCamera: "Cámara OV2640",
    labelCameraSub: "INTEGRADA · 2MP",
    labelOled: "OLED · 256×64",
    ticker: [
      "MATEMÁTICAS",
      "FÍSICA",
      "QUÍMICA · 2014–2025",
      "BIOLOGÍA",
      "PASO A PASO",
      "OLED 256×64",
      "ESP32-S3",
      "MADE IN PL",
    ],
  },
  pt: {
    eyebrow: "Edição 2026 · Polónia",
    section: "[ 01 ] · Uma calculadora. Com cérebro.",
    h1: (
      <>
        Tira{" "}<br />
        a foto. <span className="italic text-[#D8FF3D]">Recebe</span>{" "}<br />
        <span className="italic">a resposta.</span>
      </>
    ),
    subline:
      "A calculadora com IA e câmara para estudar matemática, física, química e biologia — resoluções passo a passo, uma alternativa mais barata às explicações.",
    para1:
      "O KalkMate é uma calculadora com câmara integrada de 2 MP e IA preparada para exercícios de exame. Mostra todo o raciocínio, não só o resultado — para perceberes de onde vem a resposta.",
    para2:
      "Não copias nada. Apontas a objetiva ao exercício da ficha ou do manual — e, em poucos segundos, vês a resolução passo a passo no ecrã OLED.",
    ctaBuy: "Comprar agora",
    ctaHow: "Ver como funciona",
    trust: ["Garantia de 24 meses", "Envio UE 20 € · mundo 35 €", "2 M de tokens de IA · sem subscrição"],
    specBattery: "Bateria",
    specCamera: "Câmara",
    specSubjects: "Disciplinas",
    imageAlt: "KalkMate — calculadora com IA e câmara integrada para estudar",
    labelCamera: "Câmara OV2640",
    labelCameraSub: "INTEGRADA · 2MP",
    labelOled: "OLED · 256×64",
    ticker: [
      "MATEMÁTICA",
      "FÍSICA",
      "QUÍMICA · 2014–2025",
      "BIOLOGIA",
      "PASSO A PASSO",
      "OLED 256×64",
      "ESP32-S3",
      "MADE IN PL",
    ],
  },
  fr: {
    eyebrow: "Édition 2026 · Pologne",
    section: "[ 01 ] · Une calculatrice. Avec un cerveau.",
    h1: (
      <>
        Prends{" "}<br />
        la photo. <span className="italic text-[#D8FF3D]">Obtiens</span>{" "}<br />
        <span className="italic">la réponse.</span>
      </>
    ),
    subline:
      "La calculatrice IA avec caméra pour réviser les maths, la physique, la chimie et la biologie — des solutions étape par étape, une alternative plus abordable aux cours particuliers.",
    para1:
      "KalkMate est une calculatrice avec caméra intégrée de 2 MP et une IA préparée pour les exercices d’examen. Elle montre tout le raisonnement, pas seulement le résultat — pour que tu comprennes d’où vient la réponse.",
    para2:
      "Rien à recopier. Tu vises l’exercice de ta fiche ou de ton manuel — et en quelques secondes, la solution étape par étape s’affiche sur l’écran OLED.",
    ctaBuy: "Acheter maintenant",
    ctaHow: "Voir comment ça marche",
    trust: ["Garantie 24 mois", "Livraison UE 20 € · monde 35 €", "2 M de tokens IA · sans abonnement"],
    specBattery: "Batterie",
    specCamera: "Caméra",
    specSubjects: "Matières",
    imageAlt: "KalkMate — calculatrice IA avec caméra intégrée pour réviser",
    labelCamera: "Caméra OV2640",
    labelCameraSub: "INTÉGRÉE · 2MP",
    labelOled: "OLED · 256×64",
    ticker: [
      "MATHÉMATIQUES",
      "PHYSIQUE",
      "CHIMIE · 2014–2025",
      "BIOLOGIE",
      "ÉTAPE PAR ÉTAPE",
      "OLED 256×64",
      "ESP32-S3",
      "MADE IN PL",
    ],
  },
  it: {
    eyebrow: "Edizione 2026 · Polonia",
    section: "[ 01 ] · Una calcolatrice. Con un cervello.",
    h1: (
      <>
        Scatta{" "}<br />
        la foto. <span className="italic text-[#D8FF3D]">Ottieni</span>{" "}<br />
        <span className="italic">la risposta.</span>
      </>
    ),
    subline:
      "La calcolatrice con IA e fotocamera per studiare matematica, fisica, chimica e biologia — soluzioni passo dopo passo, un’alternativa più economica alle ripetizioni.",
    para1:
      "KalkMate è una calcolatrice con fotocamera integrata da 2 MP e un’IA preparata per gli esercizi d’esame. Mostra tutto il ragionamento, non solo il risultato — così capisci da dove arriva la risposta.",
    para2:
      "Niente da ricopiare. Punti l’obiettivo sull’esercizio della scheda o del libro — e in pochi secondi vedi la soluzione passo dopo passo sul display OLED.",
    ctaBuy: "Acquista ora",
    ctaHow: "Scopri come funziona",
    trust: ["Garanzia 24 mesi", "Spedizione UE 20 € · mondo 35 €", "2 M di token IA · senza abbonamento"],
    specBattery: "Batteria",
    specCamera: "Fotocamera",
    specSubjects: "Materie",
    imageAlt: "KalkMate — calcolatrice con IA e fotocamera integrata per studiare",
    labelCamera: "Fotocamera OV2640",
    labelCameraSub: "INTEGRATA · 2MP",
    labelOled: "OLED · 256×64",
    ticker: [
      "MATEMATICA",
      "FISICA",
      "CHIMICA · 2014–2025",
      "BIOLOGIA",
      "PASSO DOPO PASSO",
      "OLED 256×64",
      "ESP32-S3",
      "MADE IN PL",
    ],
  },
};

// Waluta ceny w Hero — jak domyslny kraj w BuyNow / StickyBuyBar (/ i /be = PL).
const heroCurrency = (lang: Locale): ShopCurrency => (lang === "pl" || lang === "be" ? "PLN" : "EUR");

const HERO_IMAGE = "/galeria/kalkulator-kalkmate-gotowy-egzemplarz.webp";
// 1x1 przezroczysty GIF — <img> na mobile (zdjecie i tak jest display:none < lg),
// zeby telefon nie pobieral ani nie preloadowal obrazka, ktorego nie pokazuje.
const BLANK_GIF = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const DESKTOP_MQ = "(min-width: 1024px)";

// promo: ceny Black Friday (lib/promo.ts) — strona glowna podaje je w czasie promocji.
export default function Hero({ lang = "pl", promo }: { lang?: Locale; promo?: { pln: number; eur: number } | null }) {
  const t = content[lang];
  const currency = heroCurrency(lang);
  const regularCents = PRODUCT_CENTS[currency];
  const priceCents = promo ? (currency === "PLN" ? promo.pln : promo.eur) : regularCents;
  const onPromo = priceCents !== regularCents;

  // Zdjecie urzadzenia tylko na desktopie (lg+): <picture> z <source media> +
  // preload z media — wczesniej next/image `priority` z sizes "..., 0px"
  // preloadowal (najmniejszy) wariant takze na telefonach.
  const {
    props: { srcSet: heroSrcSet, sizes: heroSizes, src: _heroSrc, ...heroImg },
  } = getImageProps({ src: HERO_IMAGE, alt: t.imageAlt, fill: true, sizes: "460px", loading: "eager" });
  void _heroSrc;

  return (
    <section id="top" className="relative pt-28 lg:pt-32 pb-12 lg:pb-24 overflow-hidden">
      {/* Preload zdjecia Hero tylko dla desktopu (React 19 przenosi <link> do <head>). */}
      <link
        rel="preload"
        as="image"
        imageSrcSet={heroSrcSet}
        imageSizes={heroSizes}
        media={DESKTOP_MQ}
        fetchPriority="high"
      />
      {/* Backdrop atmosphere — hidden on mobile (expensive GPU blur) */}
      <div className="hidden lg:block pointer-events-none absolute inset-0 -z-10">
        <div className="absolute -top-40 right-[-10%] w-[680px] h-[680px] rounded-full bg-[#D8FF3D] opacity-[0.06] blur-[140px]" />
        <div className="absolute top-[40%] left-[-10%] w-[480px] h-[480px] rounded-full bg-[#FF4D2E] opacity-[0.05] blur-[140px]" />
      </div>

      {/* Top eyebrow row — od sm (na telefonie zjadalby miejsce ceny/CTA) */}
      <div className="hidden sm:block mx-auto max-w-[1400px] px-5 lg:px-10">
        <div className="flex items-center justify-between gap-6 border-b border-[rgba(242,237,227,0.10)] pb-5">
          <span className="km-mono-eyebrow text-[#F2EDE3]/55 flex items-center gap-2">
            <span className="w-1.5 h-1.5 bg-[#D8FF3D] rounded-full km-blink" />
            {t.eyebrow}
          </span>
          <span className="km-mono-eyebrow text-[#F2EDE3]/55 hidden md:inline">
            S/N · KM–0001 ▸ KM–0500
          </span>
        </div>
      </div>

      {/* Headline + device */}
      <div className="mx-auto max-w-[1400px] px-5 lg:px-10 mt-4 sm:mt-10 lg:mt-16 grid lg:grid-cols-12 gap-10 items-start">
        {/* Left: Headline */}
        <div className="lg:col-span-7 relative">
          <p className="km-mono-eyebrow text-[#D8FF3D]">
            {t.section}
          </p>

          <h1 className="km-display text-[clamp(44px,9.4vw,148px)] text-[#F2EDE3] mt-4 lg:mt-6">
            {t.h1}
          </h1>

          <p className="mt-5 lg:mt-7 max-w-2xl text-[16px] sm:text-[18px] leading-[1.5] text-[#F2EDE3]/85">
            {t.subline}
          </p>

          {/* Cena + glowne CTA — na telefonie w pierwszym ekranie */}
          <div className="mt-6 lg:mt-8 flex items-center gap-4 sm:gap-6">
            <p className="flex items-baseline gap-2 shrink-0">
              <span className="km-display text-[38px] sm:text-[44px] leading-none text-[#F2EDE3]">
                {formatMoney(priceCents, currency, lang)}
              </span>
              {onPromo && (
                <span className="km-display text-xl text-[#F2EDE3]/40 line-through decoration-2" aria-hidden>
                  {formatMoney(regularCents, currency, lang)}
                </span>
              )}
            </p>
            <a
              href="#kup-teraz"
              data-cta="hero_buy"
              className="group flex-1 sm:flex-none inline-flex items-center justify-between sm:justify-start gap-3 bg-[#D8FF3D] text-[#0B0B0B] px-6 py-4 km-mono-eyebrow text-[13px] hover:bg-[#F2EDE3] transition-colors"
            >
              {t.ctaBuy}
              <span className="text-base" aria-hidden>→</span>
            </a>
          </div>

          {/* Linia zaufania */}
          <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5">
            {t.trust.map((item) => (
              <li key={item} className="km-mono-eyebrow text-[10.5px] text-[#F2EDE3]/65 flex items-center gap-2">
                <span className="w-1.5 h-1.5 bg-[#D8FF3D] rounded-full shrink-0" aria-hidden />
                {item}
              </li>
            ))}
          </ul>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <a
              href="#jak-dziala"
              data-cta="hero_how"
              className="inline-flex items-center gap-2 px-5 py-3.5 km-mono-eyebrow text-[#F2EDE3]/80 border border-[rgba(242,237,227,0.18)] hover:border-[#D8FF3D] hover:text-[#F2EDE3] transition-colors"
            >
              {t.ctaHow}
            </a>
            {t.ctaRent && (
              <a
                href="#wypozyczenie"
                data-cta="hero_rent"
                className="inline-flex items-center gap-2 px-5 py-3.5 km-mono-eyebrow text-[#D8FF3D] border border-[#D8FF3D]/50 hover:bg-[#D8FF3D]/10 transition-colors"
              >
                {t.ctaRent}
                <span className="text-base">↓</span>
              </a>
            )}
          </div>

          <div className="mt-10 grid sm:grid-cols-2 gap-6 max-w-2xl">
            <p className="text-[15px] leading-[1.65] text-[#F2EDE3]/75">
              {t.para1}
            </p>
            <p className="text-[15px] leading-[1.65] text-[#F2EDE3]/55">
              {t.para2}
            </p>
          </div>

          {/* Footnote / spec */}
          <div className="mt-12 grid grid-cols-3 gap-6 max-w-xl border-t border-[rgba(242,237,227,0.10)] pt-6">
            <div>
              <p className="km-mono-eyebrow text-[#F2EDE3]/55">{t.specBattery}</p>
              <p className="km-display text-3xl text-[#F2EDE3] mt-1">1500<span className="text-[#F2EDE3]/55 text-xl">mAh</span></p>
            </div>
            <div>
              <p className="km-mono-eyebrow text-[#F2EDE3]/55">{t.specCamera}</p>
              <p className="km-display text-3xl text-[#F2EDE3] mt-1">2<span className="text-[#F2EDE3]/55 text-xl">MP</span></p>
            </div>
            <div>
              <p className="km-mono-eyebrow text-[#F2EDE3]/55">{t.specSubjects}</p>
              <p className="km-display text-3xl text-[#F2EDE3] mt-1">04</p>
            </div>
          </div>
        </div>

        {/* Right: Device + floating data */}
        <div className="hidden lg:block lg:col-span-5 relative">
          <div className="relative aspect-[4/5] w-full max-w-[460px] mx-auto">
            {/* Frame ticks */}
            <div className="absolute -top-2 -left-2 w-5 h-5 border-l border-t border-[#D8FF3D]" />
            <div className="absolute -top-2 -right-2 w-5 h-5 border-r border-t border-[#D8FF3D]" />
            <div className="absolute -bottom-2 -left-2 w-5 h-5 border-l border-b border-[#D8FF3D]" />
            <div className="absolute -bottom-2 -right-2 w-5 h-5 border-r border-b border-[#D8FF3D]" />

            <div className="absolute inset-0 overflow-hidden bg-[#0B0B0B]">
              <picture>
                <source media={DESKTOP_MQ} srcSet={heroSrcSet} sizes={heroSizes} />
                {/* art direction (getImageProps) — patrz komentarz przy getImageProps */}
                <img
                  {...heroImg}
                  src={BLANK_GIF}
                  alt={t.imageAlt}
                  fetchPriority="high"
                  className="object-cover"
                  style={{ ...heroImg.style, objectPosition: "center 82%" }}
                />
              </picture>
              <div className="hidden lg:block absolute inset-0 bg-gradient-to-b from-[#0B0B0B] via-transparent to-transparent" />
              <div className="hidden lg:block absolute inset-0 bg-gradient-to-t from-[#0B0B0B] via-transparent to-transparent" />
            </div>

            {/* Floating labels */}
            <div className="absolute top-6 -left-3 lg:-left-12 bg-[#0B0B0B] border border-[rgba(242,237,227,0.18)] px-3 py-2 max-w-[180px]">
              <p className="km-mono-eyebrow text-[#D8FF3D] flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 bg-[#D8FF3D] rounded-full km-blink" />
                {t.labelCamera}
              </p>
              <p className="km-mono-eyebrow text-[#F2EDE3]/50 mt-1">{t.labelCameraSub}</p>
            </div>

            <div className="absolute bottom-12 -right-3 lg:-right-10 bg-[#0B0B0B] border border-[rgba(242,237,227,0.18)] px-3 py-2 max-w-[200px]">
              <p className="km-mono-eyebrow text-[#F2EDE3]/50">{t.labelOled}</p>
              <p className="km-led text-sm mt-1">∫ x² dx = x³/3 + C</p>
            </div>

            <div className="absolute -bottom-4 left-4 bg-[#D8FF3D] text-[#0B0B0B] px-2.5 py-1">
              <p className="km-mono-eyebrow">KM v3.0</p>
            </div>
          </div>
        </div>
      </div>

      {/* Marquee ticker */}
      <div className="mt-12 lg:mt-24 border-y border-[rgba(242,237,227,0.10)] py-4 overflow-hidden">
        <div className="km-marquee flex gap-12 whitespace-nowrap">
          {[...t.ticker, ...t.ticker, ...t.ticker].map((tok, i) => (
            <span
              key={i}
              className="km-mono-eyebrow text-[#F2EDE3]/55 inline-flex items-center gap-12"
            >
              {tok}
              <span className="text-[#D8FF3D]">✦</span>
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
