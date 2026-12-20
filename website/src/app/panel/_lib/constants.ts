import type { Locale } from "@/lib/i18n";

export const DATE_LOCALE: Record<Locale, string> = {
  pl: "pl-PL",
  en: "en-GB",
  de: "de-DE",
  cs: "cs-CZ",
  sk: "sk-SK",
  lt: "lt-LT",
  be: "be-BY",
  es: "es-ES",
  pt: "pt-PT",
  fr: "fr-FR",
  it: "it-IT",
};

export const TAB_IDS = ["orders", "chat", "ai", "calculator", "notes", "tests", "affiliate", "referral", "settings"] as const;
// Zakładki korzystające z danych kalkulatora (jedno wspólne pobranie).
export const CALC_TABS = ["calculator", "notes", "tests"] as const;

// Dane zakładki uznajemy za świeże przez 60 s — powrót do zakładki nie odpala
// ponownie wszystkich zapytań (słabe telefony / mobilny internet).
export const FRESH_MS = 60_000;
// Pakiet startowy przy rejestracji (200 tys.) — punkt odniesienia dla paska salda.
export const TOKEN_REFERENCE = 200_000;
// Kod z pudełka dodaje jednorazowo 2 mln tokenów — punkt odniesienia dla
// szacunku "ile zadań" i tabelki wydajności modeli.
export const LICENSE_TOKENS = 2_000_000;
export const CAPTURES_PAGE = 24;

export function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

// ---------------------------------------------------------------------------
// Adresy zakładek: /panel (= zamówienia), /panel/<slug> dla pozostałych.
// Każda zakładka ma własny URL (odświeżenie / nowa karta zostaje na niej);
// przełączanie w obrębie panelu to history.pushState (bez przeładowania).

type PanelTabId = (typeof TAB_IDS)[number];

export const PANEL_BASE = "/panel";

export const TAB_SLUGS: Record<PanelTabId, string | null> = {
  orders: null,
  chat: "czat",
  ai: "ai",
  calculator: "kalkulator",
  notes: "notatki",
  tests: "sprawdziany",
  affiliate: "partner",
  referral: "polec",
  settings: "ustawienia",
};

/** Slugi obsługiwane przez /panel/[tab] (bez zamówień — te są pod /panel). */
export const PANEL_SLUGS: string[] = TAB_IDS.map((id) => TAB_SLUGS[id]).filter((s): s is string => s !== null);

export function isTabId(v: unknown): v is PanelTabId {
  return typeof v === "string" && (TAB_IDS as readonly string[]).includes(v);
}

export function tabFromSlug(slug: string | null | undefined): PanelTabId | null {
  if (!slug) return null;
  const s = slug.toLowerCase();
  for (const id of TAB_IDS) if (TAB_SLUGS[id] === s) return id;
  return null;
}

export function tabPath(tab: PanelTabId): string {
  const slug = TAB_SLUGS[tab];
  return slug ? `${PANEL_BASE}/${slug}` : PANEL_BASE;
}

/** Zakładka z pathname (/panel → orders, /panel/czat → chat); null = nie panel / nieznany slug. */
export function tabFromPath(pathname: string): PanelTabId | null {
  const p = pathname.replace(/\/+$/, "") || "/";
  if (p === PANEL_BASE) return "orders";
  if (!p.startsWith(PANEL_BASE + "/")) return null;
  const rest = p.slice(PANEL_BASE.length + 1);
  if (rest.includes("/")) return null;
  let slug = rest;
  try { slug = decodeURIComponent(rest); } catch { /* zostaw surowy */ }
  return tabFromSlug(slug);
}

export type PanelReturnNotice = "tokens_success" | "tokens_cancelled";

export type LegacyUrlState = {
  /** Zakładka wymuszona parametrami (null = parametry nie wskazują zakładki). */
  tab: PanelTabId | null;
  notice: PanelReturnNotice | null;
  /** Czy w adresie były parametry do usunięcia (tab / tokens / subscription). */
  hasParams: boolean;
};

// Stare adresy (?tab=<id>, linki w mailach) i powrót z płatności (?tokens=…).
// Subskrypcje wycofane: ?subscription=… i ?tab=subscription → zakładka AI.
// ?tab= przyjmuje też slug (?tab=czat).
export function readLegacyParams(search: string): LegacyUrlState {
  let sp: URLSearchParams;
  try {
    sp = new URLSearchParams(search);
  } catch {
    return { tab: null, notice: null, hasParams: false };
  }
  const tok = sp.get("tokens");
  const sub = sp.get("subscription");
  const tabParam = sp.get("tab");
  let tab: PanelTabId | null = null;
  let notice: PanelReturnNotice | null = null;
  if (tok === "success") { tab = "ai"; notice = "tokens_success"; }
  else if (tok === "cancelled") { tab = "ai"; notice = "tokens_cancelled"; }
  else if (sub !== null || tabParam === "subscription") tab = "ai";
  else if (isTabId(tabParam)) tab = tabParam;
  else if (tabParam) tab = tabFromSlug(tabParam);
  return { tab, notice, hasParams: tok !== null || sub !== null || tabParam !== null };
}

/** Docelowy adres po obsłużeniu parametrów: ścieżka zakładki + pozostałe parametry + hash. */
export function canonicalPanelUrl(tab: PanelTabId, search: string, hash = ""): string {
  const sp = new URLSearchParams(search);
  sp.delete("tokens");
  sp.delete("subscription");
  sp.delete("tab");
  const qs = sp.toString();
  return tabPath(tab) + (qs ? `?${qs}` : "") + hash;
}
