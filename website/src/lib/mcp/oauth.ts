// Serwer autoryzacji OAuth 2.1 dla konektora MCP (logika bez HTTP — route'y
// w src/app/oauth/** tylko parsuja zadania i wolaja te funkcje).
//
// Zasady (MCP spec 2025-11-25, Authorization):
//   - klienci publiczni z dynamicznej rejestracji (RFC 7591), redirect_uri
//     tylko z listy dozwolonych (config.ts),
//   - authorization code + PKCE S256 obowiazkowo, kod 60 s i jednorazowy
//     (ponowne uzycie kodu uniewaznia wydane z niego tokeny),
//   - tokeny nieprzezroczyste (losowe), w bazie tylko sha256,
//   - access 1 h, refresh 30 dni z rotacja; ponowne uzycie zrotowanego
//     refresh tokena (po krotkim oknie na wyscig) = kradziez -> uniewaznienie
//     calej rodziny tokenow tej zgody,
//   - token zwiazany z zasobem (RFC 8707: resource = <URL>/api/mcp).

import { prisma } from "@/lib/db";
import {
  ACCESS_TOKEN_TTL_S, AUTH_CODE_TTL_S, REFRESH_REUSE_GRACE_MS, REFRESH_TOKEN_TTL_S,
  redirectAllowedForRegistration, redirectPolicy, resourceUrl, sameResource,
} from "./config";
import { randomId, randomToken, sha256Hex, verifyPkceS256 } from "./crypto";
import { ensureMcpTables, num, numOrNull } from "./db";
import { scopeList, scopeString, type McpScope } from "./scopes";
import { purgeOldAudit, writeAudit } from "./audit";

// ---------------------------------------------------------------------------
// Klienci (DCR)
// ---------------------------------------------------------------------------

export interface McpClient {
  id: string;
  name: string;
  redirectUris: string[];
  clientUri: string | null;
  softwareId: string | null;
  softwareVersion: string | null;
  createdAt: number;
  lastUsedAt: number | null;
  revokedAt: number | null;
}

type Row = Record<string, unknown>;

function clientFromRow(r: Row): McpClient {
  let uris: string[] = [];
  try {
    const v = JSON.parse(String(r.redirectUris));
    if (Array.isArray(v)) uris = v.filter((x) => typeof x === "string");
  } catch { /* pusta lista */ }
  return {
    id: String(r.id), name: String(r.name), redirectUris: uris,
    clientUri: (r.clientUri as string) ?? null, softwareId: (r.softwareId as string) ?? null,
    softwareVersion: (r.softwareVersion as string) ?? null, createdAt: num(r.createdAt),
    lastUsedAt: numOrNull(r.lastUsedAt), revokedAt: numOrNull(r.revokedAt),
  };
}

export type RegisterResult =
  | { ok: true; client: McpClient }
  | { ok: false; error: "invalid_redirect_uri" | "invalid_client_metadata"; description: string };

const MAX_PENDING_CLIENTS = 200; // klienci bez zadnej zgody — ochrona przed zasmiecaniem tabeli
const PENDING_CLIENT_TTL_MS = 24 * 60 * 60_000;

function cleanName(v: unknown): string {
  const s = typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim() : "";
  return s.slice(0, 80);
}

/** Rejestracja klienta (RFC 7591). Wylacznie klienci publiczni (token_endpoint_auth_method=none). */
export async function registerClient(meta: Record<string, unknown>, ip: string | null): Promise<RegisterResult> {
  await ensureMcpTables();
  const uris = meta.redirect_uris;
  if (!Array.isArray(uris) || uris.length === 0 || uris.length > 10 || !uris.every((u) => typeof u === "string" && u.length <= 500)) {
    return { ok: false, error: "invalid_redirect_uri", description: "redirect_uris: wymagana lista 1–10 adresów." };
  }
  const policy = redirectPolicy();
  for (const u of uris as string[]) {
    let parsed: URL;
    try { parsed = new URL(u); } catch {
      return { ok: false, error: "invalid_redirect_uri", description: `Nieprawidłowy adres: ${u}` };
    }
    if (parsed.hash) return { ok: false, error: "invalid_redirect_uri", description: "redirect_uri nie może zawierać fragmentu (#)." };
    if (!redirectAllowedForRegistration(u, policy)) {
      return { ok: false, error: "invalid_redirect_uri", description: `redirect_uri niedozwolony: ${u}` };
    }
  }
  const grantTypes = meta.grant_types;
  if (grantTypes !== undefined) {
    if (!Array.isArray(grantTypes) || grantTypes.some((g) => g !== "authorization_code" && g !== "refresh_token")) {
      return { ok: false, error: "invalid_client_metadata", description: "grant_types: tylko authorization_code i refresh_token." };
    }
  }
  const responseTypes = meta.response_types;
  if (responseTypes !== undefined && (!Array.isArray(responseTypes) || responseTypes.some((t) => t !== "code"))) {
    return { ok: false, error: "invalid_client_metadata", description: "response_types: tylko code." };
  }

  // Sprzatanie: klienci bez zadnego tokena starsi niz doba.
  const now = Date.now();
  await prisma.$executeRaw`
    DELETE FROM "McpOAuthClient" WHERE "createdAt" < ${now - PENDING_CLIENT_TTL_MS} AND "lastUsedAt" IS NULL
      AND NOT EXISTS (SELECT 1 FROM "McpToken" t WHERE t."clientId" = "McpOAuthClient"."id")`;
  const pending = await prisma.$queryRaw<{ n: bigint | number }[]>`
    SELECT COUNT(*) AS n FROM "McpOAuthClient" WHERE "lastUsedAt" IS NULL`;
  if (num(pending[0]?.n) >= MAX_PENDING_CLIENTS) {
    return { ok: false, error: "invalid_client_metadata", description: "Za dużo niezatwierdzonych rejestracji — spróbuj później." };
  }

  const clientUriRaw = typeof meta.client_uri === "string" ? meta.client_uri.trim().slice(0, 300) : "";
  const clientUri = /^https:\/\//i.test(clientUriRaw) ? clientUriRaw : null;
  const id = `kmcp_client_${randomId(18)}`;
  const name = cleanName(meta.client_name) || "Klient MCP";
  await prisma.$executeRaw`
    INSERT INTO "McpOAuthClient" ("id", "name", "redirectUris", "clientUri", "softwareId", "softwareVersion", "registeredIp", "createdAt")
    VALUES (${id}, ${name}, ${JSON.stringify(uris)}, ${clientUri},
            ${typeof meta.software_id === "string" ? meta.software_id.slice(0, 100) : null},
            ${typeof meta.software_version === "string" ? meta.software_version.slice(0, 50) : null},
            ${(ip || "").slice(0, 64) || null}, ${now})`;
  return { ok: true, client: (await getClient(id))! };
}

export async function getClient(id: string | null | undefined): Promise<McpClient | null> {
  if (!id || id.length > 100) return null;
  await ensureMcpTables();
  const rows = await prisma.$queryRaw<Row[]>`SELECT * FROM "McpOAuthClient" WHERE "id" = ${id} LIMIT 1`;
  return rows[0] ? clientFromRow(rows[0]) : null;
}

export async function getActiveClient(id: string | null | undefined): Promise<McpClient | null> {
  const c = await getClient(id);
  return c && !c.revokedAt ? c : null;
}

// ---------------------------------------------------------------------------
// Kody autoryzacyjne
// ---------------------------------------------------------------------------

export async function createAuthCode(p: {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  scopes: McpScope[];
  resource: string;
  adminSessionId: string | null;
}): Promise<string> {
  await ensureMcpTables();
  const code = randomToken("kmcp_code_", 32);
  const now = Date.now();
  await prisma.$executeRaw`
    INSERT INTO "McpAuthCode" ("codeHash", "clientId", "redirectUri", "codeChallenge", "scope", "resource", "adminSessionId", "createdAt", "expiresAt")
    VALUES (${sha256Hex(code)}, ${p.clientId}, ${p.redirectUri}, ${p.codeChallenge}, ${scopeString(p.scopes)}, ${p.resource},
            ${p.adminSessionId}, ${now}, ${now + AUTH_CODE_TTL_S * 1000})`;
  return code;
}

// ---------------------------------------------------------------------------
// Tokeny
// ---------------------------------------------------------------------------

export interface TokenResponse {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
  scope: string;
}

export type TokenError = { error: "invalid_request" | "invalid_grant" | "invalid_client" | "invalid_scope" | "invalid_target" | "unsupported_grant_type"; error_description: string };

async function issuePair(clientId: string, familyId: string, scope: string, resource: string): Promise<TokenResponse> {
  const now = Date.now();
  const access = randomToken("kmcp_at_", 32);
  const refresh = randomToken("kmcp_rt_", 32);
  await prisma.$transaction([
    prisma.$executeRaw`
      INSERT INTO "McpToken" ("id", "tokenHash", "kind", "clientId", "familyId", "scope", "resource", "createdAt", "expiresAt")
      VALUES (${randomId()}, ${sha256Hex(access)}, 'access', ${clientId}, ${familyId}, ${scope}, ${resource}, ${now}, ${now + ACCESS_TOKEN_TTL_S * 1000})`,
    prisma.$executeRaw`
      INSERT INTO "McpToken" ("id", "tokenHash", "kind", "clientId", "familyId", "scope", "resource", "createdAt", "expiresAt")
      VALUES (${randomId()}, ${sha256Hex(refresh)}, 'refresh', ${clientId}, ${familyId}, ${scope}, ${resource}, ${now}, ${now + REFRESH_TOKEN_TTL_S * 1000})`,
    prisma.$executeRaw`UPDATE "McpOAuthClient" SET "lastUsedAt" = ${now} WHERE "id" = ${clientId}`,
  ]);
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_TOKEN_TTL_S, refresh_token: refresh, scope };
}

export async function revokeFamily(familyId: string, reason: string): Promise<number> {
  await ensureMcpTables();
  const n = await prisma.$executeRaw`
    UPDATE "McpToken" SET "revokedAt" = ${Date.now()}, "revokeReason" = ${reason}
    WHERE "familyId" = ${familyId} AND "revokedAt" IS NULL`;
  return Number(n);
}

export async function revokeClient(clientId: string, reason: string): Promise<boolean> {
  await ensureMcpTables();
  const now = Date.now();
  const n = await prisma.$executeRaw`UPDATE "McpOAuthClient" SET "revokedAt" = ${now} WHERE "id" = ${clientId} AND "revokedAt" IS NULL`;
  await prisma.$executeRaw`
    UPDATE "McpToken" SET "revokedAt" = ${now}, "revokeReason" = ${reason} WHERE "clientId" = ${clientId} AND "revokedAt" IS NULL`;
  return Number(n) > 0;
}

export async function revokeAllTokens(reason: string): Promise<number> {
  await ensureMcpTables();
  return Number(await prisma.$executeRaw`
    UPDATE "McpToken" SET "revokedAt" = ${Date.now()}, "revokeReason" = ${reason} WHERE "revokedAt" IS NULL`);
}

function resourceOk(requested: string | null | undefined, bound: string): boolean {
  return !requested || sameResource(requested, bound);
}

export async function exchangeAuthCode(p: {
  code: string;
  clientId: string;
  redirectUri: string;
  codeVerifier: string;
  resource?: string | null;
}): Promise<TokenResponse | TokenError> {
  await ensureMcpTables();
  if (!p.code || !p.clientId || !p.redirectUri || !p.codeVerifier) {
    return { error: "invalid_request", error_description: "Wymagane: code, client_id, redirect_uri, code_verifier." };
  }
  const client = await getActiveClient(p.clientId);
  if (!client) return { error: "invalid_client", error_description: "Nieznany lub odwołany klient." };

  const hash = sha256Hex(p.code);
  const rows = await prisma.$queryRaw<Row[]>`SELECT * FROM "McpAuthCode" WHERE "codeHash" = ${hash} LIMIT 1`;
  const row = rows[0];
  if (!row) return { error: "invalid_grant", error_description: "Nieprawidłowy kod autoryzacyjny." };

  // Jednorazowosc: atomowe "zajecie" kodu. Drugie uzycie = podejrzenie
  // przechwycenia — uniewazniamy tokeny wydane z tego kodu (OAuth 2.1 §4.1.3).
  const now = Date.now();
  const claimed = await prisma.$executeRaw`UPDATE "McpAuthCode" SET "usedAt" = ${now} WHERE "codeHash" = ${hash} AND "usedAt" IS NULL`;
  if (Number(claimed) !== 1) {
    if (row.familyId) await revokeFamily(String(row.familyId), "auth_code_reuse");
    await writeAudit({ clientId: String(row.clientId), familyId: (row.familyId as string) ?? null, tool: "oauth.code_reuse", status: "denied",
      message: "Ponowne użycie kodu autoryzacyjnego — tokeny z tej zgody unieważnione." });
    return { error: "invalid_grant", error_description: "Kod autoryzacyjny został już użyty." };
  }
  if (num(row.expiresAt) < now) return { error: "invalid_grant", error_description: "Kod autoryzacyjny wygasł." };
  if (row.clientId !== p.clientId) return { error: "invalid_grant", error_description: "Kod wydano innemu klientowi." };
  if (row.redirectUri !== p.redirectUri) return { error: "invalid_grant", error_description: "redirect_uri nie zgadza się z autoryzacją." };
  if (!verifyPkceS256(p.codeVerifier, String(row.codeChallenge))) {
    return { error: "invalid_grant", error_description: "Weryfikacja PKCE nie powiodła się." };
  }
  const resource = String(row.resource);
  if (!resourceOk(p.resource, resource)) return { error: "invalid_target", error_description: "resource nie zgadza się z autoryzacją." };

  const familyId = randomId();
  await prisma.$executeRaw`UPDATE "McpAuthCode" SET "familyId" = ${familyId} WHERE "codeHash" = ${hash}`;
  const res = await issuePair(client.id, familyId, String(row.scope), resource);
  await cleanupExpired();
  return res;
}

export async function refreshTokens(p: {
  refreshToken: string;
  clientId: string;
  scope?: string | null;
  resource?: string | null;
}): Promise<TokenResponse | TokenError> {
  await ensureMcpTables();
  if (!p.refreshToken || !p.clientId) return { error: "invalid_request", error_description: "Wymagane: refresh_token, client_id." };
  const hash = sha256Hex(p.refreshToken);
  const rows = await prisma.$queryRaw<Row[]>`SELECT * FROM "McpToken" WHERE "tokenHash" = ${hash} AND "kind" = 'refresh' LIMIT 1`;
  const row = rows[0];
  if (!row) return { error: "invalid_grant", error_description: "Nieprawidłowy refresh token." };
  const familyId = String(row.familyId);
  const now = Date.now();

  if (row.clientId !== p.clientId) return { error: "invalid_grant", error_description: "Token wydano innemu klientowi." };
  if (row.revokedAt != null) return { error: "invalid_grant", error_description: "Refresh token unieważniony." };
  if (row.usedAt != null) {
    // Zrotowany token uzyty ponownie. Tuz po rotacji to zwykle wyscig klienta
    // (rownolegle odswiezanie) — odrzucamy bez kar. Pozniej = kradziez.
    if (now - num(row.usedAt) > REFRESH_REUSE_GRACE_MS) {
      const n = await revokeFamily(familyId, "refresh_reuse");
      await writeAudit({ clientId: p.clientId, familyId, tool: "oauth.refresh_reuse", status: "denied",
        message: `Ponowne użycie zrotowanego refresh tokena — unieważniono rodzinę (${n} tokenów).` });
    }
    return { error: "invalid_grant", error_description: "Refresh token został już użyty." };
  }
  if (num(row.expiresAt) < now) return { error: "invalid_grant", error_description: "Refresh token wygasł." };
  const client = await getActiveClient(p.clientId);
  if (!client) return { error: "invalid_grant", error_description: "Klient odwołany." };
  const resource = String(row.resource);
  if (!resourceOk(p.resource, resource)) return { error: "invalid_target", error_description: "resource nie zgadza się z tokenem." };

  let scope = String(row.scope);
  if (p.scope && p.scope.trim()) {
    const granted = scopeList(scope);
    const asked = p.scope.split(/\s+/).filter((s) => s && s !== "offline_access");
    if (asked.some((s) => !granted.includes(s as McpScope))) {
      return { error: "invalid_scope", error_description: "Nie można rozszerzyć zakresu przy odświeżaniu." };
    }
    if (asked.length) scope = scopeString(asked);
  }

  const claimed = await prisma.$executeRaw`
    UPDATE "McpToken" SET "usedAt" = ${now} WHERE "tokenHash" = ${hash} AND "usedAt" IS NULL AND "revokedAt" IS NULL`;
  if (Number(claimed) !== 1) return { error: "invalid_grant", error_description: "Refresh token został już użyty." };
  // Stare access tokeny tej rodziny przestaja byc potrzebne.
  await prisma.$executeRaw`
    UPDATE "McpToken" SET "revokedAt" = ${now}, "revokeReason" = 'rotated'
    WHERE "familyId" = ${familyId} AND "kind" = 'access' AND "revokedAt" IS NULL`;
  return issuePair(client.id, familyId, scope, resource);
}

/** RFC 7009: zawsze "sukces" dla klienta; refresh token uniewaznia cala rodzine. */
export async function revokeToken(token: string, clientId: string | null): Promise<void> {
  if (!token) return;
  await ensureMcpTables();
  const rows = await prisma.$queryRaw<Row[]>`SELECT "familyId", "kind", "clientId" FROM "McpToken" WHERE "tokenHash" = ${sha256Hex(token)} LIMIT 1`;
  const row = rows[0];
  if (!row) return;
  if (clientId && row.clientId !== clientId) return;
  const familyId = String(row.familyId);
  if (row.kind === "refresh") {
    await revokeFamily(familyId, "client_revoke");
  } else {
    await prisma.$executeRaw`
      UPDATE "McpToken" SET "revokedAt" = ${Date.now()}, "revokeReason" = 'client_revoke'
      WHERE "tokenHash" = ${sha256Hex(token)} AND "revokedAt" IS NULL`;
  }
  await writeAudit({ clientId: String(row.clientId), familyId, tool: "oauth.revoke", status: "info", message: `Klient unieważnił ${row.kind} token.` });
}

// ---------------------------------------------------------------------------
// Weryfikacja access tokena (endpoint MCP)
// ---------------------------------------------------------------------------

export interface AccessContext {
  tokenId: string;
  clientId: string;
  clientName: string;
  familyId: string;
  scopes: McpScope[];
  expiresAt: number;
}

const TOUCH_MS = 60_000;
const _touch = new Map<string, number>();

export async function verifyAccessToken(token: string): Promise<AccessContext | null> {
  if (!token || token.length > 200 || !token.startsWith("kmcp_at_")) return null;
  await ensureMcpTables();
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT t."id", t."clientId", t."familyId", t."scope", t."resource", t."expiresAt", t."revokedAt", c."name" AS "clientName", c."revokedAt" AS "clientRevokedAt"
    FROM "McpToken" t JOIN "McpOAuthClient" c ON c."id" = t."clientId"
    WHERE t."tokenHash" = ${sha256Hex(token)} AND t."kind" = 'access' LIMIT 1`;
  const r = rows[0];
  if (!r) return null;
  const now = Date.now();
  if (r.revokedAt != null || r.clientRevokedAt != null || num(r.expiresAt) < now) return null;
  // Audience (RFC 8707): token tylko dla tego serwera MCP.
  if (!sameResource(String(r.resource), resourceUrl())) return null;
  const id = String(r.id);
  if (now - (_touch.get(id) ?? 0) > TOUCH_MS) {
    _touch.set(id, now);
    if (_touch.size > 5000) _touch.clear();
    prisma.$executeRaw`UPDATE "McpToken" SET "lastUsedAt" = ${now} WHERE "id" = ${id}`.catch(() => {});
  }
  return {
    tokenId: id, clientId: String(r.clientId), clientName: String(r.clientName), familyId: String(r.familyId),
    scopes: scopeList(String(r.scope)), expiresAt: num(r.expiresAt),
  };
}

// ---------------------------------------------------------------------------
// Przeglad dla panelu admina
// ---------------------------------------------------------------------------

export interface GrantView {
  familyId: string;
  scope: string;
  createdAt: number;
  lastUsedAt: number | null;
  refreshExpiresAt: number | null;
  active: boolean;
}

export interface ClientView extends McpClient {
  grants: GrantView[];
}

export async function listClientsWithGrants(): Promise<ClientView[]> {
  await ensureMcpTables();
  const clients = (await prisma.$queryRaw<Row[]>`SELECT * FROM "McpOAuthClient" ORDER BY "createdAt" DESC LIMIT 200`).map(clientFromRow);
  const fam = await prisma.$queryRaw<Row[]>`
    SELECT "clientId", "familyId", MAX("scope") AS scope, MIN("createdAt") AS createdAt, MAX("lastUsedAt") AS lastUsedAt,
      MAX(CASE WHEN "kind" = 'refresh' AND "revokedAt" IS NULL AND "usedAt" IS NULL THEN "expiresAt" END) AS refreshExpiresAt,
      SUM(CASE WHEN "revokedAt" IS NULL AND "expiresAt" > ${Date.now()} THEN 1 ELSE 0 END) AS live
    FROM "McpToken" GROUP BY "clientId", "familyId" ORDER BY createdAt DESC`;
  const by = new Map<string, GrantView[]>();
  for (const f of fam) {
    const list = by.get(String(f.clientId)) ?? [];
    list.push({
      familyId: String(f.familyId), scope: String(f.scope ?? ""), createdAt: num(f.createdAt),
      lastUsedAt: numOrNull(f.lastUsedAt), refreshExpiresAt: numOrNull(f.refreshExpiresAt), active: num(f.live) > 0,
    });
    by.set(String(f.clientId), list);
  }
  return clients
    .map((c) => ({ ...c, grants: by.get(c.id) ?? [] }))
    .filter((c) => c.grants.length > 0 || c.lastUsedAt != null || Date.now() - c.createdAt < 24 * 60 * 60_000);
}

/** Wygasle kody i tokeny starsze niz tydzien + stary dziennik — sprzatanie przy wydawaniu tokenow. */
export async function cleanupExpired(): Promise<void> {
  const cutoff = Date.now() - 7 * 86_400_000;
  await prisma.$executeRaw`DELETE FROM "McpAuthCode" WHERE "expiresAt" < ${cutoff}`;
  await prisma.$executeRaw`DELETE FROM "McpToken" WHERE "expiresAt" < ${cutoff}`;
  await purgeOldAudit();
}
