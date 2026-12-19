import { fetchJson } from "./fetchJson";
import type { PanelStore } from "./panelStore";
import type { AiMode, AiModel } from "./types";

// Klucze PanelStore dla zakładki AI (ustawienia modelu/trybu + saldo tokenów).
// Saldo zmieniają też inne zakładki (odpowiedź czatu zwraca tokensLeft).
export const AI = {
  model: "ai.model",
  mode: "ai.mode",
  customPrompt: "ai.customPrompt",
  promptDraft: "ai.promptDraft",
  promptMax: "ai.promptMax",
  promptOpen: "ai.promptOpen",
  promptMsg: "ai.promptMsg",
  models: "ai.models",
  saving: "ai.saving",
  loadError: "ai.loadError",
  // null = jeszcze nie wczytane (nie pokazujemy fikcyjnego salda przed odpowiedzią API)
  tokenBalance: "ai.tokenBalance",
} as const;

// Klucz świeżości / przerywania żądania ustawień AI.
export const AI_FETCH = "ai";

type AiSettingsResponse = {
  aiModel?: string;
  aiMode?: string;
  aiCustomPrompt?: unknown;
  aiCustomPromptMax?: unknown;
  models?: unknown;
  tokenBalance?: unknown;
};

/**
 * GET /api/user/ai-settings → store. Nowsze wywołanie przerywa starsze (np.
 * dociągnięcie salda po płatności vs. wejście w zakładkę), więc stara odpowiedź
 * nie nadpisze nowszej.
 */
export async function loadAiSettings(store: PanelStore, ac: AbortController = store.begin(AI_FETCH)): Promise<void> {
  const r = await fetchJson<AiSettingsResponse>("/api/user/ai-settings", { cache: "no-store", signal: ac.signal });
  if (r.aborted || !store.isCurrent(AI_FETCH, ac)) return;
  store.end(AI_FETCH, ac);
  const j = r.data;
  if (!r.ok || !j) {
    store.set(AI.loadError, true);
    return;
  }
  store.set(AI.loadError, false);
  store.set(AI.model, j.aiModel || "default");
  store.set<AiMode>(AI.mode, j.aiMode === "raw" || j.aiMode === "custom" ? j.aiMode : "matura");
  const cp = typeof j.aiCustomPrompt === "string" ? j.aiCustomPrompt : "";
  // Szkic nadpisujemy tylko, gdy nie był edytowany — wcześniej dociągnięcie
  // salda (np. 3 s / 10 s po płatności) kasowało wpisywany właśnie prompt.
  const prevSaved = store.get<string>(AI.customPrompt, "");
  const draft = store.get<string>(AI.promptDraft, "");
  if (draft === prevSaved) store.set(AI.promptDraft, cp);
  store.set(AI.customPrompt, cp);
  if (typeof j.aiCustomPromptMax === "number") store.set(AI.promptMax, j.aiCustomPromptMax);
  store.set<AiModel[]>(AI.models, Array.isArray(j.models) ? (j.models as AiModel[]) : []);
  if (typeof j.tokenBalance === "number") store.set(AI.tokenBalance, j.tokenBalance);
  store.markFetched(AI_FETCH);
}
