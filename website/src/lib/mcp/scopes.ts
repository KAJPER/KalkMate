// Zakresy (scopes) OAuth konektora MCP. Swiadomie WASKIE: brak zmiany cen,
// kopii zapasowych, moderatorow, sterowania urzadzeniami i eksportu danych
// osobowych klientow (statystyki tylko zagregowane, e-maile maskowane).

export const MCP_SCOPES = {
  "stats:read": "Odczyt zagregowanych statystyk: sprzedaż, lejek konwersji, źródła ruchu, wyniki kampanii",
  "campaigns:write": "Szkice newslettera (bez wysyłki — wysyłkę zatwierdzasz w panelu), mail testowy tylko do Ciebie",
  "coupons:write": "Tworzenie i wyłączanie kuponów rabatowych (z limitem wysokości rabatu)",
  "banners:write": "Tworzenie i edycja banerów na stronie (aktywacja tylko z potwierdzeniem)",
  "blog:write": "Tworzenie szkiców wpisów na blogu (bez publikacji)",
  "partners:read": "Odczyt programu partnerskiego (kody, sprzedaż, saldo; e-maile maskowane)",
  "mailing:read": "Odczyt automatycznych maili: lista flow, statystyki wysyłek, podgląd treści, przychód z maili",
  "mailing:write": "Włączanie i wyłączanie automatycznych maili (bez wysyłki do klientów z poziomu AI)",
} as const;

export type McpScope = keyof typeof MCP_SCOPES;
export const ALL_SCOPES = Object.keys(MCP_SCOPES) as McpScope[];

/** Akceptowany, ale nieznaczacy (refresh token wydajemy zawsze) — Claude dokleja go, gdy jest w metadanych. */
export const OFFLINE_ACCESS = "offline_access";

export function isScope(s: string): s is McpScope {
  return Object.prototype.hasOwnProperty.call(MCP_SCOPES, s);
}

/**
 * Parsuje parametr scope. Pusty/brak = wszystkie zakresy (strona zgody i tak
 * pozwala odznaczyc). Nieznany zakres = null (blad invalid_scope).
 */
export function parseScopeParam(raw: string | null | undefined): McpScope[] | null {
  const parts = (raw || "").split(/\s+/).map((s) => s.trim()).filter(Boolean).filter((s) => s !== OFFLINE_ACCESS);
  if (!raw || !raw.trim()) return [...ALL_SCOPES];
  const out: McpScope[] = [];
  for (const p of parts) {
    if (!isScope(p)) return null;
    if (!out.includes(p)) out.push(p);
  }
  // Same "offline_access" = wszystkie (jak brak parametru).
  return out.length ? out : [...ALL_SCOPES];
}

export function scopeString(scopes: readonly string[]): string {
  return ALL_SCOPES.filter((s) => scopes.includes(s)).join(" ");
}

export function scopeList(s: string | null | undefined): McpScope[] {
  return (s || "").split(/\s+/).filter(isScope);
}
