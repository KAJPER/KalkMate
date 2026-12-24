import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { AI_MODEL_IDS, getCostMultiplier, modelSupportsVision, resolveModelId } from "@/lib/aiModels";
import {
  effectiveTokensFromUsage,
  estimateInputTokens,
  estimateReservation,
  reserveTokens,
  settleTokens,
  refundTokens,
  readTokenBalance,
} from "@/lib/aiCost";
import { MIN_TOKENS_FOR_AI } from "@/lib/tokenGrants";
import { pushInBackground } from "@/lib/adminPush";
import { notifyLowBalanceIfCrossed } from "@/lib/customerPush";
import { rateLimit } from "@/lib/rate-limit";
import { parseTransport, recordDeviceTransport, recordSolveTransport } from "@/lib/deviceTransport";
import { checkRentalLock } from "@/lib/deviceRental";
import { verifyDeviceAuth } from "@/lib/device-auth";
import { saveCapture } from "@/lib/captures";
import { recordSolveFigures } from "@/lib/solveFigures";
import { FIGURE_RULES, figureLineToWire, isFigureLine } from "@/lib/figures";

// Endpoint dla kalkulatora ESP32 — rozwiązywanie zadań przez AI
// POST /api/device/solve
// Headers: x-api-key: <CALCULATOR_API_KEY>, x-device-id: <MAC 12 hex>,
//          x-device-token: <token z /register> (wymagany gdy device ma token w DB;
//          przy DEVICE_AUTH_STRICT=1 zawsze), x-license-key: <licenseCode> (ignorowany przy autoryzacji — model tokenowy),
//          x-request-id: <8-64 [A-Za-z0-9_-]> (opcjonalny, idempotencja ponowien — K3),
//          x-ai-effort: minimal|low|medium|high (opcjonalny, fw >= 2.2.9 — dlugosc
//          "myslenia" modelu; brak = SOLVE_REASONING_EFFORT z env albo domyslne),
//          x-resp-stream: 1 (opcjonalny, nowy firmware — tryb "keepalive": gdy
//          rozwiazanie trwa > ~3 s, serwer od razu odpowiada HTTP 200 i co 10 s
//          wysyla spacje, a na koncu JSON z polem "status" = prawdziwy kod;
//          patrz respondSolve). Bez naglowka — zachowanie jak dotad.
//          x-figures: 1 (opcjonalny — kalkulator umie pokazac rysunek: linia
//          "@IMG <szer> <wys> <base64 XBM>" w tresci rozwiazania, lib/figures).
//          x-transport: wifi|ble, x-relay-app: <platforma>/<wersja> (fw >= 3.0.0,
//          "Internet przez telefon" — tylko statystyka, lib/deviceTransport.ts).
// Body (JSON):
//   { mode: "text", text: "treść zadania" }
//   { mode: "image", image: "<base64 JPEG>", mimeType: "image/jpeg" }
// albo multipart/form-data z polem "image" (binarny JPEG).
// Response:
//   { ok: true, solution: "..." }
//   { ok: false, error: "..." }   (komunikat trafia na OLED — ASCII, < 64 znakow)
//   W trybie x-resp-stream: " " ... " " { ...to samo..., status: <kod HTTP> }

const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;
const OPENROUTER_DEFAULT_MODEL = process.env.OPENROUTER_DEFAULT_MODEL || "google/gemini-3.1-pro-preview";
const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

// UWAGA: OpenRouter rezerwuje srodki pod max_tokens PRZED policzeniem
// realnego zuzycia, a my rezerwujemy pod max_tokens saldo usera. Kalkulator
// trzyma teraz ~96 KB odpowiedzi w PSRAM, wiec 18000 miesci dlugie rozwiazania
// razem z tokenami "myslenia" modeli rozumujacych (Gemini 2.5 Pro liczy je do
// max_tokens). Userzy z mniejszym saldem dostaja nizszy limit (adaptacyjna
// rezerwacja w processSolve). Nadpisywalne env SOLVE_MAX_TOKENS.
const SOLVE_MAX_TOKENS = (() => {
  const n = parseInt(process.env.SOLVE_MAX_TOKENS || "", 10);
  return Number.isFinite(n) && n >= 1000 ? Math.min(n, 32000) : 18000;
})();
// Minimalny sensowny limit odpowiedzi przy adaptacyjnej rezerwacji — ponizej
// tego odpowiedz bylaby ucieta w polowie, wiec lepiej 402.
const SOLVE_MIN_OUTPUT_TOKENS = 2000;
// Timeout upstream. Przy 18000 tokenow generacja trwa 2-4 min. Firmware z
// x-resp-stream czeka dzieki keepalive; stary firmware (timeout HTTP ~65 s)
// rozlacza sie, ale wynik i tak trafia do cache idempotencji, wiec ponowienie
// z tym samym x-request-id dostaje gotowa odpowiedz bez ponownego pobrania tokenow.
const UPSTREAM_TIMEOUT_MS = 240_000;

// Dlugosc "myslenia" modeli rozumujacych (OpenRouter reasoning.effort:
// minimal | low | medium | high). Modele myslace (np. Gemini 3.1 Pro) przez
// wiekszosc czasu odpowiedzi nic nie pisza — przy streamingu na kalkulator
// tresc pojawia sie dopiero po tej fazie. Nizszy poziom = szybszy start,
// ale przy trudnych zadaniach moze spasc dokladnosc. Brak zmiennej =
// domyslne zachowanie modelu (jak dotad).
// Kalkulator (fw >= 2.2.9, Ustawienia -> "Myslenie AI") moze nadpisac to
// naglowkiem x-ai-effort; "Auto" na kalkulatorze = brak naglowka.
const REASONING_EFFORTS = ["minimal", "low", "medium", "high"];
const SOLVE_REASONING_EFFORT = (() => {
  const v = (process.env.SOLVE_REASONING_EFFORT || "").trim().toLowerCase();
  return REASONING_EFFORTS.includes(v) ? v : "";
})();

const UPSTREAM_ERROR_MSG = "Serwis AI chwilowo niedostepny. Sprobuj ponownie.";
const EMPTY_ANSWER_MSG = "Brak odpowiedzi AI. Sprobuj ponownie.";
const DB_ERROR_MSG = "Blad bazy danych. Sprobuj ponownie.";

interface OpenRouterResult {
  ok: boolean;
  status: number;
  solution: string | null;
  detail: string;
  tokensUsed: number;
  costUsd: number;
  finishReason: string | null;
}

async function callOpenRouter(
  model: string,
  systemPrompt: string,
  mode: string,
  text: string,
  base64Data: string | null,
  imgMime: string,
  maxTokens: number,
  onDelta?: (text: string) => void,
  reasoningEffort = "",
): Promise<OpenRouterResult> {
  type ContentPart =
    | { type: "text"; text: string | undefined }
    | { type: "image_url"; image_url: { url: string } };
  const content: ContentPart[] = [];
  if (mode === "text") {
    content.push({ type: "text", text });
  } else {
    content.push({ type: "text", text: "Rozwiąż zadanie z tego zdjęcia." });
    content.push({
      type: "image_url",
      image_url: { url: `data:${imgMime};base64,${base64Data}` },
    });
  }
  let res: Response;
  try {
    // Celowo BEZ request.signal: rozlaczenie klienta (timeout firmware) nie
    // przerywa przetwarzania — retry z tym samym x-request-id dostanie wynik.
    res = await fetch(OPENROUTER_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${OPENROUTER_API_KEY}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "https://kalkmate.pl",
        "X-Title": "KalkMate",
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content },
        ],
        temperature: 0.2,
        max_tokens: maxTokens,
        // Streaming (x-resp-stream: 2): tresc w kawalkach SSE, koszt w ostatnim
        // kawalku (usage.include) — rozliczenie tokenow jak bez streamingu.
        ...(onDelta ? { stream: true, usage: { include: true } } : {}),
        ...(reasoningEffort ? { reasoning: { effort: reasoningEffort } } : {}),
      }),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch (e) {
    const err = e as { name?: string; message?: string };
    const timedOut = err?.name === "TimeoutError" || err?.name === "AbortError";
    return {
      ok: false, status: 0, solution: null,
      detail: timedOut ? `timeout ${UPSTREAM_TIMEOUT_MS} ms` : String(err?.message || e).slice(0, 200),
      tokensUsed: 0, costUsd: 0, finishReason: null,
    };
  }
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    let detail = t.slice(0, 200);
    try {
      const j = JSON.parse(t);
      if (j?.error?.message) detail = String(j.error.message).slice(0, 200);
    } catch {
      // Cialo bledu upstream nie jest JSON-em (np. strona HTML z proxy) —
      // detail zostaje surowym tekstem; sam blad HTTP loguje wywolujacy.
      console.warn(`[solve] OpenRouter HTTP ${res.status}: cialo bledu nie jest JSON`);
    }
    return { ok: false, status: res.status, solution: null, detail, tokensUsed: 0, costUsd: 0, finishReason: null };
  }
  if (onDelta && res.body) return readOpenRouterStream(res.body, onDelta);
  const data = await res.json().catch(() => null);
  const choice = data?.choices?.[0];
  const finishReason = typeof choice?.finish_reason === "string" ? choice.finish_reason : null;
  const sol = choice?.message?.content;
  const solution = typeof sol === "string" && sol.trim() ? sol.trim() : null;
  const tokensUsed: number = Number(data?.usage?.total_tokens) || 0;
  const costUsd: number = Number(data?.usage?.cost) || 0;
  return { ok: true, status: 200, solution, detail: data ? "" : "invalid JSON", tokensUsed, costUsd, finishReason };
}

// Odczyt odpowiedzi SSE z OpenRouter (stream: true). Linie "data: {...}",
// komentarze ": OPENROUTER PROCESSING" (pomijane), koniec "data: [DONE]".
// Kazdy kawalek tresci (choices[0].delta.content) idzie do onDelta; usage
// (z kosztem) przychodzi w ostatnim kawalku.
async function readOpenRouterStream(
  body: ReadableStream<Uint8Array>,
  onDelta: (text: string) => void,
): Promise<OpenRouterResult> {
  const reader = body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  let content = "";
  let finishReason: string | null = null;
  let tokensUsed = 0;
  let costUsd = 0;
  let errorDetail = "";
  const handle = (line: string) => {
    if (!line.startsWith("data:")) return;
    const payload = line.slice(5).trim();
    if (!payload || payload === "[DONE]") return;
    type SseChunk = {
      error?: { message?: string } | string;
      choices?: { delta?: { content?: unknown }; finish_reason?: unknown }[];
      usage?: { total_tokens?: unknown; cost?: unknown };
    };
    let j: SseChunk;
    try { j = JSON.parse(payload) as SseChunk; } catch { return; }
    if (j?.error) errorDetail = String(typeof j.error === "string" ? j.error : j.error.message || "error").slice(0, 200);
    const ch = j?.choices?.[0];
    const delta = ch?.delta?.content;
    if (typeof delta === "string" && delta) {
      content += delta;
      try { onDelta(delta); } catch (e) { console.error("[solve] onDelta:", e); }
    }
    if (typeof ch?.finish_reason === "string") finishReason = ch.finish_reason;
    if (j?.usage) {
      tokensUsed = Number(j.usage.total_tokens) || tokensUsed;
      costUsd = Number(j.usage.cost) || costUsd;
    }
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i: number;
      while ((i = buf.indexOf("\n")) >= 0) {
        handle(buf.slice(0, i).replace(/\r$/, ""));
        buf = buf.slice(i + 1);
      }
    }
    buf += dec.decode();
    if (buf) handle(buf);
  } catch (e) {
    const err = e as { name?: string; message?: string };
    const timedOut = err?.name === "TimeoutError" || err?.name === "AbortError";
    return {
      ok: false, status: 0, solution: null,
      detail: timedOut ? `timeout ${UPSTREAM_TIMEOUT_MS} ms (stream)` : String(err?.message || e).slice(0, 200),
      tokensUsed, costUsd, finishReason,
    };
  }
  if (errorDetail && !content.trim()) {
    return { ok: false, status: 502, solution: null, detail: errorDetail, tokensUsed, costUsd, finishReason: finishReason ?? "error" };
  }
  const solution = content.trim() ? content.trim() : null;
  return { ok: true, status: 200, solution, detail: errorDetail, tokensUsed, costUsd, finishReason };
}

// === Strumien tresci rozwiazania do kalkulatora (x-resp-stream: 2) ==========
// processSolve wrzuca tu gotowe linie (juz po normalizeForCalc), a respondSolve
// wysyla je kalkulatorowi na biezaco. Kanal pamieta cala historie, wiec
// odpowiedz podlaczona pozniej (np. ponowienie z tym samym x-request-id
// w trakcie generowania) dostaje wszystko od poczatku.
class SolveTextChannel {
  private history = "";
  private listeners = new Set<(s: string) => void>();
  push(s: string): void {
    if (!s) return;
    this.history += s;
    for (const l of this.listeners) {
      try { l(s); } catch {}
    }
  }
  subscribe(fn: (s: string) => void): () => void {
    if (this.history) fn(this.history);
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }
}

// Dzieli strumien delt modelu na pelne linie i normalizuje kazda osobno
// (normalizeForCalc dziala liniowo — prompt zabrania LaTeX-a wielolinijkowego).
// Puste linie: bez wiodacych i bez dwoch pod rzad (jak \n{3,} -> \n\n).
class SolveLineEmitter {
  private pending = "";
  private started = false;
  private lastEmpty = false;
  constructor(private channel: SolveTextChannel, private mathFont: boolean, private math2d = false, private figures = false) {}
  add(delta: string): void {
    this.pending += delta;
    let i: number;
    while ((i = this.pending.indexOf("\n")) >= 0) {
      this.emit(this.pending.slice(0, i), true);
      this.pending = this.pending.slice(i + 1);
    }
  }
  end(): void {
    if (this.pending.trim()) this.emit(this.pending, false);
    this.pending = "";
  }
  private emit(raw: string, newline: boolean): void {
    if (isFigureLine(raw)) {
      const img = this.figures ? figureLineToWire(raw) : "";
      if (!img) return;
      this.started = true;
      this.lastEmpty = false;
      this.channel.push(img + "\n");
      return;
    }
    // Znaki sterujace (w tym \x02 \x03 \x16 ramek) nie moga trafic do tresci.
    const norm = this.math2d ? normalizeForCalc2D(raw, this.mathFont) : normalizeForCalc(raw, this.mathFont);
    const line = norm.replace(/[\x00-\x09\x0B-\x1F\x7F]/g, "");
    if (!line) {
      if (!this.started || this.lastEmpty) return;
      this.lastEmpty = true;
      this.channel.push("\n");
      return;
    }
    this.started = true;
    this.lastEmpty = false;
    this.channel.push(newline ? line + "\n" : line);
  }
}

// Framing (przedmiot) — niezalezny od poziomu szczegolowosci (aiMode matura/raw).
const BASE_MATURA = `Jesteś ekspertem od polskiego egzaminu maturalnego (CKE). Rozwiązujesz zadania z matematyki, fizyki, chemii i biologii zgodnie ze standardami oceniania CKE. Stosuj poprawne wzory, jednostki i sensowne zaokrąglenia.`;
const BASE_RAW = `Jesteś dokładnym, pomocnym asystentem AI. Odpowiadasz po polsku na dowolne pytanie lub zadanie (nie tylko maturalne).`;

// Poziom szczegolowosci sterowany ustawieniem kalkulatora "Tryb rozwiazan"
// (kalkSettings.solveMode, wysylany w naglowku x-solve-mode):
//   0 = Szczegolowy, 1 = Tylko obliczenia, 2 = Tylko wynik.
const DETAIL_PROMPTS = [
  // 0 Szczegolowy
  `Rozwiąż zadanie KROK PO KROKU. Pokaż KAŻDY etap rozumowania oraz WSZYSTKIE obliczenia i przekształcenia — dokładnie tak, jak wymaga egzamin, by zdobyć PEŁNĄ punktację. Nie pomijaj kroków i NIE przeskakuj od razu do wyniku. Dla każdego działania zapisz: użyty wzór, podstawienie liczb i wynik działania, oraz krótko wyjaśnij co robisz. To kluczowe — uczeń musi pokazać pełne obliczenia. Na końcu wyraźnie: "Odpowiedź: ...".`,
  // 1 Tylko obliczenia
  `Pokaż obliczenia prowadzące do wyniku w schemacie: wzór → podstawienie liczb → wynik. Zwięźle, bez długiego opisu słownego, ale KAŻDE działanie widoczne. Na końcu: "Odpowiedź: ...".`,
  // 2 Tylko wynik
  `Podaj WYŁĄCZNIE końcowy wynik (z jednostką, jeśli dotyczy). Bez kroków, bez obliczeń, bez opisu.`,
];

const FORMAT_RULES = `Formatowanie pod mały ekran kalkulatora:
- NIE używaj LaTeX (żadnych \\frac, \\sqrt, \\(, \\[, $, \\boxed, \\begin) ani markdown (gwiazdek, #, |, tabel, pogrubień).
- Pisz matematykę zwykłym tekstem z symbolami Unicode: ułamek a/b, potęga x² lub x^n, pierwiastek √(x), mnożenie ·, oraz Δ, π, α, ≤, ≥, ≠, °, ± gdy trzeba.
- Każdy krok w osobnej linii. ZAWSZE dokończ całe rozwiązanie — nie przerywaj w połowie.`;

// fw >= 2.3.0 (MATH2D_FW): kalkulator rysuje wzory 2D (ulamki z kreska,
// pierwiastki, calki z granicami, sumy, lim, potegi/indeksy) z LaTeX-a
// miedzy $...$ — firmware src/solve_math2d.h. Tekst opisowy jak dotad.
const FORMAT_RULES_2D = `Formatowanie pod ekran kalkulatora (256×64 px). Kalkulator rysuje wzory jak w podręczniku: ułamki z kreską, pierwiastki, potęgi, indeksy, całki z granicami, sumy i granice (lim).
- KAŻDY wzór i każde wyrażenie matematyczne zapisz w LaTeX między pojedynczymi znakami $...$, np. $\\int_1^{\\infty} \\frac{dx}{x\\sqrt{1+x^2}} = \\lim_{b\\to\\infty} \\int_1^{b} \\frac{dx}{x\\sqrt{1+x^2}}$. Także krótkie wyrażenia w zdaniu, np. podstawienie $t = \\frac{1}{x}$.
- Wzór musi być w JEDNEJ linii: bez \\\\, \\begin{...}, align, tabel, $$ i \\boxed.
- Tekst opisowy pisz zwykłym tekstem, bez markdown (gwiazdek, #, tabel, pogrubień).
- Rozwiązanie dziel na ponumerowane kroki: w osobnej linii "1. Krótki opis kroku:", a pod nim wzory w osobnych liniach.
- Kolejne przekształcenia tego samego wyrażenia zapisuj jako ciąg równości połączony znakiem = (np. $\lim_{b\to\infty} \frac{1}{b} = 0$), a nie jako osobne wyrażenia bez znaku =. Długi ciąg możesz kontynuować w następnej linii zaczynając od =. Kalkulator sam łamie za długie wzory przed znakiem =.
- Granice z symbolem nieoznaczonym ($\left[\frac{\infty}{\infty}\right]$ lub $\left[\frac{0}{0}\right]$): nazwij symbol, zastosuj regułę de l'Hospitala i zaznacz ją literą H nad znakiem równości, np. $\lim_{b\to\infty} \frac{\ln b}{b} \overset{H}{=} \lim_{b\to\infty} \frac{\frac{1}{b}}{1} = \lim_{b\to\infty} \frac{1}{b} = 0$. Pochodne licznika i mianownika możesz podać w zdaniu, np. $(\ln b)' = \frac{1}{b}$.
- Na końcu osobna linia "Odpowiedź: ..." (wynik też w $...$).
- ZAWSZE dokończ całe rozwiązanie — nie przerywaj w połowie.`;

// Jezyk odpowiedzi — sterowany ustawieniem kalkulatora (kalkSettings.language),
// wysylanym w naglowku x-language: "pl" (domyslnie), "en", "de", "cs", "sk",
// "lt", "be", "es", "pt", "fr", "it" (te same kody co jezyki strony, lib/i18n.ts)
// oraz "ko" (koreanski — TYLKO jezyk kalkulatora, strona nie ma wersji
// koreanskiej; UI kalkulatora zostaje wtedy po angielsku, zmienia sie tylko
// jezyk odpowiedzi AI).
// Czeskie/slowackie/litewskie litery (á č ď ě ľ ĺ ň ŕ ř š ť ů ž ą ę ė į ų ū)
// oraz hiszpanskie/portugalskie/francuskie/wloskie (ñ ç ã õ é è ê à ù œ ...)
// leza w Latin-1 / Latin Extended-A — tak jak polskie ą/ł/ż, ktore font OLED
// (u8g2_font_6x12_te, zakres 32..701) ma i rysuje. Dlatego NIE zamieniamy ich
// na ASCII w normalizeForCalc.
// "be" (bialoruski): odpowiedz cyrylica (U+0400..U+04FF, w tym ў i apostrof ’).
// Font 6x12_te jej nie ma, ale ekran rozwiazania (fw 2.0.4+) rysuje cyrylice
// osobnym fontem — jak grecke litery — wiec tez jej NIE transliterujemy.
// "ko" (koreanski): odpowiedz hangulem (sylaby U+AC00..U+D7A3). Ekran
// rozwiazania (fw 2.1.7+) rysuje je osobnym fontem u8g2_font_gulim11_t_korean2
// (2350 najczestszych sylab, KS X 1001) — wiec tez NIE transliterujemy
// (zadnej latynizacji w normalizeForCalc).
const LANGUAGE_NAMES: Record<string, string> = {
  pl: "polskim",
  en: "angielskim (English)",
  de: "niemieckim (Deutsch)",
  cs: "czeskim (čeština)",
  sk: "słowackim (slovenčina)",
  lt: "litewskim (lietuvių kalba)",
  be: "białoruskim (беларуская мова), zapisanym cyrylicą — współczesna oficjalna ortografia białoruska, NIE rosyjski i NIE łacinka",
  es: "hiszpańskim (español)",
  pt: "portugalskim (português europeu)",
  fr: "francuskim (français)",
  it: "włoskim (italiano)",
  ko: "koreańskim (한국어), zapisanym alfabetem hangul — nie latynizacja",
};
const SUPPORTED_LANGUAGES = new Set(Object.keys(LANGUAGE_NAMES));
// aiMode "custom" (wlasny prompt usera z panelu): prompt usera zastepuje
// framing ORAZ poziom szczegolowosci (solveMode z kalkulatora pomijany — user
// opisuje to sam). FORMAT_RULES i jezyk zostaja, bo wynikaja z ograniczen
// ekranu/fontu OLED, nie z preferencji.
function buildSystemPrompt(aiMode: string, solveMode: number, language: string, customPrompt = "", math2d = false, figures = false): string {
  const rules = (math2d ? FORMAT_RULES_2D : FORMAT_RULES) + (figures ? `\n\n${FIGURE_RULES}` : "");
  const langName = LANGUAGE_NAMES[language] ?? LANGUAGE_NAMES.pl;
  const langRule = language === "pl"
    ? ""
    : `\n\nODPOWIADAJ WYŁĄCZNIE w języku ${langName}, niezależnie od języka treści zadania. Terminy matematyczne/fizyczne/chemiczne/biologiczne oraz cała odpowiedź (w tym słowo "Odpowiedź:" na końcu) mają być w tym języku.`;
  if (aiMode === "custom" && customPrompt) {
    return `${customPrompt}\n\n${rules}${langRule}`;
  }
  const base = aiMode === "raw" ? BASE_RAW : BASE_MATURA;
  const detail = DETAIL_PROMPTS[solveMode] ?? DETAIL_PROMPTS[0];
  return `${base}\n\n${detail}\n\n${rules}${langRule}`;
}

// === Normalizacja odpowiedzi AI dla malego ekranu kalkulatora ===
// Rozne modele zwracaja matematyke roznie (DeepSeek/GPT: ciezki LaTeX \frac \(
// \Delta; Qwen/Mistral: gotowe Unicode). Zamieniamy WSZYSTKO na czysty tekst.
// WAZNE: czcionka OLED (u8g2_font_6x12_te) to okrojony font terminalowy —
// NIE MA greki ani wiekszosci symboli matematycznych Unicode (sprawdzone
// narzedziem dekodujacym dane fontu). Ma tylko: · × ÷ ± ~ ¬ ° * oraz Latin-1
// (w tym ¹²³, ₀-₉). GRECKI DZIALA MIMO TO — kalkulator (solve_screen.h,
// _solDrawMathLine) przelacza font na u8g2_font_unifont_t_greek TYLKO dla
// znakow z bloku greckiego Unicode, wiec tu wysylamy prawdziwe greckie
// litery. Wybrany po wizualnym tescie 3 kandydatow na prawdziwym OLED
// (tools/greek_font_test). Pozostale "egzotyczne" symbole matematyczne
// (bez dedykowanego fontu) nadal zamieniamy na czytelne ASCII, bo dla nich
// nie ma odpowiednika — font ich nie ma i nie ma dla nich osobnej czcionki.
const _GREEK_OPS: Record<string, string> = {
  // Litery greckie — prawdziwy Unicode, kalkulator ma dla nich osobny font.
  alpha:"α",beta:"β",gamma:"γ",delta:"δ",epsilon:"ε",varepsilon:"ε",zeta:"ζ",eta:"η",
  theta:"θ",vartheta:"θ",iota:"ι",kappa:"κ",lambda:"λ",mu:"μ",nu:"ν",xi:"ξ",pi:"π",
  rho:"ρ",sigma:"σ",tau:"τ",upsilon:"υ",phi:"φ",varphi:"φ",chi:"χ",psi:"ψ",omega:"ω",
  Gamma:"Γ",Delta:"Δ",Theta:"Θ",Lambda:"Λ",Xi:"Ξ",Pi:"Π",Sigma:"Σ",Phi:"Φ",Psi:"Ψ",Omega:"Ω",
  // Operatory obecne w foncie OLED — zostawiamy jako prawdziwy Unicode.
  cdot:"·",times:"×",div:"÷",pm:"±",ast:"*",star:"*",sim:"~",neg:"¬",lnot:"¬",
  deg:"°",circ:"°",degree:"°",
  // Reszta — font ich nie ma i nie ma dla nich osobnej czcionki jak grecki,
  // zamiana na czytelne ASCII.
  mp:"-+",
  leq:"<=",le:"<=",geq:">=",ge:">=",neq:"!=",ne:"!=",approx:"~=",equiv:"===",cong:"~=",
  infty:"inf",partial:"d",prime:"'",
  rightarrow:"->",to:"->",longrightarrow:"->",leftarrow:"<-",leftrightarrow:"<->",mapsto:"->",
  Rightarrow:"=>",implies:"=>",Leftarrow:"<-",iff:"<=>",Leftrightarrow:"<=>",
  notin:"not in",emptyset:"{}",varnothing:"{}",forall:"for all",
  land:"AND",wedge:"AND",lor:"OR",vee:"OR",cup:"union",cap:"intersect",
  parallel:"||",ldots:"...",dots:"...",cdots:"...",vdots:"...",
  left:"",right:"",bigg:"",Big:"",big:"",Bigg:"",displaystyle:"",textstyle:"",limits:"",nolimits:"",
  quad:" ",qquad:"  ",",":" ",";":" ",":":" ","!":"",
};
// Tylko cyfry — font OLED ma podpis dolny ₀-₉, ale NIE MA ₊₋₍₎ (sprawdzone
// dekoderem fontu). Znaki spoza tej listy spadaja na fallback "_(...)".
const _SUB: Record<string, string> = {"0":"₀","1":"₁","2":"₂","3":"₃","4":"₄","5":"₅","6":"₆","7":"₇","8":"₈","9":"₉"};
// Odwrotna mapa: literalny Unicode superscript (ktory model czasem wypisuje
// wprost zamiast LaTeX-owego ^{...}, np. kopiujac zapis "10⁻⁵" ze zdjecia
// zadania) -> zwykly znak. Font OLED ma tylko ¹²³ z tego zakresu — reszta
// (w tym sam minus ⁻!) byla cicha, niewidoczna luka w tekscie.
const _SUP_REV: Record<string, string> = {
  "⁰":"0","¹":"1","²":"2","³":"3","⁴":"4","⁵":"5","⁶":"6","⁷":"7","⁸":"8","⁹":"9",
  "⁺":"+","⁻":"-","⁽":"(","⁾":")","ⁿ":"n","ⁱ":"i",
};
const _SUP_RUN_RE = /[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁽⁾ⁿⁱ]+/g;
function _toScript(x: string, map: Record<string, string>): string | null {
  let out = "";
  for (const c of x) { if (!(c in map)) return null; out += map[c]; }
  return out;
}
// Symbole matematyczne, ktorych font 6x12_te nie ma. fw >= 2.1.6 rysuje je
// fontem zapasowym t0_11_t_all (solve_screen.h, _solDrawMathLine), wiec
// dostaje je jako Unicode (takze z LaTeX-a: \leq -> ≤). Starszy firmware
// pokazywal w ich miejscu pusta luke — dla niego zamiana na ASCII.
const MATH_FONT_FW = "2.1.6";
// fw >= 2.3.0: wzory 2D z LaTeX-a miedzy $...$ (FORMAT_RULES_2D, normalizeForCalc2D).
const MATH2D_FW = "2.3.0";
const _MATH_ASCII: Record<string, string> = {
  "≠":"!=","≤":"<=","≥":">=","≈":"~=","≡":"===","≅":"~=","∼":"~","∝":"~",
  "√":"sqrt","∛":"cbrt","∞":"inf","∂":"d","∇":"nabla","∑":"sum","∏":"prod","∫":"int",
  "→":"->","←":"<-","↔":"<->","⇒":"=>","⇐":"<=","⇔":"<=>",
  "∈":" in ","∉":" not in ","∅":"zbior pusty","∀":"for all ","∃":"exists ",
  "∪":" union ","∩":" intersect ","⊂":" subset ","⊆":" subset ","∧":" AND ","∨":" OR ",
  "∥":"||","⊥":" perp ","∠":"angle ","∓":"-+","−":"-","…":"...","⋅":"·","∙":"·",
  "′":"'","″":"''","∆":"Δ","Ω":"Ω","ℝ":"R","ℕ":"N","ℤ":"Z","ℚ":"Q","ℂ":"C","℃":"°C",
};
const _MATH_ASCII_RE = new RegExp(`[${Object.keys(_MATH_ASCII).join("")}]`, "gu");
// LaTeX -> Unicode dla fw z fontem zapasowym (nadpisuje ASCII z _GREEK_OPS).
const _LATEX_MATH_UNICODE: Record<string, string> = {
  leq:"≤",le:"≤",geq:"≥",ge:"≥",neq:"≠",ne:"≠",approx:"≈",equiv:"≡",cong:"≅",propto:"∝",
  infty:"∞",partial:"∂",nabla:"∇",sum:"∑",prod:"∏",int:"∫",
  rightarrow:"→",to:"→",longrightarrow:"→",mapsto:"→",leftarrow:"←",leftrightarrow:"↔",
  Rightarrow:"⇒",implies:"⇒",Leftarrow:"⇐",iff:"⇔",Leftrightarrow:"⇔",
  in:"∈",notin:"∉",emptyset:"∅",varnothing:"∅",forall:"∀",exists:"∃",
  cup:"∪",cap:"∩",subset:"⊂",subseteq:"⊆",land:"∧",wedge:"∧",lor:"∨",vee:"∨",
  parallel:"∥",perp:"⊥",angle:"∠",mp:"∓",ldots:"…",dots:"…",cdots:"…",
};

function fwAtLeast(fw: string | null | undefined, min: string): boolean {
  const a = (fw || "").trim().split(".").map((x) => parseInt(x, 10));
  const b = min.split(".").map((x) => parseInt(x, 10));
  if (a.length < 3 || a.some((x) => !Number.isFinite(x))) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return true;
}

function normalizeForCalc(input: string, mathFont = false): string {
  if (!input) return input;
  let t = input;
  // delimitery LaTeX
  t = t.replace(/\\[()[\]]/g, "").replace(/\$\$?/g, "");
  // srodowiska \begin{...}..\end{...} -> nowa linia (zawartosc zostaje)
  t = t.replace(/\\(?:begin|end)\s*\{[^}]*\}/g, "\n");
  // \boxed{X} \text{X} \mathrm{X} ... -> X
  t = t.replace(/\\(?:boxed|text|mathrm|mathbf|mathit|mathsf|operatorname|mathbb)\s*\{([^{}]*)\}/g, "$1");
  // \frac{A}{B} / \dfrac / \tfrac -> (A)/(B), kilka przebiegow dla zagniezdzen
  for (let i = 0; i < 5; i++) t = t.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, "($1)/($2)");
  // \sqrt[n]{X} -> root_n(X) ; \sqrt{X} -> sqrt(X) — "√" nie istnieje w foncie OLED.
  t = t.replace(/\\sqrt\s*\[([^\]]*)\]\s*\{([^{}]*)\}/g, "root_$1($2)");
  for (let i = 0; i < 3; i++) t = t.replace(/\\sqrt\s*\{([^{}]*)\}/g, mathFont ? "√($1)" : "sqrt($1)");
  // greka + operatory + komendy (po frac/sqrt). Nieznane \komenda -> sama nazwa.
  t = t.replace(/\\([A-Za-z]+)|\\(.)/g, (m, w, sym) => {
    if (w !== undefined && mathFont && w in _LATEX_MATH_UNICODE) return _LATEX_MATH_UNICODE[w];
    if (w !== undefined) return w in _GREEK_OPS ? _GREEK_OPS[w] : w;
    return sym in _GREEK_OPS ? _GREEK_OPS[sym] : sym; // \, \; itp.
  });
  // potegi -> zawsze ^(...) / ^X — kalkulator rysuje to sam podniesionym,
  // mniejszym fontem (patrz _solDrawMathLine w solve_screen.h). CELOWO nie
  // zamieniamy na Unicode superscript (⁴⁵⁶⁷⁸⁹ⁿ itd.) — font OLED ma tylko
  // ¹²³, reszta byla cichą, niewidoczną luką w wyswietlanym tekscie.
  t = t.replace(/\^\{([^{}]*)\}/g, (m, e) => `^(${e})`);
  t = t.replace(/\^\(([^()]*)\)/g, (m, e) => `^(${e})`);
  // Wykladniki bez klamer: "10^-12"/"10^12" (cyfry, np. potegi 10 - jednostki
  // SI) ORAZ "e^-x"/"2^-n" (ujemna zmienna, bez cyfr). Bez tego tylko "-"
  // trafialoby do exponentu, a reszta (cyfry LUB litera zmiennej) zostawala
  // na normalnej linii (rozjechany, "polamany" zapis).
  // "[^(" wykluczone z fallbacku — na tym etapie "^(" zawsze pochodzi juz z
  // normalizacji wyzej (regex braced/paren), nie jest surowym wejsciem.
  t = t.replace(/\^(-?(?:\d+|[^\s(]))/g, (m, e) => `^(${e})`);
  // Literalny Unicode superscript wypisany wprost przez model (bez ^ w
  // ogole) — np. skopiowany zapis "2 · 10⁻⁵ Pa" ze zdjecia zadania. Bez
  // tego omija cala logike wyzej (nie ma zadnego "^" do zlapania), a font
  // OLED nie ma tych glifow (w tym samego minusa ⁻) -> niewidoczna luka.
  t = t.replace(_SUP_RUN_RE, (run) => `^(${[...run].map((c) => _SUP_REV[c]).join("")})`);
  // indeksy dolne -> Unicode cyfry (gdy sie da), inaczej _(...)
  t = t.replace(/_\{([^{}]*)\}/g, (m, e) => _toScript(e, _SUB) ?? `_(${e})`);
  t = t.replace(/_(\S)/g, (m, c) => _toScript(c, _SUB) ?? `_${c}`);
  // markdown: **bold** __bold__ -> tekst, ### naglowki -> usun, listy -> zostaw
  t = t.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/__([^_]+)__/g, "$1");
  t = t.replace(/^#{1,6}\s+/gm, "").replace(/`/g, "");
  // \\ -> nowa linia, resztki klamr -> usun
  t = t.replace(/\\\\/g, "\n").replace(/[{}]/g, "");
  // Literalne symbole matematyczne od modelu (prompt sam prosi o ≤ ≥ ≠) —
  // stary firmware ich nie narysuje.
  if (!mathFont) t = t.replace(_MATH_ASCII_RE, (c) => _MATH_ASCII[c] ?? c);
  // sprzataj biale znaki
  t = t.replace(/[ \t]{2,}/g, " ").replace(/ +\n/g, "\n").replace(/\n{3,}/g, "\n\n");
  return t.trim();
}

// === Wzory 2D (fw >= MATH2D_FW) ============================================
// Wzory zostaja w LaTeX-u miedzy $...$ (kalkulator rysuje je sam), tekst
// opisowy przechodzi przez normalizeForCalc jak dotad. $$...$$, \[...\] i
// \(...\) -> $...$ w jednej linii. Linia z niesparowanym '$' -> cala liniowo.
function sanitizeMath2D(f: string): string {
  return f
    .replace(/\\(?:displaystyle|textstyle)\b/g, "")
    .replace(/[\x00-\x1F\x7F]/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function normalizeTextKeepEdges(p: string, mathFont: boolean): string {
  if (!p) return "";
  const lead = /^\s/.test(p) ? " " : "";
  const trail = /\s$/.test(p) ? " " : "";
  const core = normalizeForCalc(p, mathFont);
  if (!core) return lead || trail ? " " : "";
  return lead + core + trail;
}

// Model czasem pisze LaTeX bez $...$ (np. "Odpowiedź: \int 2x \cdot e^{x^2} dx = e^{x^2} + C"),
// mimo instrukcji — wtedy linia szla liniowo i e^{x^2} dawalo e^(x^(2)).
// Linia bez '$' z komendami LaTeX / ^{ / _{: etykieta "Coś:" zostaje tekstem,
// reszta staje sie wzorem — o ile nie ma w niej zwyklych slow (>= 4 litery
// poza komendami i \text{}), bo spacje we wzorze znikaja.
// Tez zapis "po ludzku": ∫ ∑ ∏ √ i potegi ^ (np. "∫ 2x · e^(x^2) dx").
const LATEX_HINT = /\\[A-Za-z]+|\^|_\{|[∫∑∏√]/;
function wrapBareLatex(line: string): string | null {
  if (line.includes("$") || !LATEX_HINT.test(line)) return null;
  const m = line.match(/^(\s*(?:\d+\.\s*)?[^\\^_{}=$]{1,40}?:\s+)(\S.*)$/);
  const prefix = m ? m[1] : "";
  const rest = (m ? m[2] : line).trim();
  const stripped = rest
    .replace(/\\(?:text|mathrm|operatorname|textbf)\s*\{[^{}]*\}/g, " ")
    .replace(/\\[A-Za-z]+/g, " ");
  if (/\p{L}{4,}/u.test(stripped)) return null;
  return prefix + "$" + rest + "$";
}

function normalizeLine2D(line: string, mathFont: boolean): string {
  const wrapped = wrapBareLatex(line);
  if (wrapped !== null) line = wrapped;
  const parts = line.split("$");
  if (parts.length % 2 === 0) return normalizeForCalc(line, mathFont);
  let out = "";
  parts.forEach((p, k) => {
    if (k % 2 === 1) {
      const f = sanitizeMath2D(p);
      if (f) out += "$" + f + "$";
    } else {
      out += normalizeTextKeepEdges(p, mathFont);
    }
  });
  return out.replace(/[ \t]{2,}/g, " ").trim();
}

function normalizeForCalc2D(input: string, mathFont: boolean): string {
  if (!input) return input;
  const oneLine = (f: string) => "$" + String(f).replace(/\s*\n\s*/g, " ").trim() + "$";
  let t = input;
  t = t.replace(/\$\$([\s\S]*?)\$\$/g, (_m, f) => oneLine(f));
  t = t.replace(/\\\[([\s\S]*?)\\\]/g, (_m, f) => oneLine(f));
  t = t.replace(/\\\(([\s\S]*?)\\\)/g, (_m, f) => oneLine(f));
  return t
    .split("\n")
    .map((l) => normalizeLine2D(l, mathFont))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Linie "@RYS {...}" od modelu: dla kalkulatora -> "@IMG ...", do historii na
// serwerze -> "[Rysunek]" (bez base64). Reszta tekstu przez zwykla normalizacje.
function finishSolution(raw: string, mathFont: boolean, math2d: boolean, figure: (line: string) => string): string {
  const norm = (t: string) => (math2d ? normalizeForCalc2D(t, mathFont) : normalizeForCalc(t, mathFont));
  if (!raw.includes("@RYS")) return norm(raw);
  const out: string[] = [];
  let text: string[] = [];
  const flush = () => { const t = norm(text.join("\n")); if (t) out.push(t); text = []; };
  for (const line of raw.split("\n")) {
    if (!isFigureLine(line)) { text.push(line); continue; }
    flush();
    const f = figure(line);
    if (f) out.push(f);
  }
  flush();
  return out.join("\n");
}

// === K3: idempotencja ponowien =============================================
// Firmware (nowe wersje) wysyla x-request-id. Ten sam (deviceId, requestId)
// w ciagu TTL -> zwracamy zapisany wynik bez ponownego pobierania tokenow;
// gdy pierwsze zadanie jeszcze trwa — czekamy na ten sam Promise. W cache
// zostaja tylko sukcesy (200); bledy (402/429/502...) nic nie pobieraja, wiec
// ponowienie po bledzie wykonuje sie normalnie. Pamiec procesu wystarczy
// (pm2: 1 instancja).
type SolveResult = { status: number; body: Record<string, unknown> };
interface SolveCacheEntry {
  promise: Promise<SolveResult>;
  channel: SolveTextChannel;
  createdAt: number;
}
const SOLVE_CACHE_TTL_MS = 20 * 60_000;
const SOLVE_CACHE_MAX = 300;
const REQUEST_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const _g = globalThis as unknown as { __kalkSolveCache?: Map<string, SolveCacheEntry> };
const solveCache: Map<string, SolveCacheEntry> = _g.__kalkSolveCache ?? (_g.__kalkSolveCache = new Map());

function pruneSolveCache(now = Date.now()): void {
  // Map trzyma kolejnosc wstawiania = kolejnosc createdAt.
  for (const [k, e] of solveCache) {
    if (now - e.createdAt <= SOLVE_CACHE_TTL_MS) break;
    solveCache.delete(k);
  }
  while (solveCache.size > SOLVE_CACHE_MAX) {
    const oldest = solveCache.keys().next().value;
    if (oldest === undefined) break;
    solveCache.delete(oldest);
  }
}

// Limity rozmiarow — anty-DoS. Sprawdzane z content-length PRZED wczytaniem
// body (formData()/json()), potem jeszcze raz po faktycznym rozmiarze.
// OV2640 UXGA jpeg @ Q12 = ~150-200kB raw → ~270kB base64. 8MB base64 ≈ 6MB raw
// (z duzym zapasem). Text → 50kB to dlugie zadania matematyczne.
const MAX_BODY_BYTES = 10 * 1024 * 1024;
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
const MAX_IMAGE_B64 = 8_000_000;
const MAX_TEXT_LEN = 50_000;

// === Tryb "keepalive" (naglowek x-resp-stream: 1) ===========================
// Firmware czeka na naglowki HTTP max ~65 s, a dluga generacja (18000 tokenow)
// trwa 2-4 min. Gdy wynik nie jest gotowy po STREAM_FAST_MS, odpowiadamy od
// razu 200 i co STREAM_KEEPALIVE_MS wysylamy spacje, a na koncu JSON wyniku
// z dodatkowym polem "status" (prawdziwy kod HTTP — naglowek mowi juz 200).
// Wiodace biale znaki sa poprawnym JSON-em, a firmware i tak szuka kluczy
// ("ok", "solution", "error", "status") w tekscie. Szybkie wyniki (402/403/429
// itp.) ida zwyklym JSON-em z prawdziwym kodem HTTP.
const STREAM_FAST_MS = 3_000;
const STREAM_KEEPALIVE_MS = 10_000;
const STREAM_PENDING = Symbol("pending");
// x-resp-stream: 2 (fw >= 2.2.7) — dodatkowo tresc rozwiazania na biezaco:
//   " " ...                 keepalive przed pierwsza linia (jak w trybie 1)
//   \x02                    poczatek tresci
//   linie tekstu + "\n"     juz po normalizeForCalc, bez znakow sterujacych
//   \x16                    keepalive w trakcie tresci (kalkulator pomija)
//   \x03                    koniec tresci
//   { ok, status, streamed: true }  — bez pola "solution" (to jest tresc
//   powyzej); bledy jak w trybie 1: { ok: false, error, status }.
const STX = "\x02", ETX = "\x03", SYN = "\x16";

// JSON z jawnym Content-Length — bez niego Next wysyla chunked, a kalkulator
// (HTTP/1.0 od fw 2.1.4) nie ma jak sprawdzic, czy dostal cala tresc.
function solveJson(r: SolveResult): Response {
  const s = JSON.stringify(r.body);
  return new Response(s, {
    status: r.status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Length": String(Buffer.byteLength(s, "utf8")),
      "Cache-Control": "no-store",
    },
  });
}

async function respondSolve(
  promise: Promise<SolveResult>,
  stream: boolean,
  channel: SolveTextChannel | null = null,
): Promise<Response> {
  if (!stream) {
    return solveJson(await promise);
  }

  // Wyjatek w pierwszych 3 s leci do zewnetrznego catch w POST (500 JSON).
  let fastTimer: ReturnType<typeof setTimeout> | undefined;
  const first = await Promise.race([
    promise,
    new Promise<typeof STREAM_PENDING>((resolve) => {
      fastTimer = setTimeout(() => resolve(STREAM_PENDING), STREAM_FAST_MS);
    }),
  ]).finally(() => clearTimeout(fastTimer));
  if (first !== STREAM_PENDING) {
    return solveJson(first);
  }

  const enc = new TextEncoder();
  let keepalive: ReturnType<typeof setInterval> | undefined;
  let closed = false;
  let textStarted = false;
  let unsubscribe: (() => void) | undefined;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const push = (s: string) => {
        if (closed) return;
        try {
          controller.enqueue(enc.encode(s));
        } catch {
          // Strumien juz zamkniety (klient rozlaczony) — ignoruj.
          closed = true;
        }
      };
      push(" ");
      keepalive = setInterval(() => push(textStarted ? SYN : " "), STREAM_KEEPALIVE_MS);
      if (channel) {
        unsubscribe = channel.subscribe((text) => {
          if (!textStarted) {
            textStarted = true;
            push(STX);
          }
          push(text);
        });
      }
      // Celowo NIE przerywamy processSolve przy rozlaczeniu klienta — wynik
      // trafia do cache idempotencji i ponowienie z tym samym x-request-id go dostanie.
      promise
        .then(
          (r) => {
            // Tresc juz poszla strumieniem — w JSON-ie tylko wynik (kalkulator
            // ma ograniczony bufor, nie wysylamy rozwiazania drugi raz).
            if (textStarted && r.status === 200 && r.body.ok) {
              return JSON.stringify({ ok: true, status: 200, streamed: true });
            }
            return JSON.stringify({ ...r.body, status: r.status });
          },
          (err) => {
            console.error("Device solve error:", err);
            return JSON.stringify({ ok: false, error: "Blad serwera", status: 500 });
          }
        )
        .then((final) => {
          clearInterval(keepalive);
          unsubscribe?.();
          if (textStarted) push(ETX);
          push(final);
          if (closed) return;
          closed = true;
          try {
            controller.close();
          } catch {
            // Juz zamkniety — ignoruj.
          }
        });
    },
    cancel() {
      // Klient rozlaczony — tylko sprzatamy keepalive, solve dziala dalej.
      closed = true;
      clearInterval(keepalive);
      unsubscribe?.();
    },
  });
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}

export async function POST(request: NextRequest) {
  try {
    const len = Number(request.headers.get("content-length") || 0);
    if (len > MAX_BODY_BYTES) {
      return NextResponse.json({ ok: false, error: "Zapytanie za duze (max 10MB)" }, { status: 413 });
    }

    // Audyt 2026-10-16: wczesniej tylko wspolny (publiczny) x-api-key + MAC
    // z naglowka — spoof MAC dawal dostep do cudzej subskrypcji/tokenow/zdjec.
    // Teraz token urzadzenia (lib/device-auth.ts) + znormalizowany deviceId.
    // x-device-id jest wymagany zawsze (blokada najmu nie moze byc omijana
    // jego brakiem).
    const auth = await verifyDeviceAuth(request);
    if (!auth.ok) {
      console.warn(`[solve] odrzucone ${auth.status} ${auth.error} device=${request.headers.get("x-device-id")} fw=${request.headers.get("x-fw-version")} tok=${request.headers.get("x-device-token") ? "tak" : "brak"}`);
      return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
    }
    const deviceId = auth.deviceId;

    // Zdalna blokada wynajmowanych urzadzen — sprawdzana PRZED jakakolwiek
    // logika licencji/subskrypcji, przed cache idempotencji i przed zuzyciem
    // tokenow OpenRouter. Zablokowane urzadzenie dziala nadal jako zwykly
    // kalkulator offline, traci tylko dostep do AI. Patrz src/lib/deviceRental.ts.
    const rentalCheck = await checkRentalLock(deviceId);
    if (rentalCheck.locked) {
      return NextResponse.json({ ok: false, error: rentalCheck.reason }, { status: 403 });
    }

    // fw 2.1.4 mial blad odbioru strumienia (koniec tresci bez Content-Length
    // brany za zerwanie) — dostaje zwykly JSON z Content-Length jak <= 2.1.3.
    const streamHdr = request.headers.get("x-resp-stream")?.trim();
    const stream = (streamHdr === "1" || streamHdr === "2")
      && request.headers.get("x-fw-version")?.trim() !== "2.1.4";
    // Tryb 2: tresc rozwiazania na biezaco (fw >= 2.2.7).
    const textStream = stream && streamHdr === "2";
    const rawReqId = request.headers.get("x-request-id")?.trim() || "";
    const requestId = REQUEST_ID_RE.test(rawReqId) ? rawReqId : null;
    if (!requestId) {
      const channel = new SolveTextChannel();
      return await respondSolve(processSolve(request, deviceId, channel), stream, textStream ? channel : null);
    }

    pruneSolveCache();
    const key = `${deviceId}:${requestId}`;
    const hit = solveCache.get(key);
    if (hit) {
      console.log(`[solve] idempotent replay ${key}`);
      return await respondSolve(hit.promise, stream, textStream ? hit.channel : null);
    }
    const channel = new SolveTextChannel();
    const promise = processSolve(request, deviceId, channel).then(
      (r) => {
        if (r.status !== 200) solveCache.delete(key);
        return r;
      },
      (e) => {
        solveCache.delete(key);
        throw e;
      }
    );
    solveCache.set(key, { promise, channel, createdAt: Date.now() });
    return await respondSolve(promise, stream, textStream ? channel : null);
  } catch (err) {
    console.error("Device solve error:", err);
    return NextResponse.json(
      { ok: false, error: "Blad serwera" },
      { status: 500 }
    );
  }
}

async function processSolve(request: NextRequest, deviceId: string, channel?: SolveTextChannel): Promise<SolveResult> {
  const fail = (status: number, error: string): SolveResult => {
    console.warn(`[solve] odrzucone ${status} ${error} device=${deviceId}`);
    return { status, body: { ok: false, error } };
  };

  // Model tokenowy (2026-10): koniec subskrypcji/triali/licencji czasowych
  // i trybu license-only (urzadzenie bez konta). Dostep do AI tylko gdy
  // urzadzenie jest sparowane z kontem, a konto ma saldo >= MIN_TOKENS_FOR_AI.
  // Naglowek x-license-key jest juz ignorowany przy autoryzacji (licencja z
  // pudelka = jednorazowe doladowanie tokenow w panelu) — zostaje tylko
  // jako etykieta zapisu zdjecia.
  const licenseKey = request.headers.get("x-license-key");
  const fwVersion = request.headers.get("x-fw-version");

  const device = await prisma.device.findUnique({
    where: { deviceId },
    select: { id: true, userId: true },
  });
  const pairedDevice: { id: string; userId: string | null } | null = device
    ? { id: device.id, userId: device.userId }
    : null;

  if (!pairedDevice?.userId) {
    // Komunikat znany firmware — nie zmieniac.
    return fail(403, "Konto nie jest podpiete do tego urzadzenia");
  }
  const ownerUserId: string = pairedDevice.userId;

  // H6: rate limit per urzadzenie
  const rl = rateLimit(`solve:${pairedDevice.id}`, 30, 60_000);
  if (!rl.ok) {
    return fail(429, "Za duzo zadan. Poczekaj chwile.");
  }

  const balance = await readTokenBalance(ownerUserId);
  if (balance === null) return fail(503, DB_ERROR_MSG);
  if (balance < MIN_TOKENS_FOR_AI) {
    return fail(402, `Brak tokenow (${balance}). Dokup na kalkmate.pl.`);
  }

  if (!OPENROUTER_API_KEY) {
    return fail(500, "AI nie skonfigurowane");
  }

  // Ustawienia AI usera: model (przez OpenRouter) + tryb prompta. Kolumny
  // User.aiModel / User.aiMode oraz Device.promptMode nie sa w Prisma schemie
  // -> raw SQL. Priorytet trybu: user.aiMode -> Device.promptMode (legacy) ->
  // default "matura". Model: user.aiModel -> "default" (Gemini).
  // "custom" bez zapisanego promptu (User.aiCustomPrompt) = matura.
  let aiMode: "matura" | "raw" | "custom" = "matura";
  let aiModel = "default";
  let customPrompt = "";
  {
    try {
      const urows = await prisma.$queryRaw<{ aiModel: string | null; aiMode: string | null; aiCustomPrompt: string | null }[]>`
        SELECT "aiModel", "aiMode", "aiCustomPrompt" FROM "User" WHERE "id" = ${ownerUserId} LIMIT 1
      `;
      if (urows?.[0]?.aiMode === "raw") aiMode = "raw";
      if (urows?.[0]?.aiMode === "custom" && urows[0].aiCustomPrompt) {
        aiMode = "custom";
        customPrompt = urows[0].aiCustomPrompt;
      }
      if (urows?.[0]?.aiModel) aiModel = urows[0].aiModel;
    } catch (e) {
      // Kolumny aiModel/aiMode moga nie istniec (stara baza) albo baza chwilowo
      // niedostepna. Fallback na domyslny model + tryb matura jest celowy
      // (kalkulator i tak dostanie rozwiazanie; rozliczenie wg mnoznika
      // modelu domyslnego, bo aiModel zostaje "default"), ale NIE cichy: log z userId, zeby bylo widac,
      // ze uzytkownik dostal inny model/tryb niz wybral.
      console.warn(`[solve] ai-settings read fail user=${ownerUserId} — uzywam domyslnego modelu i trybu matura:`, e);
    }
  }
  // Fallback trybu na ustawienie per-device (legacy) gdy user nie wybral "raw"
  if (aiMode === "matura" && device) {
    try {
      const rows = await prisma.$queryRaw<{ promptMode: string | null }[]>`
        SELECT "promptMode" FROM "Device" WHERE "deviceId" = ${deviceId} LIMIT 1
      `;
      if (rows?.[0]?.promptMode === "raw") aiMode = "raw";
    } catch (e) {
      console.warn(`[solve] promptMode read fail device=${deviceId} — zostaje tryb ${aiMode}:`, e);
    }
  }
  // Poziom szczegolowosci z kalkulatora (kalkSettings.solveMode -> naglowek).
  // Domyslnie 0 = Szczegolowy (gdy stary firmware nie wysyla naglowka).
  const solveMode = Math.max(0, Math.min(2, parseInt(request.headers.get("x-solve-mode") || "0", 10) || 0));
  // Jezyk odpowiedzi (kalkSettings.language -> naglowek x-language).
  // Domyslnie "pl" (stary firmware bez tego naglowka).
  // Tolerujemy tez warianty regionalne ("pt-PT", "fr_FR") — liczy sie kod jezyka.
  const langHeader = (request.headers.get("x-language") || "pl").trim().toLowerCase().split(/[-_]/)[0];
  const language = SUPPORTED_LANGUAGES.has(langHeader) ? langHeader : "pl";
  const math2d = fwAtLeast(fwVersion, MATH2D_FW);
  const figures = request.headers.get("x-figures")?.trim() === "1";
  const systemPrompt = buildSystemPrompt(aiMode, solveMode, language, customPrompt, math2d, figures);
  // Stary zapisany model (usuniety z listy) -> nastepca (lib/aiModels.ts MODEL_UPGRADES).
  aiModel = resolveModelId(aiModel);
  let modelToUse = (aiModel !== "default" && aiModel.includes("/") && AI_MODEL_IDS.includes(aiModel))
    ? aiModel
    : OPENROUTER_DEFAULT_MODEL;
  let costMultiplier = getCostMultiplier(aiModel);

  // Parsuj body: JSON (tryb text / legacy image base64) ALBO multipart/form-data
  // (nowy upload zdjecia z firmware — pole "image" = binarny JPEG). Bez tego
  // request.json() na multipart rzuca "No number after minus sign" (--boundary) -> 500.
  let mode: string | undefined;
  let text: string | undefined;
  let image: string | undefined;
  let mimeType: string | undefined;
  const contentType = request.headers.get("content-type") || "";
  if (contentType.includes("multipart/form-data")) {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return fail(400, "Nieprawidlowy format zapytania");
    }
    const file = form.get("image");
    if (!file || typeof file === "string") {
      return fail(400, "Brak obrazu (multipart)");
    }
    const f = file as File;
    if (f.size > MAX_IMAGE_BYTES) {
      return fail(413, "Obraz za duzy (max 6MB)");
    }
    image = Buffer.from(await f.arrayBuffer()).toString("base64");
    mimeType = f.type || "image/jpeg";
    mode = "image";
  } else {
    let body: { mode?: string; text?: string; image?: string; mimeType?: string } | null;
    try {
      body = await request.json();
    } catch {
      return fail(400, "Nieprawidlowy format zapytania");
    }
    mode = body?.mode;
    text = body?.text;
    image = body?.image;
    mimeType = body?.mimeType;
  }

  if (!mode || (mode !== "text" && mode !== "image")) {
    return fail(400, "Nieprawidlowy tryb (text/image)");
  }

  // Tryb zdjecia wymaga modelu z wizja. Modele tekstowe (DeepSeek/Qwen/Mistral/
  // Sonar) zwracaja z OpenRouter 404 "No endpoints support image input" —
  // podmieniamy na domyslny model z wizja (OPENROUTER_DEFAULT_MODEL = Gemini).
  if (mode === "image" && !modelSupportsVision(modelToUse)) {
    console.log(`[solve] image: model ${modelToUse} bez wizji -> ${OPENROUTER_DEFAULT_MODEL}`);
    modelToUse = OPENROUTER_DEFAULT_MODEL;
    costMultiplier = getCostMultiplier("default");
  }

  if (mode === "image" && typeof image === "string" && image.length > MAX_IMAGE_B64) {
    return fail(413, "Obraz za duzy (max 8MB base64)");
  }
  if (mode === "text" && typeof text === "string" && text.length > MAX_TEXT_LEN) {
    return fail(413, "Tekst za dlugi (max 50kB)");
  }

  let imgMime = "image/jpeg";
  let base64Data: string | null = null;

  if (mode === "text") {
    if (!text || typeof text !== "string" || text.trim().length === 0) {
      return fail(400, "Brak treści zadania");
    }
  } else {
    // mode === "image"
    if (!image || typeof image !== "string") {
      return fail(400, "Brak obrazu");
    }
    imgMime = typeof mimeType === "string" && /^image\/[a-z0-9.+-]+$/i.test(mimeType) ? mimeType : "image/jpeg";
    // Usuń ewentualny prefiks data:image/...;base64,
    base64Data = image.includes(",") ? image.split(",")[1] : image;
  }

  // Atomowa rezerwacja salda PRZED wywolaniem AI (tylko userzy z kontem).
  // Szacunek: (wejscie + max_tokens) x mnoznik modelu; po odpowiedzi
  // rozliczamy roznice, przy bledzie zwracamy rezerwacje. Blad bazy -> 503.
  // Adaptacyjnie: gdy saldo nie pokrywa pelnego SOLVE_MAX_TOKENS, obnizamy
  // max_tokens do tego, co saldo pokrywa (min. SOLVE_MIN_OUTPUT_TOKENS) —
  // inaczej podniesienie limitu odcieloby userow z saldem ~10-19k.
  let reserved = 0;
  let maxTokens = SOLVE_MAX_TOKENS;
  {
    const inputTokens = estimateInputTokens(
      systemPrompt.length + (mode === "text" ? (text || "").length : 0),
      mode === "image" ? 1 : 0
    );
    let est = estimateReservation(inputTokens, SOLVE_MAX_TOKENS, costMultiplier);
    let rr = await reserveTokens(ownerUserId, est);
    if (rr === "db_error") return fail(503, DB_ERROR_MSG);
    if (rr === "insufficient") {
      const bal = await readTokenBalance(ownerUserId);
      if (bal === null) return fail(503, DB_ERROR_MSG);
      // Ten sam mnoznik co w estimateReservation (niepoprawny -> 1).
      const mult = Number.isFinite(costMultiplier) && costMultiplier > 0 ? costMultiplier : 1;
      // min(): saldo moglo wzrosnac miedzy rezerwacja a odczytem.
      const maxOut = Math.min(SOLVE_MAX_TOKENS, Math.floor(bal / mult) - inputTokens);
      if (maxOut < SOLVE_MIN_OUTPUT_TOKENS) {
        return fail(402, `Brak tokenow (${bal}). Dokup na kalkmate.pl.`);
      }
      est = estimateReservation(inputTokens, maxOut, costMultiplier);
      rr = await reserveTokens(ownerUserId, est);
      if (rr === "db_error") return fail(503, DB_ERROR_MSG);
      if (rr === "insufficient") {
        return fail(402, `Brak tokenow (${bal}). Dokup na kalkmate.pl.`);
      }
      console.log(`[solve] obnizony max_tokens ${SOLVE_MAX_TOKENS} -> ${maxOut} (saldo=${bal}, mult=${mult}, in=${inputTokens}) device=${deviceId}`);
      maxTokens = maxOut;
    }
    reserved = est;
  }

  try {
    if (mode === "image" && base64Data) {
      // Zapis na dysku PRZED wyslaniem do AI — gdyby model sie wywalil,
      // wciaz mamy oryginalne zdjecie do debugu/audytu. userId = wlasciciel
      // urzadzenia w chwili zdjecia (tabela Capture, lib/captures.ts).
      await saveCapture(
        base64Data,
        deviceId,
        licenseKey || "tokens",
        fwVersion,
        pairedDevice?.userId ?? null
      );
    }

    // === Wywolanie AI przez OpenRouter ===
    // Zawsze w trybie streaming: gotowe linie trafiaja do kanalu (kalkulator
    // z x-resp-stream: 2 pokazuje je od razu); pozostali klienci i tak
    // dostaja cale rozwiazanie na koncu, jak dotad.
    const mathFont = fwAtLeast(fwVersion, MATH_FONT_FW);
    const lines = channel ? new SolveLineEmitter(channel, mathFont, math2d, figures) : null;
    const effortHdr = (request.headers.get("x-ai-effort") || "").trim().toLowerCase();
    const reasoningEffort = REASONING_EFFORTS.includes(effortHdr) ? effortHdr : SOLVE_REASONING_EFFORT;
    const r = await callOpenRouter(modelToUse, systemPrompt, mode, (text || "").trim(), base64Data, imgMime, maxTokens,
      lines ? (d) => lines.add(d) : undefined, reasoningEffort);
    lines?.end();
    const rawSolution = r.ok && r.solution && r.finishReason !== "error" ? r.solution : "";
    const solution = finishSolution(rawSolution, mathFont, math2d, (l) => {
      const wire = figures ? figureLineToWire(l) : "";
      // Opis od modelu, ktorego nie umiemy narysowac — bez logu rysunek znikal po cichu.
      if (figures && !wire) console.warn(`[solve] rysunek odrzucony (model=${modelToUse}): ${l.trim().slice(0, 400)}`);
      return wire;
    });
    if (!r.ok || !solution) {
      // Nie rozliczaj bledu ani pustej odpowiedzi — zwrot calej rezerwacji.
      if (reserved) await refundTokens(ownerUserId, reserved);
      if (!r.ok) {
        // Szczegoly tylko do logu — na OLED neutralny komunikat.
        console.error(`[solve] OpenRouter ${r.status} (model=${modelToUse}): ${r.detail}`);
        return fail(502, UPSTREAM_ERROR_MSG);
      }
      console.error(`[solve] pusta odpowiedz (model=${modelToUse}, finish=${r.finishReason}, tokens=${r.tokensUsed}) ${r.detail}`);
      return fail(502, EMPTY_ANSWER_MSG);
    }

    // Rozliczenie: preferuje realny koszt zwrocony przez OpenRouter
    // (usage.cost) zamiast szacunku z costMultiplier — patrz src/lib/aiCost.ts.
    const { effectiveTokens, source } = effectiveTokensFromUsage(
      { total_tokens: r.tokensUsed, cost: r.costUsd },
      costMultiplier
    );
    if (source === "estimate") {
      console.warn(`[solve] usage.cost brak dla modelu ${modelToUse} — fallback na szacunek (tokens=${r.tokensUsed}, mult=${costMultiplier})`);
    }
    await settleTokens(ownerUserId, reserved, effectiveTokens);
    // Push "kończą się tokeny" do aplikacji klienta, gdy to zadanie zeszlo ponizej progu
    // (lib/customerPush.ts) — w tle, nie opoznia odpowiedzi dla kalkulatora.
    pushInBackground(() => notifyLowBalanceIfCrossed(ownerUserId, effectiveTokens));

    // Zlicz zapytanie + log do DeviceSolve (fire-and-forget, nie blokuje odpowiedzi)
    if (device) {
      prisma.device
        .update({
          where: { deviceId },
          data: {
            requestCount: { increment: 1 },
            lastSeen: new Date(),
            firmwareVersion: fwVersion || undefined,
          },
        })
        .catch((e) => console.error("[solve] device.update fail:", e));

      // Transport (x-transport/x-relay-app, fw >= 3.0.0 — "Internet przez
      // telefon", lib/deviceTransport.ts): tylko statystyka, bez wplywu na auth.
      const transport = parseTransport(request);
      prisma.deviceSolve
        .create({
          data: {
            deviceId,
            licenseCode: null,
            userId: ownerUserId,
            mode,
            question: mode === "text" ? (text || "") : "[zdjecie kamery]",
            answer: finishSolution(rawSolution, mathFont, math2d, (l) => (figureLineToWire(l) ? "[Rysunek]" : "")) || solution,
          },
          select: { id: true },
        })
        .then(async (row) => {
          await recordSolveTransport(row.id, transport);
          await recordSolveFigures(row.id, solution); // rysunki dla aplikacji mobilnej
        })
        .catch((e) => console.error("[solve] deviceSolve.create fail:", e));
      recordDeviceTransport(deviceId, transport)
        .catch((e) => console.error("[solve] transport update fail:", e));
    }

    return { status: 200, body: { ok: true, solution } };
  } catch (e) {
    // Nieoczekiwany wyjatek po rezerwacji — nie zostawiaj pobranych tokenow.
    if (reserved) await refundTokens(ownerUserId, reserved);
    throw e;
  }
}
