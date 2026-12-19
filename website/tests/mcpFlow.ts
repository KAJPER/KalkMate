// Pomocnicy testow konektora MCP: pelny przeplyw OAuth (DCR -> zgoda
// wlasciciela -> kod -> token) na prawdziwych route handlerach.
// Importowac DOPIERO w tescie, po ustawieniu env (setupEnv.ts + MCP_*).
import { createHash, randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import { ADMIN_COOKIE_NAME } from "@/lib/admin-session";
import { createAdminSession } from "@/lib/admin-auth";
import { POST as registerPOST } from "@/app/oauth/register/route";
import { GET as authorizeGET, POST as authorizePOST } from "@/app/oauth/authorize/route";
import { POST as tokenPOST } from "@/app/oauth/token/route";
import { handleMcpRequest } from "@/lib/mcp/server";

export const BASE = "http://localhost";
export const RESOURCE = `${BASE}/api/mcp`;
export const CLAUDE_CB = "https://claude.ai/api/mcp/auth_callback";

export function pkce() {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

export async function ownerCookie(): Promise<string> {
  const { cookie } = await createAdminSession("vitest", "127.0.0.1");
  return `${ADMIN_COOKIE_NAME}=${cookie}`;
}

export async function register(redirectUris: string[] = [CLAUDE_CB], name = "Claude") {
  const res = await registerPOST(new NextRequest(`${BASE}/oauth/register`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-real-ip": `10.0.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` },
    body: JSON.stringify({ redirect_uris: redirectUris, client_name: name, token_endpoint_auth_method: "none" }),
  }));
  return { status: res.status, body: await safeJson(res) };
}

async function safeJson(res: Response): Promise<Record<string, any>> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const t = await res.text();
  try { return JSON.parse(t); } catch { return {}; }
}

export function authorizeUrl(p: { clientId: string; challenge: string; scope?: string; redirectUri?: string; state?: string; resource?: string; method?: string }) {
  const u = new URL(`${BASE}/oauth/authorize`);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("client_id", p.clientId);
  u.searchParams.set("redirect_uri", p.redirectUri ?? CLAUDE_CB);
  u.searchParams.set("code_challenge", p.challenge);
  u.searchParams.set("code_challenge_method", p.method ?? "S256");
  u.searchParams.set("state", p.state ?? "st-123");
  u.searchParams.set("resource", p.resource ?? RESOURCE);
  if (p.scope !== undefined) u.searchParams.set("scope", p.scope);
  return u.toString();
}

export async function getConsent(url: string, cookie?: string) {
  const res = await authorizeGET(new NextRequest(url, { headers: cookie ? { cookie } : {} }));
  const html = res.status === 302 ? "" : await res.text();
  const tx = /name="tx" value="([^"]+)"/.exec(html)?.[1] ?? null;
  return { res, html, tx };
}

export async function submitConsent(tx: string, cookie: string, scopes: string[], decision = "allow") {
  const form = new URLSearchParams({ tx, decision });
  for (const s of scopes) form.append("scope", s);
  const res = await authorizePOST(new NextRequest(`${BASE}/oauth/authorize`, {
    method: "POST",
    headers: { cookie, origin: BASE, accept: "application/json", "content-type": "application/x-www-form-urlencoded" },
    body: form.toString(),
  }));
  const body = await res.json();
  return { status: res.status, redirect: body.redirect_to ? new URL(body.redirect_to) : null, body };
}

let ipSeq = 0;
export async function token(params: Record<string, string>) {
  const res = await tokenPOST(new NextRequest(`${BASE}/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", "x-real-ip": `10.9.${++ipSeq}.9` },
    body: new URLSearchParams(params).toString(),
  }));
  return { status: res.status, body: await safeJson(res), headers: res.headers };
}

/** Pelny przeplyw: rejestracja, zgoda (wybrane zakresy), wymiana kodu. */
export async function fullFlow(scopes: string[]) {
  const reg = await register();
  const clientId = reg.body.client_id as string;
  const { verifier, challenge } = pkce();
  const cookie = await ownerCookie();
  const { tx } = await getConsent(authorizeUrl({ clientId, challenge, scope: scopes.join(" ") }), cookie);
  if (!tx) throw new Error("brak formularza zgody");
  const c = await submitConsent(tx, cookie, scopes);
  const code = c.redirect!.searchParams.get("code")!;
  const t = await token({ grant_type: "authorization_code", code, client_id: clientId, redirect_uri: CLAUDE_CB, code_verifier: verifier, resource: RESOURCE });
  return { clientId, verifier, code, cookie, ...t.body } as {
    clientId: string; verifier: string; code: string; cookie: string; access_token: string; refresh_token: string; scope: string;
  };
}

let rpcId = 0;
export async function mcp(accessToken: string | null, method: string, params: Record<string, unknown> = {}) {
  const res = await handleMcpRequest(new Request(RESOURCE, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-11-25",
      ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
  }));
  const text = await res.text();
  let body: { result?: Record<string, unknown>; error?: { message: string } } | null = null;
  try { body = JSON.parse(text); } catch { /* nie-JSON */ }
  return { status: res.status, headers: res.headers, body };
}

export async function callTool(accessToken: string, name: string, args: Record<string, unknown> = {}) {
  const r = await mcp(accessToken, "tools/call", { name, arguments: args });
  const result = r.body?.result as { content?: { text: string }[]; isError?: boolean } | undefined;
  const text = result?.content?.[0]?.text ?? "";
  const nl = text.indexOf("\n\n");
  let data: unknown = null;
  if (nl >= 0) { try { data = JSON.parse(text.slice(nl + 2)); } catch { /* sam tekst */ } }
  return { status: r.status, isError: !!result?.isError, text, data: data as Record<string, unknown> | null, raw: r };
}
