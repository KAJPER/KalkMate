// Konfiguracja zdalnego serwera MCP (konektor claude.ai) — patrz docs/mcp-connector.md.
//
// Zmienne srodowiskowe:
//   MCP_ENABLED=1            — bez tego WSZYSTKIE endpointy MCP/OAuth/.well-known zwracaja 404
//   MCP_PUBLIC_URL           — publiczny adres strony (domyslnie NEXTAUTH_URL, potem https://kalkmate.pl);
//                              z niego issuer OAuth i adres zasobu <URL>/api/mcp
//   MCP_ALLOWED_REDIRECTS    — dozwolone redirect_uri przy rejestracji klienta (DCR), po przecinku.
//                              Specjalna wartosc "loopback" = http://localhost:<dowolny port>/... i
//                              http://127.0.0.1:<port>/... (MCP Inspector, Claude Code — RFC 8252).
//                              Domyslnie: callbacki claude.ai/claude.com + loopback.
//   MCP_ALLOWED_ORIGINS      — dodatkowe naglowki Origin akceptowane przez /api/mcp (po przecinku)
//   MCP_OWNER_EMAIL          — adres, na ktory idzie send_newsletter_test (domyslnie ADMIN_ALERT_EMAIL / kontakt@)
//   MCP_COUPON_MAX_PERCENT   — najwiekszy rabat %, jaki moze utworzyc AI (domyslnie 30)
//   MCP_COUPON_MAX_FIXED_PLN — najwiekszy rabat kwotowy w zl (domyslnie 100)

import { CONTACT_EMAIL } from "@/lib/mailer";

export const MCP_SERVER_NAME = "kalkmate-shop";
export const MCP_SERVER_VERSION = "1.0.0";

/** Callbacki hostowanych aplikacji Claude (claude.ai web/desktop/mobile) — docs Anthropic. */
export const CLAUDE_CALLBACKS = [
  "https://claude.ai/api/mcp/auth_callback",
  "https://claude.com/api/mcp/auth_callback",
];

export const ACCESS_TOKEN_TTL_S = 60 * 60; // 1 h
export const REFRESH_TOKEN_TTL_S = 30 * 24 * 60 * 60; // 30 dni (rotacja przy kazdym uzyciu)
export const AUTH_CODE_TTL_S = 60; // kod autoryzacyjny: 60 s, jednorazowy
/** Ponowne uzycie zrotowanego refresh tokena w tym oknie = wyscig klienta (bez uniewaznienia rodziny). */
export const REFRESH_REUSE_GRACE_MS = 15_000;
/** Okno na decyzje na stronie zgody (podpisany formularz). */
export const CONSENT_TTL_S = 10 * 60;

export function mcpEnabled(): boolean {
  return process.env.MCP_ENABLED === "1";
}

export function publicBaseUrl(): string {
  const raw = (process.env.MCP_PUBLIC_URL || process.env.NEXTAUTH_URL || "https://kalkmate.pl").trim();
  try {
    const u = new URL(raw);
    return `${u.protocol}//${u.host}`.toLowerCase();
  } catch {
    return "https://kalkmate.pl";
  }
}

export function issuerUrl(): string {
  return publicBaseUrl();
}

/** Kanoniczny adres zasobu (RFC 8707) = adres endpointu MCP, bez ukosnika na koncu. */
export function resourceUrl(): string {
  return `${publicBaseUrl()}/api/mcp`;
}

export function resourceMetadataUrl(): string {
  return `${publicBaseUrl()}/.well-known/oauth-protected-resource/api/mcp`;
}

/** Porownanie adresu zasobu: schemat/host bez rozroznienia wielkosci liter, bez koncowego "/". */
export function sameResource(a: string, b: string): boolean {
  const norm = (s: string): string | null => {
    try {
      const u = new URL(s.trim());
      if (u.hash) return null;
      return `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, "")}${u.search}`.toLowerCase();
    } catch {
      return null;
    }
  };
  const x = norm(a);
  return x !== null && x === norm(b);
}

export interface RedirectPolicy {
  exact: Set<string>;
  loopback: boolean;
}

export function redirectPolicy(): RedirectPolicy {
  const raw = process.env.MCP_ALLOWED_REDIRECTS;
  const items = raw && raw.trim()
    ? raw.split(",").map((s) => s.trim()).filter(Boolean)
    : [...CLAUDE_CALLBACKS, "loopback"];
  const exact = new Set<string>();
  let loopback = false;
  for (const it of items) {
    if (it.toLowerCase() === "loopback") loopback = true;
    else exact.add(it);
  }
  return { exact, loopback };
}

/** Adres loopback (RFC 8252): http://localhost|127.0.0.1|[::1] z dowolnym portem. */
export function isLoopbackRedirect(uri: string): boolean {
  try {
    const u = new URL(uri);
    return u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname) && !u.username && !u.password && !u.hash;
  } catch {
    return false;
  }
}

/** Czy redirect_uri wolno zarejestrowac (DCR). */
export function redirectAllowedForRegistration(uri: string, policy = redirectPolicy()): boolean {
  if (policy.exact.has(uri)) return true;
  return policy.loopback && isLoopbackRedirect(uri);
}

/**
 * Czy redirect_uri z /oauth/authorize pasuje do zarejestrowanego: dokladnie,
 * a dla loopback — z pominieciem portu (RFC 8252 §7.3; Claude Code uzywa losowego portu).
 */
export function redirectMatches(requested: string, registered: string[]): boolean {
  if (registered.includes(requested)) return true;
  if (!isLoopbackRedirect(requested)) return false;
  const strip = (s: string) => {
    const u = new URL(s);
    return `${u.protocol}//${u.hostname}${u.pathname}${u.search}`;
  };
  const want = strip(requested);
  return registered.some((r) => isLoopbackRedirect(r) && strip(r) === want);
}

export function allowedOrigins(): Set<string> {
  const extra = (process.env.MCP_ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  return new Set([publicBaseUrl(), "https://claude.ai", "https://claude.com", ...extra]);
}

export function ownerEmail(): string {
  return (process.env.MCP_OWNER_EMAIL || process.env.ADMIN_ALERT_EMAIL || CONTACT_EMAIL).trim();
}

export function couponLimits(): { maxPercent: number; maxFixedPln: number } {
  const p = Number(process.env.MCP_COUPON_MAX_PERCENT);
  const f = Number(process.env.MCP_COUPON_MAX_FIXED_PLN);
  return {
    maxPercent: Number.isFinite(p) && p >= 1 && p <= 100 ? Math.floor(p) : 30,
    maxFixedPln: Number.isFinite(f) && f > 0 ? f : 100,
  };
}
