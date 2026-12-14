// Odczyt zgody cookies zapisanej przez CookieBanner (ten sam klucz i wersja).
// "all" = zgoda na cookies analityczne; "essential" = tylko niezbedne.

export const CONSENT_STORAGE_KEY = "kalkmate-cookie-consent";
// "2" (2026-10-28): nowy cel analityki — przebieg wizyty przy rozmowie w czacie
// (SupportWidget). Stare zgody go nie obejmowaly, wiec baner pyta ponownie.
export const CONSENT_VERSION = "2"; // musi byc zgodne z VERSION w CookieBanner
export const CONSENT_EVENT = "kalkmate:cookie-consent";

export function hasAnalyticsConsent(): boolean {
  try {
    const raw = localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return false;
    const rec = JSON.parse(raw) as { v?: string; choice?: string };
    // Stara wersja zgody = brak zgody (CookieBanner i tak zapyta ponownie).
    return rec?.v === CONSENT_VERSION && rec?.choice === "all";
  } catch {
    return false;
  }
}

// Czy uzytkownik juz wybral (dowolna opcja, aktualna wersja) — tzn. baner
// cookies NIE jest pokazywany (ta sama regula co read() w CookieBanner).
export function hasConsentChoice(): boolean {
  try {
    const raw = localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return false;
    const rec = JSON.parse(raw) as { v?: string };
    return rec?.v === CONSENT_VERSION;
  } catch {
    return false;
  }
}

// Ponowne otwarcie banera z linku "Ustawienia cookies" (stopka) — wycofanie
// zgody musi byc tak latwe jak jej udzielenie (art. 7 ust. 3 RODO).
export const OPEN_CONSENT_EVENT = "kalkmate:open-cookie-settings";

export function openCookieSettings(): void {
  try {
    window.dispatchEvent(new CustomEvent(OPEN_CONSENT_EVENT));
  } catch {
    /* brak window (SSR) */
  }
}

// Dane zapisywane wylacznie za zgoda analityczna — kasowane przy jej wycofaniu.
const CONSENT_GATED_STORAGE = ["km-attr", "km-support-journey"];
const CLARITY_COOKIES = ["_clck", "_clsk", "CLID", "ANONCHK", "MR", "MUID", "SM"];

export function clearAnalyticsData(): void {
  for (const k of CONSENT_GATED_STORAGE) {
    try { localStorage.removeItem(k); } catch { /* ignore */ }
    try { sessionStorage.removeItem(k); } catch { /* ignore */ }
  }
  const host = location.hostname;
  const domains = ["", host, `.${host}`, `.${host.split(".").slice(-2).join(".")}`];
  for (const name of CLARITY_COOKIES) {
    for (const d of domains) {
      document.cookie = `${name}=; Max-Age=0; path=/${d ? `; domain=${d}` : ""}`;
    }
  }
}
