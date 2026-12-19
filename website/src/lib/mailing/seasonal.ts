// Kalendarz kampanii sezonowych (matura, wrzesien, probne matury, Mikolajki,
// Swieta) + kampania dla rodzicow.
//
// Ten modul NICZEGO nie wysyla. Flow "seasonal-calendar" (flows/seasonal.ts)
// raz dziennie sprawdza, czy zbliza sie planowana wysylka, i wtedy tworzy
// SZKIC newslettera w tabeli szkicow MCP (lib/mcp/newsletterDrafts.ts) ze
// statusem "awaiting_approval". Wysylke uruchamia wylacznie wlasciciel
// w panelu (Newsletter → Szkice → Zatwierdz) — tak samo jak szkice z MCP.
//
// Black Friday celowo NIE ma w kalendarzu (decyzja wlasciciela).
//
// Zasady tresci: merytorycznie dla maturzystow, bez falszywej presji (zadnych
// "ostatnich sztuk", odliczania do konca promocji itp.). KalkMate NIE jest
// dozwolony na maturze — piszemy to wprost: sluzy do nauki w domu.

import { prisma } from "@/lib/db";
import type { CampaignContent } from "@/lib/newsletter";
import { createDraft, mcpAudience, requestApproval, type NewsletterDraft } from "@/lib/mcp/newsletterDrafts";

export const SEASONAL_FLOW_ID = "seasonal-calendar";

// === Konfiguracja (MailingFlow.config, edytowalna przez setFlowConfig) ===

export interface SeasonalConfig {
  /** Data rozpoczecia matury majowej per rok (YYYY-MM-DD). Brak wpisu na dany
   *  rok = wydarzenia maturalne tego roku sa pomijane (nie zgadujemy dat CKE). */
  maturaStart: Record<string, string>;
  /** Daty probnych matur, klucz "RRRR-12" / "RRRR-03" → YYYY-MM-DD. */
  mockExams: Record<string, string>;
  /** Domyslny dzien probnej matury (MM-DD), gdy brak wpisu w mockExams. */
  mockDefaultDecember: string;
  mockDefaultMarch: string;
  /** Ile dni przed planowana wysylka tworzymy szkic (czas na akceptacje). */
  draftLeadDays: number;
  /** Id wydarzen wylaczonych przez wlasciciela (np. ["mikolajki"]). */
  disabledEvents: string[];
}

export const DEFAULT_SEASONAL_CONFIG: SeasonalConfig = {
  maturaStart: { "2027": "2027-05-04" },
  mockExams: {},
  // Orientacyjnie — szkoly i CKE ustalaja probne terminy co roku inaczej.
  // Podmien w configu flow, gdy znasz termin (klucz np. "2027-03").
  mockDefaultDecember: "12-08",
  mockDefaultMarch: "03-16",
  draftLeadDays: 7,
  disabledEvents: [],
};

// === Daty (dni kalendarzowe w Europe/Warsaw, arytmetyka na UTC) ===

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MD_RE = /^\d{2}-\d{2}$/;

export function warsawToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Warsaw" }).format(now);
}

function toUtc(d: string): number {
  return Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
}

export function addDays(d: string, days: number): string {
  return new Date(toUtc(d) + days * 86_400_000).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to) - toUtc(from)) / 86_400_000);
}

function validDate(d: unknown): d is string {
  return typeof d === "string" && DATE_RE.test(d) && !Number.isNaN(toUtc(d)) && addDays(d, 0) === d;
}

export function fmtPl(d: string): string {
  return new Intl.DateTimeFormat("pl-PL", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" })
    .format(new Date(toUtc(d)));
}

// === Wydarzenia ===

export type SeasonalAudience = "students" | "parents" | "gift";

export interface EventCtx {
  year: number;           // rok wydarzenia (np. rok matury, rok wrzesnia)
  sendDate: string;       // planowana wysylka (YYYY-MM-DD)
  anchorDate: string;     // data, do ktorej sie odnosimy (matura, probna, 6.12...)
}

export interface SeasonalEventDef {
  id: string;
  name: string;           // do panelu / notatki szkicu
  audience: SeasonalAudience;
  /** Planowana wysylka + data odniesienia dla roku; null = brak danych (pomijamy). */
  schedule: (year: number, cfg: SeasonalConfig) => { sendDate: string; anchorDate: string } | null;
  content: (ctx: EventCtx) => CampaignContent;
}

export interface SeasonalOccurrence {
  event: SeasonalEventDef;
  ctx: EventCtx;
  refKey: string;         // `${eventId}:${year}` — jeden szkic per wydarzenie per rok
}

const SITE = "https://kalkmate.pl";

function maturaDate(year: number, cfg: SeasonalConfig): string | null {
  const d = cfg.maturaStart?.[String(year)];
  return validDate(d) ? d : null;
}

function mockDate(year: number, month: "12" | "03", cfg: SeasonalConfig): string {
  const own = cfg.mockExams?.[`${year}-${month}`];
  if (validDate(own)) return own;
  const md = month === "12" ? cfg.mockDefaultDecember : cfg.mockDefaultMarch;
  const fallback = month === "12" ? DEFAULT_SEASONAL_CONFIG.mockDefaultDecember : DEFAULT_SEASONAL_CONFIG.mockDefaultMarch;
  const d = `${year}-${MD_RE.test(md) ? md : fallback}`;
  return validDate(d) ? d : `${year}-${fallback}`;
}

function beforeMatura(days: number) {
  return (year: number, cfg: SeasonalConfig) => {
    const m = maturaDate(year, cfg);
    return m ? { sendDate: addDays(m, -days), anchorDate: m } : null;
  };
}

const fixed = (md: string, anchorMd = md) => (year: number) => ({ sendDate: `${year}-${md}`, anchorDate: `${year}-${anchorMd}` });

// Wspolny, uczciwy dopisek o zasadach egzaminu.
const EXAM_RULE =
  "**Ważne:** na samej maturze wolno mieć tylko prosty kalkulator — KalkMate (ani żadne inne urządzenie z AI czy łącznością) nie jest dozwolony na egzaminie. To narzędzie do nauki w domu: pomaga zrozumieć zadanie, zanim usiądziesz do arkusza.";

// --- Szablony dla rodzicow (eksportowane — uzywane tez na /dla-rodzicow) ---

export const PARENT_TEMPLATES = {
  beforeMatura: (ctx: EventCtx): CampaignContent => ({
    subject: "Matura za kilka miesięcy — jak wesprzeć dziecko bez stresu (i bez fortuny)",
    preheader: "Konkretny plan, rozsądne koszty i uczciwie o tym, czym KalkMate jest, a czym nie.",
    eyebrow: "Dla rodziców",
    title: "Jak mądrze wesprzeć maturzystę w ostatnich miesiącach",
    body: [
      `Do matury (start ${fmtPl(ctx.anchorDate)}) zostało ok. ${daysBetween(ctx.sendDate, ctx.anchorDate)} dni. To dobry moment, żeby zamiast nerwowych zakupów w kwietniu ustalić z dzieckiem spokojny plan.`,
      "## Co realnie pomaga",
      "- **Regularne arkusze CKE** — jeden arkusz w tygodniu, rozwiązywany na czas, a potem analiza błędów z kluczem odpowiedzi.\n- **Szybka pomoc, gdy dziecko utknie** — największa strata czasu to godzina wpatrywania się w jedno zadanie.\n- **Sen i stały rytm dnia** — w ostatnich tygodniach liczą się bardziej niż nowy materiał.",
      "## Korepetycje czy KalkMate?",
      "Godzina korepetycji z matematyki, fizyki czy chemii to dziś często 80–150 zł — przy dwóch spotkaniach w tygodniu do matury robi się z tego kilka tysięcy złotych. KalkMate kosztuje jednorazowo mniej więcej tyle, co kilka takich lekcji, a w cenie jest pakiet tokenów AI na start: dziecko robi zdjęcie zadania i dostaje rozwiązanie krok po kroku, o 22:00 w niedzielę też.",
      "Nie zastąpi dobrego nauczyciela, który zna Twoje dziecko — ale świetnie wypełnia czas między lekcjami i pozwala skupić korepetycje na tym, co naprawdę trudne.",
      "## Bez rozpraszaczy",
      "To kalkulator, nie telefon: nie ma na nim mediów społecznościowych, gier ani powiadomień. Na co dzień działa jak zwykły kalkulator, a tryb AI otwiera się kodem.",
      EXAM_RULE,
    ].join("\n\n"),
    ctaText: "Przeczytaj więcej dla rodziców",
    ctaUrl: `${SITE}/dla-rodzicow`,
  }),
  september: (ctx: EventCtx): CampaignContent => ({
    subject: "Klasa maturalna od września — rozsądny plan na cały rok",
    preheader: "Jak rozłożyć naukę na 8 miesięcy i ile to może kosztować — bez presji.",
    eyebrow: "Dla rodziców",
    title: "Rok szkolny przed maturą: spokojny start",
    body: [
      `Rok szkolny ${ctx.year}/${ctx.year + 1} to dla maturzystów najważniejsze miesiące. Im wcześniej nauka stanie się zwykłym nawykiem, tym mniej stresu w maju.`,
      "## Plan, który działa",
      "- **Wrzesień–listopad:** domknięcie zaległości z poprzednich klas (dla wielu uczniów to funkcje, trygonometria i stechiometria).\n- **Grudzień–marzec:** próbne matury i arkusze z poprzednich lat — każdy błąd to wskazówka, co powtórzyć.\n- **Kwiecień:** powtórki, arkusze na czas, odpoczynek.",
      "## Koszty pod kontrolą",
      "Cotygodniowe korepetycje z dwóch przedmiotów przez cały rok szkolny to łatwo kilka tysięcy złotych. KalkMate to jednorazowy zakup: kalkulator z kamerą, który pokazuje rozwiązanie krok po kroku zadań z matematyki, fizyki, chemii i biologii. Dobrze sprawdza się jako uzupełnienie lekcji — albo jako sposób, by korepetycji było mniej.",
      "## Bez telefonu przy biurku",
      "Na kalkulatorze nie ma aplikacji, gier ani powiadomień — dziecko uczy się bez sięgania po telefon.",
      EXAM_RULE,
    ].join("\n\n"),
    ctaText: "KalkMate dla rodziców",
    ctaUrl: `${SITE}/dla-rodzicow`,
  }),
};

export const SEASONAL_EVENTS: SeasonalEventDef[] = [
  {
    id: "matura-100",
    name: "Matura −100 dni",
    audience: "students",
    schedule: beforeMatura(100),
    content: (ctx) => ({
      subject: "100 dni do matury — plan, który da się zrealizować",
      preheader: "Diagnoza, harmonogram tygodniowy i arkusze CKE. Bez paniki.",
      eyebrow: "100 dni do matury",
      title: "Sto dni to wciąż dużo czasu",
      body: [
        `Matura startuje ${fmtPl(ctx.anchorDate)}. Sto dni wystarczy, żeby realnie podnieść wynik — pod warunkiem, że wiesz, na czym się skupić.`,
        "## 1. Zrób diagnozę (ten tydzień)",
        "Rozwiąż jeden pełny arkusz CKE z poprzedniego roku z każdego przedmiotu, na czas. Sprawdź kluczem odpowiedzi i wypisz działy, w których tracisz najwięcej punktów.",
        "## 2. Ułóż harmonogram tygodniowy",
        "- 3–4 krótkie bloki nauki dziennie zamiast jednego maratonu w weekend\n- każdy tydzień: 2 działy z listy słabych punktów + 1 arkusz na czas\n- jeden dzień w tygodniu bez nauki — naprawdę",
        "## 3. Pracuj z kartą wzorów",
        "Na egzaminie dostaniesz „Wybrane wzory matematyczne” albo „Wybrane wzory i stałe fizykochemiczne”. Ćwicz z tą samą kartą już teraz — szybciej znajdziesz wzór, gdy liczy się każda minuta.",
        "## 30 zadań na start",
        "Przygotowaliśmy darmowy PDF z 30 zadaniami w stylu CKE (matematyka, fizyka, chemia) z pełnymi rozwiązaniami krok po kroku.",
        "A gdy utkniesz nad zadaniem z innego zbioru, KalkMate zrobi zdjęcie i pokaże rozwiązanie krok po kroku. " + EXAM_RULE,
      ].join("\n\n"),
      ctaText: "Pobierz 30 zadań maturalnych",
      ctaUrl: `${SITE}/materialy`,
    }),
  },
  {
    id: "rodzice-matura",
    name: "Rodzice — przed maturą",
    audience: "parents",
    schedule: beforeMatura(75),
    content: (ctx) => PARENT_TEMPLATES.beforeMatura(ctx),
  },
  {
    id: "matura-30",
    name: "Matura −30 dni",
    audience: "students",
    schedule: beforeMatura(30),
    content: (ctx) => ({
      subject: "30 dni do matury: powtórka z własnych błędów",
      preheader: "Najwięcej punktów zyskasz na zadaniach, które już raz źle rozwiązałeś.",
      eyebrow: "30 dni do matury",
      title: "Miesiąc na powtórkę — mądrze",
      body: [
        `Do ${fmtPl(ctx.anchorDate)} zostało 30 dni. Na tym etapie nowy materiał daje mniej niż utrwalenie tego, co już umiesz.`,
        "## Co robić teraz",
        "- **Arkusz na czas co 3–4 dni** — pełne 180 minut, w ciszy, z kartą wzorów i prostym kalkulatorem, jak na egzaminie.\n- **Zeszyt błędów** — każde źle rozwiązane zadanie przepisz i rozwiąż ponownie po tygodniu.\n- **Zapis rozwiązania** — egzaminator ocenia tok rozumowania. Pisz kolejne kroki, jednostki i odpowiedź zdaniem.\n- **Sen** — 7–8 godzin. Zmęczony mózg gubi punkty na prostych rachunkach.",
        "## Gdy utkniesz",
        "Nie siedź godzinę nad jednym zadaniem. Zaznacz je, przejdź dalej, wróć później — albo sprawdź rozwiązanie krok po kroku i zrozum, w którym miejscu tok myślenia się rozjechał. Do tego służy KalkMate w domu.",
        EXAM_RULE,
      ].join("\n\n"),
      ctaText: "Darmowe zadania z rozwiązaniami",
      ctaUrl: `${SITE}/materialy`,
    }),
  },
  {
    id: "matura-7",
    name: "Matura −7 dni",
    audience: "students",
    schedule: beforeMatura(7),
    content: (ctx) => ({
      subject: "Tydzień do matury — spokojna checklista",
      preheader: "Co spakować, czego nie zabierać i jak przespać ostatnie noce.",
      eyebrow: "7 dni do matury",
      title: "Ostatni tydzień: mniej nauki, więcej spokoju",
      body: [
        `Matura zaczyna się ${fmtPl(ctx.anchorDate)}. W tym tygodniu nie musisz nadrabiać wszystkiego — ważniejsze jest, żeby przyjść wyspanym i bez stresu organizacyjnego.`,
        "## Checklista na dzień egzaminu",
        "- dokument tożsamości ze zdjęciem\n- czarny długopis (najlepiej dwa)\n- prosty kalkulator — tam, gdzie jest dozwolony (np. matematyka, fizyka, chemia, biologia)\n- linijka, a na matematykę także cyrkiel\n- woda w przezroczystej butelce, jeśli szkoła pozwala",
        "Sprawdź godziny swoich egzaminów w harmonogramie CKE i w komunikacie Twojej szkoły.",
        "## Czego NIE zabierać",
        "Telefonu, smartwatcha ani żadnych urządzeń z łącznością — w tym KalkMate. Zostaw go w domu: na egzaminie dozwolony jest wyłącznie prosty kalkulator, a wniesienie niedozwolonego urządzenia może skończyć się unieważnieniem egzaminu.",
        "## Ostatnie dni",
        "- jeden lekki arkusz albo powtórka zeszytu błędów zamiast nowych działów\n- stałe godziny snu\n- dzień przed egzaminem: krótka powtórka, spacer, wcześnie spać",
        "Trzymamy kciuki!",
      ].join("\n\n"),
      ctaText: "Zadania do ostatniej powtórki",
      ctaUrl: `${SITE}/materialy`,
    }),
  },
  {
    id: "wrzesien",
    name: "Powrót do szkoły (wrzesień)",
    audience: "students",
    schedule: fixed("09-01"),
    content: (ctx) => ({
      subject: `Klasa maturalna ${ctx.year}/${ctx.year + 1}: jak zacząć, żeby w maju było łatwiej`,
      preheader: "Informator CKE, plan na cały rok i darmowe zadania na start.",
      eyebrow: "Nowy rok szkolny",
      title: "Matura zaczyna się we wrześniu",
      body: [
        "Wakacje się skończyły, a przed Tobą rok, który kończy się maturą. Dobra wiadomość: kilka prostych nawyków od września daje więcej niż wkuwanie w kwietniu.",
        "## Na start",
        "- **Przeczytaj informator CKE** ze swoich przedmiotów — zobaczysz, jakie typy zadań się powtarzają.\n- **Zrób listę zaległości** z poprzednich klas: funkcje, trygonometria, stechiometria, kinematyka to częste dziury.\n- **Ustal stały rytm**: 30–45 minut dziennie na przedmioty maturalne, od poniedziałku do piątku.",
        "## Plan na rok",
        "- wrzesień–listopad: zaległości i podstawy\n- grudzień–marzec: próbne matury i arkusze z poprzednich lat\n- kwiecień: powtórki na czas",
        "Na rozgrzewkę: darmowy PDF z 30 zadaniami w stylu CKE z rozwiązaniami krok po kroku.",
        "Gdy zadanie domowe nie chce wyjść, KalkMate pokaże rozwiązanie krok po kroku, żebyś zrozumiał metodę. " + EXAM_RULE,
      ].join("\n\n"),
      ctaText: "Pobierz 30 zadań",
      ctaUrl: `${SITE}/materialy`,
    }),
  },
  {
    id: "rodzice-wrzesien",
    name: "Rodzice — wrzesień",
    audience: "parents",
    schedule: fixed("09-08"),
    content: (ctx) => PARENT_TEMPLATES.september(ctx),
  },
  {
    id: "proba-grudzien",
    name: "Próbna matura (grudzień)",
    audience: "students",
    schedule: (year, cfg) => {
      const m = mockDate(year, "12", cfg);
      return { sendDate: addDays(m, -7), anchorDate: m };
    },
    content: mockContent("grudniowa"),
  },
  {
    id: "proba-marzec",
    name: "Próbna matura (marzec)",
    audience: "students",
    schedule: (year, cfg) => {
      const m = mockDate(year, "03", cfg);
      return { sendDate: addDays(m, -7), anchorDate: m };
    },
    content: mockContent("marcowa"),
  },
  {
    id: "mikolajki",
    name: "Mikołajki",
    audience: "gift",
    schedule: fixed("12-01", "12-06"),
    content: () => ({
      subject: "Pomysł na Mikołajki dla maturzysty",
      preheader: "Prezent, który przyda się przez cały rok nauki.",
      eyebrow: "Mikołajki",
      title: "Prezent, który pomaga w nauce",
      body: [
        "Szukasz prezentu na 6 grudnia dla kogoś, kto w tym roku pisze maturę? KalkMate to kalkulator z kamerą: robi zdjęcie zadania z matematyki, fizyki, chemii lub biologii i pokazuje rozwiązanie krok po kroku — tak, żeby dało się zrozumieć metodę, a nie tylko przepisać wynik.",
        "- działa jak zwykły kalkulator, a tryb AI otwiera się własnym kodem\n- bez aplikacji, gier i powiadomień — nie rozprasza jak telefon\n- w zestawie pakiet tokenów AI na start",
        "Czas realizacji i dostawy sprawdzisz przy zamówieniu — każdy egzemplarz jest personalizowany, więc nie zostawiaj zamówienia na ostatnią chwilę.",
        EXAM_RULE,
      ].join("\n\n"),
      ctaText: "Zobacz KalkMate",
      ctaUrl: `${SITE}/#kup-teraz`,
    }),
  },
  {
    id: "swieta",
    name: "Święta Bożego Narodzenia",
    audience: "gift",
    schedule: fixed("12-10", "12-24"),
    content: () => ({
      subject: "Święta przed maturą: odpoczynek, jeden arkusz i pomysł na prezent",
      preheader: "Jak wykorzystać przerwę świąteczną bez psucia sobie świąt.",
      eyebrow: "Święta",
      title: "Przerwa świąteczna z głową",
      body: [
        "Przerwa świąteczna to ostatni dłuższy oddech przed maturą. Odpocznij — naprawdę — ale jeśli chcesz wykorzystać kilka godzin, oto prosty plan:",
        "- jeden arkusz CKE z poprzedniego roku z przedmiotu, którego boisz się najbardziej\n- przejrzenie błędów z próbnej matury\n- lista 3 działów do ogarnięcia w styczniu",
        "## Prezent dla maturzysty",
        "Jeśli szukasz prezentu pod choinkę dla ucznia klasy maturalnej, KalkMate pomaga w nauce przez cały rok: zdjęcie zadania → rozwiązanie krok po kroku z matematyki, fizyki, chemii i biologii. Czas realizacji i dostawy sprawdzisz przy zamówieniu.",
        EXAM_RULE,
        "Spokojnych Świąt!",
      ].join("\n\n"),
      ctaText: "Darmowe zadania na przerwę",
      ctaUrl: `${SITE}/materialy`,
    }),
  },
];

function mockContent(label: "grudniowa" | "marcowa") {
  return (ctx: EventCtx): CampaignContent => ({
    subject: `Próbna matura ${label === "grudniowa" ? "w grudniu" : "w marcu"} — jak wyciągnąć z niej maksimum`,
    preheader: "Próbna matura to diagnoza, nie wyrok. Najważniejsze dzieje się po niej.",
    eyebrow: "Próbna matura",
    title: "Próbna matura to mapa, nie ocena",
    body: [
      `Około ${fmtPl(ctx.anchorDate)} wiele szkół organizuje ${label} próbną maturę. Wynik nie liczy się do świadectwa — za to pokazuje dokładnie, gdzie tracisz punkty.`,
      "## Przed",
      "- rozwiąż jeden arkusz na czas, żeby oswoić się z 180 minutami\n- przygotuj się jak na prawdziwy egzamin: karta wzorów, prosty kalkulator, czarny długopis",
      "## Po (to najważniejsze)",
      "- porównaj swoje rozwiązania z kluczem odpowiedzi i zasadami oceniania\n- każde zadanie podpisz: „nie umiem”, „pomyłka rachunkowa” albo „zabrakło czasu”\n- z kategorii „nie umiem” zrób listę działów na najbliższe tygodnie",
      "Przy analizie błędów KalkMate pokaże w domu pełne rozwiązanie krok po kroku, żebyś zobaczył, w którym miejscu rozumowanie się rozjechało. " + EXAM_RULE,
    ].join("\n\n"),
    ctaText: "30 zadań z rozwiązaniami",
    ctaUrl: `${SITE}/materialy`,
  });
}

// === Wyliczanie wystapien ===

/** Wszystkie wystapienia wydarzen w latach [rok−1, rok+1] (wlaczone w configu). */
export function occurrences(today: string, cfg: SeasonalConfig): SeasonalOccurrence[] {
  const y = Number(today.slice(0, 4));
  const disabled = new Set(cfg.disabledEvents ?? []);
  const out: SeasonalOccurrence[] = [];
  for (const year of [y - 1, y, y + 1]) {
    for (const event of SEASONAL_EVENTS) {
      if (disabled.has(event.id)) continue;
      const s = event.schedule(year, cfg);
      if (!s) continue;
      out.push({ event, ctx: { year, ...s }, refKey: `${event.id}:${year}` });
    }
  }
  return out.sort((a, b) => a.ctx.sendDate.localeCompare(b.ctx.sendDate));
}

/** Wydarzenia, dla ktorych DZIS jest okno tworzenia szkicu: [wysylka − lead, wysylka]. */
export function dueOccurrences(today: string, cfg: SeasonalConfig): SeasonalOccurrence[] {
  const lead = Math.max(0, Math.min(60, Math.floor(Number(cfg.draftLeadDays) || 0)));
  return occurrences(today, cfg).filter((o) => {
    const d = daysBetween(today, o.ctx.sendDate);
    return d >= 0 && d <= lead;
  });
}

/** Najblizsze wydarzenie z wysylka dzis lub pozniej (do podgladu). */
export function nextOccurrence(today: string, cfg: SeasonalConfig): SeasonalOccurrence | null {
  return occurrences(today, cfg).find((o) => o.ctx.sendDate >= today) ?? null;
}

// === Szkice (idempotencja: jeden szkic per wydarzenie per rok) ===

// Tabela szkicow MCP nie ma kolumny na klucz idempotencji (a lib/mcp nie
// ruszamy), wiec trzymamy mapowanie refKey -> draftId osobno. INSERT OR IGNORE
// na PRIMARY KEY = atomowy "claim" (rownolegle crony nie zrobia 2 szkicow).
let _tableReady = false;
export async function ensureSeasonalTable(): Promise<void> {
  if (_tableReady) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "SeasonalDraft" (
      "refKey"    TEXT PRIMARY KEY,
      "eventId"   TEXT NOT NULL,
      "year"      INTEGER NOT NULL,
      "sendDate"  TEXT NOT NULL,
      "draftId"   TEXT,
      "createdAt" TEXT NOT NULL
    )`);
  _tableReady = true;
}

export function _resetSeasonalTableCache(): void {
  _tableReady = false;
}

export async function seasonalDraftFor(refKey: string): Promise<string | null> {
  await ensureSeasonalTable();
  const rows = await prisma.$queryRaw<{ draftId: string | null }[]>`
    SELECT "draftId" FROM "SeasonalDraft" WHERE "refKey" = ${refKey} LIMIT 1`;
  return rows.length ? rows[0].draftId ?? "" : null;
}

/** Tworzy szkic (awaiting_approval) dla wystapienia, jesli jeszcze go nie ma. */
export async function createSeasonalDraft(o: SeasonalOccurrence): Promise<NewsletterDraft | null> {
  await ensureSeasonalTable();
  const claim = await prisma.$executeRaw`
    INSERT OR IGNORE INTO "SeasonalDraft" ("refKey", "eventId", "year", "sendDate", "createdAt")
    VALUES (${o.refKey}, ${o.event.id}, ${o.ctx.year}, ${o.ctx.sendDate}, ${new Date().toISOString()})`;
  if (Number(claim) !== 1) return null;
  try {
    const content = o.event.content(o.ctx);
    // Odbiorcy: zawsze tylko ze zgoda marketingowa (mcpAudience wymusza consentOnly).
    const draft = await createDraft(content, mcpAudience({}), SEASONAL_FLOW_ID);
    const note =
      `Kalendarz sezonowy: ${o.event.name} (${o.ctx.year}). Planowana wysyłka: ${fmtPl(o.ctx.sendDate)}. ` +
      `Odbiorcy: ${o.event.audience === "parents" ? "rodzice" : o.event.audience === "gift" ? "kupujący prezent" : "maturzyści"}. ` +
      "Treść dotyczy polskiej matury — rozważ zawężenie odbiorców do PL przed zatwierdzeniem.";
    const awaiting = (await requestApproval(draft.id, note)) ?? draft;
    await prisma.$executeRaw`UPDATE "SeasonalDraft" SET "draftId" = ${awaiting.id} WHERE "refKey" = ${o.refKey}`;
    return awaiting;
  } catch (e) {
    // Zwolnij claim, zeby nastepny przebieg sprobowal ponownie.
    await prisma.$executeRaw`DELETE FROM "SeasonalDraft" WHERE "refKey" = ${o.refKey} AND "draftId" IS NULL`;
    throw e;
  }
}

/** Jeden przebieg kalendarza (bez wysylki). Zwraca liczbe utworzonych szkicow. */
export async function runSeasonalCalendar(cfg: SeasonalConfig, now: Date = new Date()): Promise<NewsletterDraft[]> {
  const today = warsawToday(now);
  const created: NewsletterDraft[] = [];
  for (const o of dueOccurrences(today, cfg)) {
    try {
      const d = await createSeasonalDraft(o);
      if (d) created.push(d);
    } catch (e) {
      console.error(`[seasonal] szkic ${o.refKey} nieudany:`, (e as Error)?.message);
    }
  }
  return created;
}

/** Normalizacja configu z bazy (bledne typy → domyslne). */
export function normalizeSeasonalConfig(raw: Partial<SeasonalConfig> | null | undefined): SeasonalConfig {
  const c = { ...DEFAULT_SEASONAL_CONFIG, ...(raw ?? {}) };
  const obj = (v: unknown, d: Record<string, string>) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, string>) : d);
  return {
    maturaStart: obj(c.maturaStart, DEFAULT_SEASONAL_CONFIG.maturaStart),
    mockExams: obj(c.mockExams, {}),
    mockDefaultDecember: MD_RE.test(String(c.mockDefaultDecember)) ? c.mockDefaultDecember : DEFAULT_SEASONAL_CONFIG.mockDefaultDecember,
    mockDefaultMarch: MD_RE.test(String(c.mockDefaultMarch)) ? c.mockDefaultMarch : DEFAULT_SEASONAL_CONFIG.mockDefaultMarch,
    draftLeadDays: Number.isFinite(Number(c.draftLeadDays)) ? Number(c.draftLeadDays) : DEFAULT_SEASONAL_CONFIG.draftLeadDays,
    disabledEvents: Array.isArray(c.disabledEvents) ? c.disabledEvents.map(String) : [],
  };
}
