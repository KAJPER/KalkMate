import { NextRequest } from "next/server";
import { getAdminIdentity } from "@/lib/admin-auth";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { CONSENT_TTL_S, isLoopbackRedirect, issuerUrl, publicBaseUrl, redirectMatches, resourceUrl, sameResource } from "@/lib/mcp/config";
import { isValidCodeChallenge, sha256Hex, signPayload, verifyPayload } from "@/lib/mcp/crypto";
import { disabledGuard, json } from "@/lib/mcp/http";
import { createAuthCode, getActiveClient, type McpClient } from "@/lib/mcp/oauth";
import { isScope, parseScopeParam, scopeString, type McpScope } from "@/lib/mcp/scopes";
import { consentPage, errorPage, htmlResponse, loginPage, moderatorDeniedPage, redirectPage } from "@/lib/mcp/consentPage";
import { writeAudit } from "@/lib/mcp/audit";

// /oauth/authorize — strona zgody konektora MCP.
//
// GET  (z claude.ai): walidacja klienta/redirect_uri/PKCE/scope/resource, potem
//      - brak sesji admina      -> formularz logowania (POST /api/admin/auth) i powrot tutaj,
//      - sesja moderatora       -> 403 (zgode daje tylko wlasciciel),
//      - sesja wlasciciela      -> zakresy do odznaczenia + "Zezwól / Odmów".
// POST (formularz zgody): podpisany ladunek `tx` (HMAC, 10 min, zwiazany z id
//      sesji admina) — atakujacy nie podmieni redirect_uri/zakresow ani nie
//      wysle formularza z cudzej strony (ciasteczko SameSite=Lax + sprawdzenie Origin).
export const dynamic = "force-dynamic";

interface ConsentTx {
  c: string; // client_id
  r: string; // redirect_uri
  cc: string; // code_challenge
  s: McpScope[]; // zadane zakresy
  st: string | null; // state
  res: string; // resource
  sid: string; // sha256(id sesji admina)
  exp: number; // unix s
}

function redirectWith(redirectUri: string, params: Record<string, string | null | undefined>): string {
  const u = new URL(redirectUri);
  for (const [k, v] of Object.entries(params)) if (v != null && v !== "") u.searchParams.set(k, v);
  u.searchParams.set("iss", issuerUrl()); // RFC 9207
  return u.toString();
}

function errorRedirect(redirectUri: string, error: string, description: string, state: string | null): Response {
  return Response.redirect(redirectWith(redirectUri, { error, error_description: description, state }), 302);
}

function rateLimited(req: NextRequest): Response | null {
  const rl = rateLimit(`mcp-authorize:${clientIp(req)}`, 60, 10 * 60_000);
  return rl.ok ? null : errorPage("Za dużo prób", "Spróbuj ponownie za kilka minut.", 429);
}

export async function GET(req: NextRequest) {
  const off = disabledGuard();
  if (off) return off;
  const limited = rateLimited(req);
  if (limited) return limited;

  const q = req.nextUrl.searchParams;
  const clientId = q.get("client_id") || "";
  const redirectUri = q.get("redirect_uri") || "";
  const state = q.get("state");

  // Bledy klienta/redirect_uri pokazujemy na stronie — NIE przekierowujemy
  // na niezweryfikowany adres (open redirect).
  const client = await getActiveClient(clientId);
  if (!client) return errorPage("Nieznana aplikacja", "Ten klient nie jest zarejestrowany albo dostęp został odwołany.");
  if (!redirectUri || !redirectMatches(redirectUri, client.redirectUris)) {
    return errorPage("Nieprawidłowy adres powrotu", "redirect_uri nie zgadza się z rejestracją klienta.");
  }

  if (state && state.length > 1000) return errorRedirect(redirectUri, "invalid_request", "state za długi", null);
  if (q.get("response_type") !== "code") return errorRedirect(redirectUri, "unsupported_response_type", "Obsługiwane tylko response_type=code.", state);
  const challenge = q.get("code_challenge") || "";
  if (q.get("code_challenge_method") !== "S256" || !isValidCodeChallenge(challenge)) {
    return errorRedirect(redirectUri, "invalid_request", "Wymagane PKCE: code_challenge + code_challenge_method=S256.", state);
  }
  const scopes = parseScopeParam(q.get("scope"));
  if (!scopes) return errorRedirect(redirectUri, "invalid_scope", "Nieznany zakres (scope).", state);
  const resourceParam = q.get("resource");
  if (resourceParam && !sameResource(resourceParam, resourceUrl())) {
    return errorRedirect(redirectUri, "invalid_target", `Nieznany zasób — użyj ${resourceUrl()}.`, state);
  }

  const identity = await getAdminIdentity(req);
  if (!identity) return loginPage(client.name);
  if (identity.moderator) {
    await writeAudit({ clientId: client.id, clientName: client.name, tool: "oauth.authorize", status: "denied",
      message: `Próba zgody z konta moderatora ${identity.moderator.username}.` });
    return moderatorDeniedPage();
  }

  const tx: ConsentTx = {
    c: client.id, r: redirectUri, cc: challenge, s: scopes, st: state, res: resourceUrl(),
    sid: sha256Hex(identity.sessionId), exp: Math.floor(Date.now() / 1000) + CONSENT_TTL_S,
  };
  return consentView(client, tx);
}

function consentView(client: McpClient, tx: ConsentTx, error?: string): Response {
  return consentPage({
    clientName: client.name,
    clientId: client.id,
    redirectUri: tx.r,
    loopbackOnly: client.redirectUris.every(isLoopbackRedirect),
    requested: tx.s,
    tx: signPayload("consent", tx),
    error,
  });
}

function sameOriginPost(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin || origin === "null") {
    // Brak Origin (stare przegladarki) — opieramy sie na SameSite=Lax + podpisie.
    return req.headers.get("sec-fetch-site") !== "cross-site";
  }
  try {
    const host = new URL(origin).host.toLowerCase();
    const allowed = new Set([new URL(publicBaseUrl()).host, (req.headers.get("host") || "").toLowerCase()]);
    return allowed.has(host);
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  const off = disabledGuard();
  if (off) return off;
  const limited = rateLimited(req);
  if (limited) return limited;
  if (!sameOriginPost(req)) return errorPage("Odrzucono", "Formularz zgody wysłany z innej strony.", 403);

  const wantsJson = (req.headers.get("accept") || "").includes("application/json");
  const form = await req.formData().catch(() => null);
  if (!form) return errorPage("Błąd", "Nieprawidłowe dane formularza.");
  const tx = verifyPayload<ConsentTx>("consent", String(form.get("tx") ?? ""));
  if (!tx || typeof tx.exp !== "number" || tx.exp < Date.now() / 1000) {
    return errorPage("Sesja zgody wygasła", "Formularz był otwarty zbyt długo albo został zmieniony. Połącz konektor ponownie.");
  }

  const identity = await getAdminIdentity(req);
  if (!identity) return errorPage("Wylogowano", "Sesja panelu wygasła — połącz konektor ponownie.", 401);
  if (identity.moderator) return moderatorDeniedPage();
  if (sha256Hex(identity.sessionId) !== tx.sid) return errorPage("Odrzucono", "Formularz zgody należy do innej sesji.", 403);

  const client = await getActiveClient(tx.c);
  if (!client || !redirectMatches(tx.r, client.redirectUris)) return errorPage("Nieznana aplikacja", "Klient został odwołany w międzyczasie.");

  const finish = (url: string) => (wantsJson ? json({ redirect_to: url }) : redirectPage(url));

  if (form.get("decision") !== "allow") {
    await writeAudit({ clientId: client.id, clientName: client.name, tool: "oauth.authorize", status: "denied", message: "Właściciel odmówił dostępu." });
    return finish(redirectWith(tx.r, { error: "access_denied", error_description: "Właściciel odmówił dostępu.", state: tx.st }));
  }

  const chosen = form.getAll("scope").map(String).filter((s): s is McpScope => isScope(s) && tx.s.includes(s));
  if (chosen.length === 0) {
    const fresh = { ...tx, exp: Math.floor(Date.now() / 1000) + CONSENT_TTL_S };
    const page = consentView(client, fresh, "Zaznacz co najmniej jedno uprawnienie albo kliknij „Odmów”.");
    return wantsJson ? json({ error: "no_scope" }, 400) : htmlResponse(await page.text(), 400);
  }

  const code = await createAuthCode({
    clientId: client.id, redirectUri: tx.r, codeChallenge: tx.cc, scopes: chosen, resource: tx.res, adminSessionId: identity.sessionId,
  });
  await writeAudit({ clientId: client.id, clientName: client.name, tool: "oauth.authorize", status: "info",
    message: `Zgoda właściciela: ${scopeString(chosen)}`, args: { redirect_uri: tx.r } });
  return finish(redirectWith(tx.r, { code, state: tx.st }));
}
