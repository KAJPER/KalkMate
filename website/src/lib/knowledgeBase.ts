// Baza wiedzy AI (maile, czat pomocy, asystent admina) pobierana NA ZYWO
// z wlasnej strony: regulamin, polityka prywatnosci, pomoc/FAQ, strona glowna
// (ceny, specyfikacja), wypozyczenie, reklamacje. Dzieki temu po kazdej
// zmianie tresci na stronie AI ma aktualne informacje bez recznego
// przepisywania do promptu.
//
// Strony renderuje ten sam serwer Next.js (fetch na 127.0.0.1), tekst jest
// wyciagany z <main> (bez menu/stopki/banera cookies) i trzymany w pamieci
// przez KB_TTL_MS. Blad pobrania jednej strony nie psuje reszty — wtedy
// zostaje ostatnia udana wersja albo pomijamy te strone.
//
// Recznie pisana wiedza (KALKMATE_KNOWLEDGE w lib/mailReply.ts) dalej jest
// doklejana przez wolajacych — zawiera zasady i fakty, ktorych nie ma na
// stronie (typowe zgloszenia, czego NIE obiecywac itd.).

const KB_TTL_MS = 60 * 60_000; // 1 h
const PAGE_TIMEOUT_MS = 15_000;
const MAX_PAGE_CHARS = 60_000;

const KB_PAGES: { path: string; title: string }[] = [
  { path: "/regulamin", title: "REGULAMIN SKLEPU (wersja wiazaca, PL)" },
  { path: "/polityka-prywatnosci", title: "POLITYKA PRYWATNOSCI (PL)" },
  { path: "/pomoc", title: "POMOC / FAQ (PL)" },
  { path: "/", title: "STRONA GLOWNA — oferta, cena, specyfikacja, FAQ (PL)" },
  { path: "/wypozyczenie", title: "WYPOZYCZENIE KALKULATORA (PL)" },
  { path: "/reklamacja", title: "REKLAMACJE (PL)" },
];

function baseUrl(): string {
  return process.env.KB_BASE_URL || `http://127.0.0.1:${process.env.PORT || 3000}`;
}

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", shy: "",
  ndash: "–", mdash: "—", hellip: "…", bdquo: "„", rdquo: "”", ldquo: "“",
  rsquo: "’", lsquo: "‘", middot: "·", times: "×", reg: "®", copy: "©", rarr: "→", larr: "←",
};

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

// HTML -> czytelny tekst (akapity, listy, naglowki w osobnych liniach).
export function htmlToText(html: string): string {
  const main = /<main\b[^>]*>([\s\S]*)<\/main>/i.exec(html)?.[1] ?? html;
  let s = main
    .replace(/<(script|style|svg|noscript|template|iframe)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(br|hr)\b[^>]*>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "\n- ")
    .replace(/<\/(p|div|section|article|li|ul|ol|h[1-6]|tr|table|header|summary|details|dt|dd|blockquote)>/gi, "\n")
    .replace(/<(h[1-6])\b[^>]*>/gi, "\n\n## ")
    .replace(/<[^>]+>/g, " ");
  s = decodeEntities(s)
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return s.length > MAX_PAGE_CHARS ? s.slice(0, MAX_PAGE_CHARS) : s;
}

let cache: { text: string; at: number } | null = null;
let inflight: Promise<string> | null = null;
const lastGood = new Map<string, string>();

async function fetchPage(path: string): Promise<string | null> {
  try {
    const res = await fetch(baseUrl() + path, {
      headers: { "user-agent": "KalkMate-KnowledgeBase/1.0" },
      signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = htmlToText(await res.text());
    if (text.length < 200) throw new Error("za malo tresci");
    lastGood.set(path, text);
    return text;
  } catch (e) {
    console.error(`[knowledgeBase] ${path}: ${(e as Error).message}`);
    return lastGood.get(path) ?? null;
  }
}

async function build(): Promise<string> {
  const parts = await Promise.all(
    KB_PAGES.map(async (p) => {
      const t = await fetchPage(p.path);
      return t ? `=== ${p.title} — kalkmate.pl${p.path} ===\n${t}` : null;
    }),
  );
  const body = parts.filter(Boolean).join("\n\n");
  return body
    ? `=== TRESC STRONY KALKMATE.PL (pobrana automatycznie; to sa oficjalne informacje — regulamin i polityka prywatnosci sa wiazace) ===\n\n${body}`
    : "";
}

// Cala tresc strony do promptu (cache 1 h; rownolegle wywolania dziela jedno pobranie).
export async function siteKnowledge(): Promise<string> {
  if (cache && Date.now() - cache.at < KB_TTL_MS) return cache.text;
  if (!inflight) {
    inflight = build()
      .then((text) => {
        if (text) cache = { text, at: Date.now() };
        return text || cache?.text || "";
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

// Do podgladu w panelu admina (co AI aktualnie "wie").
export async function siteKnowledgeStatus(): Promise<{ chars: number; fetchedAt: number | null; pages: { path: string; ok: boolean; chars: number }[] }> {
  const text = await siteKnowledge();
  return {
    chars: text.length,
    fetchedAt: cache?.at ?? null,
    pages: KB_PAGES.map((p) => ({ path: p.path, ok: lastGood.has(p.path), chars: lastGood.get(p.path)?.length ?? 0 })),
  };
}
