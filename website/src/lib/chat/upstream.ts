// Wywolanie OpenRouter dla czatu webowego: budowa wiadomosci + fetch z timeoutem.
import { UPSTREAM_TIMEOUT_MS } from "./limits";
import type { IncomingAttachment } from "./request";
import type { OpenRouterUsage } from "@/lib/aiCost";

export const OPENROUTER_DEFAULT_MODEL =
  process.env.OPENROUTER_DEFAULT_MODEL || "google/gemini-3.1-pro-preview";
const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

export type ChatTurn = { role: "user" | "assistant"; content: string };

type ContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

export type OpenRouterMessage =
  | { role: "system" | "user" | "assistant"; content: string | ContentPart[] };

export type OpenRouterResponse = {
  choices?: { message?: { content?: unknown }; finish_reason?: string }[];
  usage?: OpenRouterUsage & { total_tokens?: number };
};

export function isUpstreamConfigured(): boolean {
  return !!process.env.OPENROUTER_API_KEY;
}

/** Polaczenie timeoutu z rozlaczeniem klienta (bez AbortSignal.any — kompatybilnosc z typami/Node). */
export function linkedSignal(clientSignal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(new Error("timeout")), timeoutMs);
  t.unref?.();
  if (clientSignal) {
    if (clientSignal.aborted) ctrl.abort(new Error("client aborted"));
    else clientSignal.addEventListener("abort", () => ctrl.abort(new Error("client aborted")), { once: true });
  }
  ctrl.signal.addEventListener("abort", () => clearTimeout(t), { once: true });
  return ctrl.signal;
}

export function buildOpenRouterMessages(
  systemPrompt: string,
  history: ChatTurn[],
  lastText: string,
  attachments: IncomingAttachment[]
): OpenRouterMessage[] {
  const parts: ContentPart[] = [];
  if (lastText) parts.push({ type: "text", text: lastText });
  for (const a of attachments) parts.push({ type: "image_url", image_url: { url: a.dataUrl } });
  return [
    { role: "system", content: systemPrompt },
    ...history,
    { role: "user", content: parts.length === 1 && parts[0].type === "text" ? lastText : parts },
  ];
}

export type UpstreamResult =
  | { ok: true; data: OpenRouterResponse }
  | { ok: false };

/** Wywoluje model. Blad sieci / status != 2xx -> {ok:false} (szczegoly w logu). */
export async function callOpenRouter(
  model: string,
  messages: OpenRouterMessage[],
  maxTokens: number,
  clientSignal: AbortSignal | undefined
): Promise<UpstreamResult> {
  try {
    const response = await fetch(OPENROUTER_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "https://kalkmate.pl",
        "X-Title": "KalkMate",
      },
      body: JSON.stringify({ model, messages, temperature: 0.3, max_tokens: maxTokens }),
      signal: linkedSignal(clientSignal, UPSTREAM_TIMEOUT_MS),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.error(`[chat] OpenRouter ${response.status} (model=${model}):`, detail.slice(0, 500));
      return { ok: false };
    }
    return { ok: true, data: (await response.json()) as OpenRouterResponse };
  } catch (e) {
    console.error(`[chat] OpenRouter fetch fail (model=${model}):`, e);
    return { ok: false };
  }
}
