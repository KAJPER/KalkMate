// Wspolne wywolanie modelu AI dla funkcji STRONY (nie kalkulatora):
// maile (/admin/mailbox, /admin/pocztamaster, szkice z zamowien), tlumaczenia,
// newsletter, czat pomocy na stronie, asystent admina.
//
// Gdy na serwerze jest ANTHROPIC_API_KEY -> Claude (Anthropic API).
// Bez klucza -> dotychczasowy OpenRouter (OPENROUTER_API_KEY), wiec wdrozenie
// kodu przed dodaniem klucza niczego nie psuje.
//
// Rozwiazywanie zadan z kalkulatora (/api/device/solve) i czat AI w panelu
// klienta (/api/chat) CELOWO zostaja na OpenRouter — rozliczaja tokeny
// klientow wg cennika modeli (lib/aiModels.ts), to osobna decyzja.
//
// Model: CLAUDE_MODEL (domyslnie claude-opus-5-5). Refusal fallback po stronie
// API ("default") — przy odmowie klasyfikatora bezpieczenstwa API samo
// powtarza zapytanie na modelu zapasowym, zamiast zwracac pusta odpowiedz.

import Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";

const CLAUDE_MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";
// Maile (Pocztamaster, szkice w Poczcie/zamowieniach, tlumaczenia, newsletter)
// — tanszy Sonnet (decyzja wlasciciela 2026-12-07: ~polowa ceny Opusa).
// Czat pomocy i asystent admina zostaja na CLAUDE_MODEL.
export const MAIL_MODEL = process.env.CLAUDE_MAIL_MODEL || "claude-sonnet-5-5";
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const OPENROUTER_MODEL = process.env.MAILBOX_REPLY_MODEL || "google/gemini-3.8-flash";

export type AiEffort = "low" | "medium" | "high";

let _client: Anthropic | null = null;
function client(): Anthropic {
  if (!_client) {
    // Klucz tylko z env serwera (nigdy w kodzie / repo).
    _client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 2 });
  }
  return _client;
}

export function claudeConfigured(): boolean {
  return !!process.env.ANTHROPIC_API_KEY;
}

// Nazwa dostawcy/modelu do pokazania w panelu admina.
export function aiProviderLabel(model?: string): string {
  return claudeConfigured() ? `Claude (${model || CLAUDE_MODEL})` : `OpenRouter (${OPENROUTER_MODEL})`;
}

export interface AiMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AiTextOptions {
  // Duza, stabilna baza wiedzy (lib/knowledgeBase.ts + KALKMATE_KNOWLEDGE) —
  // osobny blok na POCZATKU promptu z cache_control: Claude cache'uje prefiks,
  // wiec kolejne zapytania z ta sama baza sa ~10x tansze na wejsciu, nawet gdy
  // dalsza czesc (system) zawiera dane konkretnego maila/zamowienia.
  knowledge?: string;
  // Zasady/rola dla tego wywolania.
  system: string;
  // Model Claude dla tego wywolania (domyslnie CLAUDE_MODEL); maile: MAIL_MODEL.
  model?: string;
  messages: AiMessage[];
  maxTokens?: number;
  effort?: AiEffort;
  timeoutMs?: number;
}

function textOf(content: Anthropic.Beta.BetaContentBlock[]): string {
  return content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
}

async function claudeCreate(opts: AiTextOptions, format?: Anthropic.Beta.BetaJSONOutputFormat) {
  const res = await client().beta.messages.create(
    {
      model: opts.model || CLAUDE_MODEL,
      max_tokens: opts.maxTokens ?? 8000,
      betas: [FALLBACK_BETA],
      fallbacks: "default",
      system: [
        ...(opts.knowledge
          ? [{ type: "text" as const, text: opts.knowledge, cache_control: { type: "ephemeral" as const, ttl: "1h" as const } }]
          : []),
        { type: "text" as const, text: opts.system, cache_control: { type: "ephemeral" as const } },
      ],
      messages: opts.messages,
      output_config: { effort: opts.effort ?? "medium", ...(format ? { format } : {}) },
    },
    { timeout: opts.timeoutMs ?? 120_000 },
  );
  if (res.stop_reason === "refusal") {
    throw new Error(`Claude odmowil odpowiedzi${res.stop_details?.category ? ` (${res.stop_details.category})` : ""}`);
  }
  if (res.stop_reason === "max_tokens") {
    throw new Error("Claude: odpowiedz ucieta (limit max_tokens)");
  }
  return res;
}

async function openRouterText(opts: AiTextOptions): Promise<string> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error("Brak klucza AI (ANTHROPIC_API_KEY ani OPENROUTER_API_KEY)");
  const res = await fetch(OPENROUTER_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://kalkmate.pl",
      "X-Title": "KalkMate",
    },
    signal: AbortSignal.timeout(opts.timeoutMs ?? 90_000),
    body: JSON.stringify({
      model: OPENROUTER_MODEL,
      messages: [
        { role: "system", content: opts.knowledge ? `${opts.knowledge}\n\n${opts.system}` : opts.system },
        ...opts.messages,
      ],
      max_tokens: opts.maxTokens ?? 8000,
      // gemini-3.8-flash ma obowiazkowy reasoning; "minimal" nie zjada
      // max_tokens na rozumowanie (patrz historia lib/translate.ts).
      reasoning: { effort: "minimal" },
    }),
  });
  if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) throw new Error("Pusta odpowiedz modelu");
  return content.trim();
}

// Zwykla odpowiedz tekstowa.
export async function aiText(opts: AiTextOptions): Promise<string> {
  if (!claudeConfigured()) return openRouterText(opts);
  const text = textOf((await claudeCreate(opts)).content);
  if (!text) throw new Error("Pusta odpowiedz modelu");
  return text;
}

// Odpowiedz w ustalonym ksztalcie JSON (structured outputs na Claude —
// gwarantowany schemat). Na OpenRouter: prosba o JSON w prompcie + walidacja.
export async function aiJson<T>(opts: AiTextOptions & { schema: z.ZodType<T>; jsonSchema: Record<string, unknown> }): Promise<T> {
  let raw: string;
  if (claudeConfigured()) {
    const res = await claudeCreate(opts, { type: "json_schema", schema: opts.jsonSchema });
    raw = textOf(res.content);
  } else {
    raw = await openRouterText({
      ...opts,
      system: `${opts.system}\n\nOdpowiedz WYLACZNIE poprawnym obiektem JSON zgodnym z tym schematem (bez markdown):\n${JSON.stringify(opts.jsonSchema)}`,
    });
    raw = raw.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Model nie zwrocil poprawnego JSON");
  }
  const out = opts.schema.safeParse(parsed);
  if (!out.success) throw new Error(`Niepoprawny JSON od modelu: ${out.error.message.slice(0, 200)}`);
  return out.data;
}

// Historia dla modelu: Claude wymaga, zeby rozmowa zaczynala sie od "user"
// (np. powitanie asystenta na poczatku czatu odcinamy).
export function historyForModel(msgs: { role: string; content: string }[]): AiMessage[] {
  const out: AiMessage[] = msgs
    .filter((m) => (m.role === "user" || m.role === "assistant") && m.content.trim())
    .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));
  while (out.length && out[0].role !== "user") out.shift();
  return out;
}
