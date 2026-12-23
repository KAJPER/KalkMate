import Image from "next/image";
import Reveal from "@/components/Reveal";
import { type Locale } from "@/lib/i18n";
import type { ReactNode } from "react";

type Subject = {
  code: string;
  name: string;
  sub: string;
  formula: string;
  bullets: string[];
  accent?: boolean;
};

type Stat = {
  value: ReactNode;
  label: string;
};

type Content = {
  eyebrow: string;
  heading: ReactNode;
  side: string;
  exampleLabel: string;
  subjects: Subject[];
  stats: Stat[];
};

const content: Record<Locale, Content> = {
  pl: {
    eyebrow: "[ 03 ] · Pokrycie przedmiotów",
    heading: (
      <>
        Cztery <span className="italic">kierunki</span>{" "}<br />
        naukowe.
      </>
    ),
    side:
      "Przygotowany pod zadania maturalne i standardy oceniania CKE. Rozpoznaje typ zadania, dobiera metodę rozwiązania, pokazuje pełne rozumowanie.",
    exampleLabel: "Przykład",
    subjects: [
      {
        code: "MAT",
        name: "Matematyka",
        sub: "podstawa · rozszerzenie",
        formula: "f(x) = ax² + bx + c",
        bullets: ["Funkcje, granice, pochodne", "Geometria analityczna", "Ciągi, prawd., kombinatoryka"],
        accent: true,
      },
      {
        code: "FIZ",
        name: "Fizyka",
        sub: "rozszerzenie",
        formula: "E = ½mv² + mgh",
        bullets: ["Mechanika, termodynamika", "Elektromagnetyzm", "Optyka, fizyka jądrowa"],
      },
      {
        code: "CHE",
        name: "Chemia",
        sub: "rozszerzenie",
        formula: "2H₂ + O₂ → 2H₂O",
        bullets: ["Stechiometria, równowagi", "Chemia organiczna", "Roztwory, elektrochemia"],
      },
      {
        code: "BIO",
        name: "Biologia",
        sub: "rozszerzenie",
        formula: "ATP ⇌ ADP + Pᵢ",
        bullets: ["Genetyka, biochemia", "Fizjologia, ekologia", "Ewolucja, biotechnologia"],
      },
    ],
    stats: [
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">4</span>
          </>
        ),
        label: "Przedmioty maturalne",
      },
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">11</span>
          </>
        ),
        label: "Języków menu i odpowiedzi AI",
      },
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">2</span> mln
          </>
        ),
        label: "Tokenów AI w zestawie",
      },
    ],
  },
  en: {
    eyebrow: "[ 03 ] · Subject coverage",
    heading: (
      <>
        Four <span className="italic">science</span>{" "}<br />
        subjects.
      </>
    ),
    side:
      "Prepared for matura-style problems and the Polish CKE marking standards. It recognises the task type, picks the right method and shows the full reasoning.",
    exampleLabel: "Example",
    subjects: [
      {
        code: "MAT",
        name: "Mathematics",
        sub: "basic · extended",
        formula: "f(x) = ax² + bx + c",
        bullets: ["Functions, limits, derivatives", "Analytic geometry", "Sequences, probability, combinatorics"],
        accent: true,
      },
      {
        code: "FIZ",
        name: "Physics",
        sub: "extended",
        formula: "E = ½mv² + mgh",
        bullets: ["Mechanics, thermodynamics", "Electromagnetism", "Optics, nuclear physics"],
      },
      {
        code: "CHE",
        name: "Chemistry",
        sub: "extended",
        formula: "2H₂ + O₂ → 2H₂O",
        bullets: ["Stoichiometry, equilibria", "Organic chemistry", "Solutions, electrochemistry"],
      },
      {
        code: "BIO",
        name: "Biology",
        sub: "extended",
        formula: "ATP ⇌ ADP + Pᵢ",
        bullets: ["Genetics, biochemistry", "Physiology, ecology", "Evolution, biotechnology"],
      },
    ],
    stats: [
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">4</span>
          </>
        ),
        label: "Matura subjects",
      },
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">11</span>
          </>
        ),
        label: "Languages for menu and AI answers",
      },
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">2</span> M
          </>
        ),
        label: "AI tokens included",
      },
    ],
  },
  de: {
    eyebrow: "[ 03 ] · Fächerabdeckung",
    heading: (
      <>
        Vier <span className="italic">natur</span>-<br />
        wissenschaftliche Fächer.
      </>
    ),
    side:
      "Abgestimmt auf Matura-Aufgaben und die Bewertungsstandards der polnischen CKE. Er erkennt den Aufgabentyp, wählt die passende Methode und zeigt den vollständigen Lösungsweg.",
    exampleLabel: "Beispiel",
    subjects: [
      {
        code: "MAT",
        name: "Mathematik",
        sub: "Grund · Leistung",
        formula: "f(x) = ax² + bx + c",
        bullets: ["Funktionen, Grenzwerte, Ableitungen", "Analytische Geometrie", "Folgen, Wahrsch., Kombinatorik"],
        accent: true,
      },
      {
        code: "FIZ",
        name: "Physik",
        sub: "Leistung",
        formula: "E = ½mv² + mgh",
        bullets: ["Mechanik, Thermodynamik", "Elektromagnetismus", "Optik, Kernphysik"],
      },
      {
        code: "CHE",
        name: "Chemie",
        sub: "Leistung",
        formula: "2H₂ + O₂ → 2H₂O",
        bullets: ["Stöchiometrie, Gleichgewichte", "Organische Chemie", "Lösungen, Elektrochemie"],
      },
      {
        code: "BIO",
        name: "Biologie",
        sub: "Leistung",
        formula: "ATP ⇌ ADP + Pᵢ",
        bullets: ["Genetik, Biochemie", "Physiologie, Ökologie", "Evolution, Biotechnologie"],
      },
    ],
    stats: [
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">4</span>
          </>
        ),
        label: "Matura-Fächer",
      },
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">11</span>
          </>
        ),
        label: "Sprachen für Menü und KI-Antworten",
      },
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">2</span> Mio.
          </>
        ),
        label: "KI-Tokens inklusive",
      },
    ],
  },
  cs: {
    eyebrow: "[ 03 ] · Pokrytí předmětů",
    heading: (
      <>
        Čtyři <span className="italic">přírodovědné</span>{" "}<br />
        předměty.
      </>
    ),
    side:
      "Připravený na maturitní úlohy a polské standardy hodnocení CKE. Rozpozná typ úlohy, zvolí správnou metodu a ukáže celý postup řešení.",
    exampleLabel: "Příklad",
    subjects: [
      {
        code: "MAT",
        name: "Matematika",
        sub: "základní · rozšířená",
        formula: "f(x) = ax² + bx + c",
        bullets: ["Funkce, limity, derivace", "Analytická geometrie", "Posloupnosti, pravděpodobnost, kombinatorika"],
        accent: true,
      },
      {
        code: "FYZ",
        name: "Fyzika",
        sub: "rozšířená",
        formula: "E = ½mv² + mgh",
        bullets: ["Mechanika, termodynamika", "Elektromagnetismus", "Optika, jaderná fyzika"],
      },
      {
        code: "CHE",
        name: "Chemie",
        sub: "rozšířená",
        formula: "2H₂ + O₂ → 2H₂O",
        bullets: ["Stechiometrie, rovnováhy", "Organická chemie", "Roztoky, elektrochemie"],
      },
      {
        code: "BIO",
        name: "Biologie",
        sub: "rozšířená",
        formula: "ATP ⇌ ADP + Pᵢ",
        bullets: ["Genetika, biochemie", "Fyziologie, ekologie", "Evoluce, biotechnologie"],
      },
    ],
    stats: [
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">4</span>
          </>
        ),
        label: "Maturitní předměty",
      },
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">11</span>
          </>
        ),
        label: "Jazyků menu a odpovědí AI",
      },
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">2</span> mil.
          </>
        ),
        label: "AI tokenů v balení",
      },
    ],
  },
  sk: {
    eyebrow: "[ 03 ] · Pokrytie predmetov",
    heading: (
      <>
        Štyri <span className="italic">prírodovedné</span>{" "}<br />
        predmety.
      </>
    ),
    side:
      "Pripravený na maturitné úlohy a poľské štandardy hodnotenia CKE. Rozpozná typ úlohy, zvolí správnu metódu a ukáže celý postup riešenia.",
    exampleLabel: "Príklad",
    subjects: [
      {
        code: "MAT",
        name: "Matematika",
        sub: "základná · rozšírená",
        formula: "f(x) = ax² + bx + c",
        bullets: ["Funkcie, limity, derivácie", "Analytická geometria", "Postupnosti, pravdepodobnosť, kombinatorika"],
        accent: true,
      },
      {
        code: "FYZ",
        name: "Fyzika",
        sub: "rozšírená",
        formula: "E = ½mv² + mgh",
        bullets: ["Mechanika, termodynamika", "Elektromagnetizmus", "Optika, jadrová fyzika"],
      },
      {
        code: "CHE",
        name: "Chémia",
        sub: "rozšírená",
        formula: "2H₂ + O₂ → 2H₂O",
        bullets: ["Stechiometria, rovnováhy", "Organická chémia", "Roztoky, elektrochémia"],
      },
      {
        code: "BIO",
        name: "Biológia",
        sub: "rozšírená",
        formula: "ATP ⇌ ADP + Pᵢ",
        bullets: ["Genetika, biochémia", "Fyziológia, ekológia", "Evolúcia, biotechnológia"],
      },
    ],
    stats: [
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">4</span>
          </>
        ),
        label: "Maturitné predmety",
      },
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">11</span>
          </>
        ),
        label: "Jazykov menu a odpovedí AI",
      },
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">2</span> mil.
          </>
        ),
        label: "AI tokenov v balení",
      },
    ],
  },
  lt: {
    eyebrow: "[ 03 ] · Dalykų aprėptis",
    heading: (
      <>
        Keturi <span className="italic">mokslo</span>{" "}<br />
        dalykai.
      </>
    ),
    side:
      "Pritaikytas brandos egzamino užduotims ir Lenkijos CKE vertinimo standartams. Atpažįsta užduoties tipą, parenka tinkamą metodą ir parodo visą sprendimo eigą.",
    exampleLabel: "Pavyzdys",
    subjects: [
      {
        code: "MAT",
        name: "Matematika",
        sub: "bendrasis · išplėstinis",
        formula: "f(x) = ax² + bx + c",
        bullets: ["Funkcijos, ribos, išvestinės", "Analizinė geometrija", "Sekos, tikimybės, kombinatorika"],
        accent: true,
      },
      {
        code: "FIZ",
        name: "Fizika",
        sub: "išplėstinis",
        formula: "E = ½mv² + mgh",
        bullets: ["Mechanika, termodinamika", "Elektromagnetizmas", "Optika, branduolio fizika"],
      },
      {
        code: "CHE",
        name: "Chemija",
        sub: "išplėstinis",
        formula: "2H₂ + O₂ → 2H₂O",
        bullets: ["Stechiometrija, pusiausvyra", "Organinė chemija", "Tirpalai, elektrochemija"],
      },
      {
        code: "BIO",
        name: "Biologija",
        sub: "išplėstinis",
        formula: "ATP ⇌ ADP + Pᵢ",
        bullets: ["Genetika, biochemija", "Fiziologija, ekologija", "Evoliucija, biotechnologija"],
      },
    ],
    stats: [
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">4</span>
          </>
        ),
        label: "Brandos egzamino dalykai",
      },
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">11</span>
          </>
        ),
        label: "Meniu ir DI atsakymų kalbų",
      },
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">2</span> mln.
          </>
        ),
        label: "DI žetonų rinkinyje",
      },
    ],
  },
  be: {
    eyebrow: "[ 03 ] · Ахоп прадметаў",
    heading: (
      <>
        Чатыры <span className="italic">навуковыя</span>{" "}<br />
        прадметы.
      </>
    ),
    side:
      "Падрыхтаваны пад задачы матуры і польскія стандарты ацэньвання CKE. Распазнае тып задачы, падбірае метад рашэння і паказвае ўвесь ход разважанняў.",
    exampleLabel: "Прыклад",
    subjects: [
      {
        code: "МАТ",
        name: "Матэматыка",
        sub: "базавы · павышаны",
        formula: "f(x) = ax² + bx + c",
        bullets: ["Функцыі, межы, вытворныя", "Аналітычная геаметрыя", "Паслядоўнасці, імавернасць, камбінаторыка"],
        accent: true,
      },
      {
        code: "ФІЗ",
        name: "Фізіка",
        sub: "павышаны",
        formula: "E = ½mv² + mgh",
        bullets: ["Механіка, тэрмадынаміка", "Электрамагнетызм", "Оптыка, ядзерная фізіка"],
      },
      {
        code: "ХІМ",
        name: "Хімія",
        sub: "павышаны",
        formula: "2H₂ + O₂ → 2H₂O",
        bullets: ["Стэхіяметрыя, раўнавагі", "Арганічная хімія", "Растворы, электрахімія"],
      },
      {
        code: "БІЯ",
        name: "Біялогія",
        sub: "павышаны",
        formula: "ATP ⇌ ADP + Pᵢ",
        bullets: ["Генетыка, біяхімія", "Фізіялогія, экалогія", "Эвалюцыя, біятэхналогія"],
      },
    ],
    stats: [
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">4</span>
          </>
        ),
        label: "Прадметы матуры",
      },
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">11</span>
          </>
        ),
        label: "Моў меню і адказаў ШІ",
      },
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">2</span> млн
          </>
        ),
        label: "Токенаў ШІ ў камплекце",
      },
    ],
  },
  es: {
    eyebrow: "[ 03 ] · Asignaturas",
    heading: (
      <>
        Cuatro <span className="italic">asignaturas</span>{" "}<br />
        de ciencias.
      </>
    ),
    side:
      "Preparado para problemas tipo matura (la selectividad polaca) y los criterios de corrección de la CKE. Reconoce el tipo de ejercicio, elige el método adecuado y muestra todo el razonamiento.",
    exampleLabel: "Ejemplo",
    subjects: [
      {
        code: "MAT",
        name: "Matemáticas",
        sub: "básico · avanzado",
        formula: "f(x) = ax² + bx + c",
        bullets: ["Funciones, límites, derivadas", "Geometría analítica", "Sucesiones, probabilidad, combinatoria"],
        accent: true,
      },
      {
        code: "FÍS",
        name: "Física",
        sub: "avanzado",
        formula: "E = ½mv² + mgh",
        bullets: ["Mecánica, termodinámica", "Electromagnetismo", "Óptica, física nuclear"],
      },
      {
        code: "QUÍ",
        name: "Química",
        sub: "avanzado",
        formula: "2H₂ + O₂ → 2H₂O",
        bullets: ["Estequiometría, equilibrios", "Química orgánica", "Disoluciones, electroquímica"],
      },
      {
        code: "BIO",
        name: "Biología",
        sub: "avanzado",
        formula: "ATP ⇌ ADP + Pᵢ",
        bullets: ["Genética, bioquímica", "Fisiología, ecología", "Evolución, biotecnología"],
      },
    ],
    stats: [
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">4</span>
          </>
        ),
        label: "Asignaturas de la matura",
      },
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">11</span>
          </>
        ),
        label: "Idiomas del menú y de las respuestas",
      },
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">2</span> M
          </>
        ),
        label: "Tokens de IA incluidos",
      },
    ],
  },
  pt: {
    eyebrow: "[ 03 ] · Disciplinas",
    heading: (
      <>
        Quatro <span className="italic">disciplinas</span>{" "}<br />
        de ciências.
      </>
    ),
    side:
      "Preparado para exercícios do tipo matura (o exame nacional polaco) e os critérios de correção da CKE. Reconhece o tipo de exercício, escolhe o método certo e mostra todo o raciocínio.",
    exampleLabel: "Exemplo",
    subjects: [
      {
        code: "MAT",
        name: "Matemática",
        sub: "base · avançado",
        formula: "f(x) = ax² + bx + c",
        bullets: ["Funções, limites, derivadas", "Geometria analítica", "Sucessões, probabilidades, combinatória"],
        accent: true,
      },
      {
        code: "FÍS",
        name: "Física",
        sub: "avançado",
        formula: "E = ½mv² + mgh",
        bullets: ["Mecânica, termodinâmica", "Eletromagnetismo", "Ótica, física nuclear"],
      },
      {
        code: "QUÍ",
        name: "Química",
        sub: "avançado",
        formula: "2H₂ + O₂ → 2H₂O",
        bullets: ["Estequiometria, equilíbrios", "Química orgânica", "Soluções, eletroquímica"],
      },
      {
        code: "BIO",
        name: "Biologia",
        sub: "avançado",
        formula: "ATP ⇌ ADP + Pᵢ",
        bullets: ["Genética, bioquímica", "Fisiologia, ecologia", "Evolução, biotecnologia"],
      },
    ],
    stats: [
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">4</span>
          </>
        ),
        label: "Disciplinas da matura",
      },
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">11</span>
          </>
        ),
        label: "Línguas do menu e das respostas",
      },
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">2</span> M
          </>
        ),
        label: "Tokens de IA incluídos",
      },
    ],
  },
  fr: {
    eyebrow: "[ 03 ] · Matières couvertes",
    heading: (
      <>
        Quatre <span className="italic">matières</span>{" "}<br />
        scientifiques.
      </>
    ),
    side:
      "Préparé pour les exercices de type « matura » (le bac polonais) et les barèmes de la CKE. Il reconnaît le type d’exercice, choisit la bonne méthode et détaille tout le raisonnement.",
    exampleLabel: "Exemple",
    subjects: [
      {
        code: "MATH",
        name: "Mathématiques",
        sub: "tronc commun · spécialité",
        formula: "f(x) = ax² + bx + c",
        bullets: ["Fonctions, limites, dérivées", "Géométrie analytique", "Suites, probabilités, dénombrement"],
        accent: true,
      },
      {
        code: "PHY",
        name: "Physique",
        sub: "spécialité",
        formula: "E = ½mv² + mgh",
        bullets: ["Mécanique, thermodynamique", "Électromagnétisme", "Optique, physique nucléaire"],
      },
      {
        code: "CHI",
        name: "Chimie",
        sub: "spécialité",
        formula: "2H₂ + O₂ → 2H₂O",
        bullets: ["Stœchiométrie, équilibres", "Chimie organique", "Solutions, électrochimie"],
      },
      {
        code: "BIO",
        name: "Biologie",
        sub: "spécialité",
        formula: "ATP ⇌ ADP + Pᵢ",
        bullets: ["Génétique, biochimie", "Physiologie, écologie", "Évolution, biotechnologies"],
      },
    ],
    stats: [
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">4</span>
          </>
        ),
        label: "Matières de la matura",
      },
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">11</span>
          </>
        ),
        label: "Langues du menu et des réponses IA",
      },
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">2</span> M
          </>
        ),
        label: "Tokens IA inclus",
      },
    ],
  },
  it: {
    eyebrow: "[ 03 ] · Materie coperte",
    heading: (
      <>
        Quattro <span className="italic">materie</span>{" "}<br />
        scientifiche.
      </>
    ),
    side:
      "Preparato per gli esercizi della maturità polacca e i criteri di valutazione della CKE. Riconosce il tipo di esercizio, sceglie il metodo giusto e mostra tutto il ragionamento.",
    exampleLabel: "Esempio",
    subjects: [
      {
        code: "MAT",
        name: "Matematica",
        sub: "base · avanzato",
        formula: "f(x) = ax² + bx + c",
        bullets: ["Funzioni, limiti, derivate", "Geometria analitica", "Successioni, probabilità, combinatoria"],
        accent: true,
      },
      {
        code: "FIS",
        name: "Fisica",
        sub: "avanzato",
        formula: "E = ½mv² + mgh",
        bullets: ["Meccanica, termodinamica", "Elettromagnetismo", "Ottica, fisica nucleare"],
      },
      {
        code: "CHI",
        name: "Chimica",
        sub: "avanzato",
        formula: "2H₂ + O₂ → 2H₂O",
        bullets: ["Stechiometria, equilibri", "Chimica organica", "Soluzioni, elettrochimica"],
      },
      {
        code: "BIO",
        name: "Biologia",
        sub: "avanzato",
        formula: "ATP ⇌ ADP + Pᵢ",
        bullets: ["Genetica, biochimica", "Fisiologia, ecologia", "Evoluzione, biotecnologie"],
      },
    ],
    stats: [
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">4</span>
          </>
        ),
        label: "Materie della maturità",
      },
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">11</span>
          </>
        ),
        label: "Lingue del menu e delle risposte IA",
      },
      {
        value: (
          <>
            <span className="text-[#D8FF3D]">2</span> mln
          </>
        ),
        label: "Token IA inclusi",
      },
    ],
  },
};

// Zblizenia ekranu z przykladowym rozwiazaniem — kolejnosc jak w `subjects`.
const SUBJECT_IMAGES = ["matematyka", "fizyka", "chemia", "biologia"];

export default function ExamBenefits({ lang = "pl" }: { lang?: Locale }) {
  const t = content[lang];
  return (
    <section id="przedmioty" className="relative py-24 lg:py-36 bg-[#0E0E0E]">
      <div className="mx-auto max-w-[1400px] px-5 lg:px-10">
        <div className="grid lg:grid-cols-12 gap-8 items-end mb-16">
          <div className="lg:col-span-8">
            <p className="km-mono-eyebrow text-[#D8FF3D]">{t.eyebrow}</p>
            <h2 className="km-display text-[clamp(min(40px,10.4vw),7vw,108px)] text-[#F2EDE3] mt-4">
              {t.heading}
            </h2>
          </div>
          <div className="lg:col-span-4">
            <p className="text-[15px] leading-[1.65] text-[#F2EDE3]/65">
              {t.side}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-px bg-[rgba(242,237,227,0.10)] border border-[rgba(242,237,227,0.10)]">
          {t.subjects.map((s, i) => (
            <Reveal
              key={s.code}
              y={24}
              amount={0.3}
              duration={0.55}
              delay={i * 0.08}
              className={`relative p-8 lg:p-10 bg-[#0E0E0E] hover:bg-[#0B0B0B] transition-colors group ${
                s.accent ? "lg:row-span-1" : ""
              }`}
            >
              <div className="flex items-start justify-between gap-6">
                <p className="km-mono-eyebrow text-[#D8FF3D]">{s.code} · {s.sub}</p>
                <span className="km-mono-eyebrow text-[#F2EDE3]/55 border border-[rgba(242,237,227,0.18)] px-2 py-1 whitespace-nowrap">
                  0{i + 1}/04
                </span>
              </div>
              <h3 className="km-display text-[clamp(40px,5vw,72px)] text-[#F2EDE3] mt-3 leading-none">
                {s.name}
              </h3>

              <div className="relative mt-8 aspect-[16/9] overflow-hidden bg-[#0B0B0B] border border-[rgba(242,237,227,0.10)]">
                <Image
                  src={`/filmy/strona/${SUBJECT_IMAGES[i]}_${lang === "pl" ? "pl" : "en"}.webp`}
                  alt={`KalkMate · ${s.name} · ${t.exampleLabel}`}
                  fill
                  sizes="(min-width: 768px) 45vw, 90vw"
                  className="object-cover"
                />
              </div>

              <div className="mt-8 border-l-2 border-[#D8FF3D]/60 pl-4">
                <p className="km-mono-eyebrow text-[#F2EDE3]/55">{t.exampleLabel}</p>
                <p className="km-led text-lg mt-1">{s.formula}</p>
              </div>

              <ul className="mt-8 space-y-2">
                {s.bullets.map((b, j) => (
                  <li key={j} className="flex items-baseline gap-3 text-[14.5px] text-[#F2EDE3]/75">
                    <span className="km-mono-eyebrow text-[#F2EDE3]/55">→</span>
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            </Reveal>
          ))}
        </div>

        <div className="mt-12 grid md:grid-cols-3 gap-6 text-center md:text-left">
          {t.stats.map((stat, i) => (
            <div key={i} className="border-t border-[rgba(242,237,227,0.18)] pt-5">
              <p className="km-display text-5xl text-[#F2EDE3]">
                {stat.value}
              </p>
              <p className="km-mono-eyebrow text-[#F2EDE3]/55 mt-2">{stat.label}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
