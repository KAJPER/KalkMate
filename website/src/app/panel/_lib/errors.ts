import type { FetchJsonResult } from "./fetchJson";
import type { PanelDict } from "./panelDict";
import type { ChatError } from "./types";

// Komunikat błędu z wyniku fetchJson: 401 → sesja wygasła, 0 → sieć,
// w pozostałych przypadkach komunikat serwera albo fallback.
export function errText(t: PanelDict, r: FetchJsonResult, fallback: string): string {
  return r.status === 401 ? t.sessionExpired : r.status === 0 ? t.errNetwork : r.error || fallback;
}

// Błąd wysyłki w AI Chat — zrozumiały komunikat zamiast surowego statusu.
export function chatErrorFrom(t: PanelDict, r: FetchJsonResult): ChatError {
  switch (r.status) {
    case 0: return { text: t.errNetwork };
    case 401: return { text: t.sessionExpired };
    case 402: return { text: t.chatNoTokens, action: "ai" };
    case 403: return { text: t.chatNoAccess, action: "ai" };
    case 413: return { text: t.chatTooLarge };
    case 415: return { text: t.chatOnlyImages };
    case 429: return { text: t.chatTooMany };
    case 502:
    case 503:
    case 504: return { text: t.chatUpstream };
    default: return { text: (!r.notJson && r.error) || `${t.serverError(r.status)} ${t.tryAgain}` };
  }
}

/** Kopiowanie do schowka z fallbackiem dla starszych przeglądarek / braku uprawnień. */
export async function copyToClipboard(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); } catch { /* brak schowka */ }
    document.body.removeChild(ta);
  }
}
