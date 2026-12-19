// Serwer autoryzacji konektora MCP: metadane, DCR, zgoda wlasciciela,
// authorization code + PKCE, rotacja refresh tokenow, MCP_ENABLED.
import { NextRequest } from "next/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

process.env.MCP_ENABLED = "1";
process.env.MCP_PUBLIC_URL = "http://localhost";

import { prisma } from "./helpers/db";
import { createAdminSession } from "@/lib/admin-auth";
import { createModerator } from "@/lib/admin-moderators";
import { ADMIN_COOKIE_NAME } from "@/lib/admin-session";
import { GET as prmRoot } from "@/app/.well-known/oauth-protected-resource/route";
import { GET as prmPath } from "@/app/.well-known/oauth-protected-resource/[...path]/route";
import { GET as asMeta } from "@/app/.well-known/oauth-authorization-server/route";
import { POST as revokePOST } from "@/app/oauth/revoke/route";
import { GET as adminClientsGET } from "@/app/api/admin/mcp/clients/route";
import { GET as adminAuditGET } from "@/app/api/admin/mcp/audit/route";
import { DELETE as adminRevokeClient } from "@/app/api/admin/mcp/clients/[id]/route";
import { REFRESH_REUSE_GRACE_MS } from "@/lib/mcp/config";
import {
  BASE, CLAUDE_CB, RESOURCE, authorizeUrl, fullFlow, getConsent, mcp, ownerCookie, pkce, register, submitConsent, token,
} from "./mcpFlow";

afterEach(() => {
  vi.useRealTimers();
  process.env.MCP_ENABLED = "1";
});

describe("metadane (RFC 9728 / RFC 8414)", () => {
  it("protected resource metadata — root i pod sciezka /api/mcp", async () => {
    for (const res of [await prmRoot(), await prmPath(new Request(`${BASE}/x`), { params: Promise.resolve({ path: ["api", "mcp"] }) })]) {
      expect(res.status).toBe(200);
      const m = await res.json();
      expect(m.resource).toBe(RESOURCE);
      expect(m.authorization_servers).toEqual([BASE]);
      expect(m.scopes_supported).toContain("stats:read");
      expect(m.bearer_methods_supported).toEqual(["header"]);
    }
    const other = await prmPath(new Request(`${BASE}/x`), { params: Promise.resolve({ path: ["inne"] }) });
    expect(other.status).toBe(404);
  });

  it("authorization server metadata — PKCE S256, DCR, public clients", async () => {
    const res = await asMeta();
    const m = await res.json();
    expect(m.issuer).toBe(BASE);
    expect(m.authorization_endpoint).toBe(`${BASE}/oauth/authorize`);
    expect(m.token_endpoint).toBe(`${BASE}/oauth/token`);
    expect(m.registration_endpoint).toBe(`${BASE}/oauth/register`);
    expect(m.code_challenge_methods_supported).toEqual(["S256"]);
    expect(m.token_endpoint_auth_methods_supported).toEqual(["none"]);
    expect(m.grant_types_supported).toEqual(["authorization_code", "refresh_token"]);
  });

  it("401 z /api/mcp wskazuje resource_metadata (WWW-Authenticate)", async () => {
    const r = await mcp(null, "tools/list");
    expect(r.status).toBe(401);
    const h = r.headers.get("www-authenticate")!;
    expect(h).toContain(`resource_metadata="${BASE}/.well-known/oauth-protected-resource/api/mcp"`);
    expect(h).toContain("scope=");
    const bad = await mcp("kmcp_at_nieistniejacy", "tools/list");
    expect(bad.status).toBe(401);
    expect(bad.headers.get("www-authenticate")).toContain('error="invalid_token"');
  });
});

describe("dynamiczna rejestracja klienta (RFC 7591)", () => {
  it("przyjmuje callback claude.ai i loopback, zwraca klienta publicznego", async () => {
    const ok = await register([CLAUDE_CB]);
    expect(ok.status).toBe(201);
    expect(ok.body.client_id).toMatch(/^kmcp_client_/);
    expect(ok.body.token_endpoint_auth_method).toBe("none");
    expect(ok.body.client_secret).toBeUndefined();
    const lb = await register(["http://localhost:6274/oauth/callback"]);
    expect(lb.status).toBe(201);
  });

  it("odrzuca niedozwolony redirect_uri", async () => {
    for (const bad of [["https://evil.example/cb"], ["http://claude.ai/api/mcp/auth_callback"], ["https://claude.ai/api/mcp/auth_callback#x"], []]) {
      const r = await register(bad);
      expect(r.status).toBe(400);
      expect(r.body.error).toBe("invalid_redirect_uri");
    }
    const audit = await prisma.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*) AS n FROM "McpAudit" WHERE "tool" = 'oauth.register' AND "status" = 'denied'`;
    expect(Number(audit[0].n)).toBeGreaterThan(0);
  });

  it("MCP_ALLOWED_REDIRECTS zawęża liste (bez loopback)", async () => {
    process.env.MCP_ALLOWED_REDIRECTS = CLAUDE_CB;
    try {
      expect((await register(["http://localhost:6274/cb"])).status).toBe(400);
      expect((await register([CLAUDE_CB])).status).toBe(201);
    } finally {
      delete process.env.MCP_ALLOWED_REDIRECTS;
    }
  });
});

describe("authorize: zgoda tylko wlasciciela", () => {
  let clientId: string;
  beforeAll(async () => { clientId = (await register()).body.client_id; });

  it("bez sesji -> formularz logowania (TOTP), bez formularza zgody", async () => {
    const { res, html, tx } = await getConsent(authorizeUrl({ clientId, challenge: pkce().challenge }));
    expect(res.status).toBe(200);
    expect(html).toContain("/api/admin/auth");
    expect(tx).toBeNull();
  });

  it("moderator -> 403, nawet z waznym formularzem", async () => {
    const { moderator } = await createModerator(`mod${Date.now() % 100000}`, ["orders"] as never);
    const { cookie } = await createAdminSession("vitest", "127.0.0.1", moderator.id);
    const modCookie = `${ADMIN_COOKIE_NAME}=${cookie}`;
    const { res, tx } = await getConsent(authorizeUrl({ clientId, challenge: pkce().challenge }), modCookie);
    expect(res.status).toBe(403);
    expect(tx).toBeNull();
    // Formularz zgody wlasciciela odegrany z sesja moderatora — odrzucony.
    const owner = await ownerCookie();
    const ownerTx = (await getConsent(authorizeUrl({ clientId, challenge: pkce().challenge }), owner)).tx!;
    const post = await submitConsent(ownerTx, modCookie, ["stats:read"]).catch(() => null);
    expect(post?.redirect ?? null).toBeNull();
  });

  it("formularz zgody zwiazany z sesja (inna sesja wlasciciela -> odrzucony)", async () => {
    const a = await ownerCookie();
    const b = await ownerCookie();
    const { tx } = await getConsent(authorizeUrl({ clientId, challenge: pkce().challenge }), a);
    const res = await submitConsent(tx!, b, ["stats:read"]).catch(() => null);
    expect(res?.redirect ?? null).toBeNull();
  });

  it("nieznany klient / zly redirect_uri -> strona bledu (bez przekierowania)", async () => {
    const c = await ownerCookie();
    const unknown = await getConsent(authorizeUrl({ clientId: "kmcp_client_nope", challenge: pkce().challenge }), c);
    expect(unknown.res.status).toBe(400);
    const badRedirect = await getConsent(authorizeUrl({ clientId, challenge: pkce().challenge, redirectUri: "https://evil.example/cb" }), c);
    expect(badRedirect.res.status).toBe(400);
    expect(badRedirect.res.headers.get("location")).toBeNull();
  });

  it("brak PKCE / plain / zly scope / obcy resource -> blad przekierowany do klienta", async () => {
    const c = await ownerCookie();
    const cases: [Parameters<typeof authorizeUrl>[0], string][] = [
      [{ clientId, challenge: "" }, "invalid_request"],
      [{ clientId, challenge: pkce().challenge, method: "plain" }, "invalid_request"],
      [{ clientId, challenge: pkce().challenge, scope: "admin:all" }, "invalid_scope"],
      [{ clientId, challenge: pkce().challenge, resource: "https://inny.example/mcp" }, "invalid_target"],
    ];
    for (const [p, err] of cases) {
      const { res } = await getConsent(authorizeUrl(p), c);
      expect(res.status).toBe(302);
      const loc = new URL(res.headers.get("location")!);
      expect(`${loc.origin}${loc.pathname}`).toBe(CLAUDE_CB);
      expect(loc.searchParams.get("error")).toBe(err);
      expect(loc.searchParams.get("state")).toBe("st-123");
    }
  });

  it("Odmów -> access_denied", async () => {
    const c = await ownerCookie();
    const { tx } = await getConsent(authorizeUrl({ clientId, challenge: pkce().challenge }), c);
    const r = await submitConsent(tx!, c, ["stats:read"], "deny");
    expect(r.redirect!.searchParams.get("error")).toBe("access_denied");
    expect(r.redirect!.searchParams.get("code")).toBeNull();
  });

  it("strona zgody pokazuje host redirectu i zakresy jako checkboxy", async () => {
    const c = await ownerCookie();
    const { html } = await getConsent(authorizeUrl({ clientId, challenge: pkce().challenge, scope: "stats:read coupons:write" }), c);
    expect(html).toContain("claude.ai");
    expect(html).toContain('value="stats:read" checked');
    expect(html).toContain('value="coupons:write" checked');
    expect(html).not.toContain('value="blog:write"');
  });
});

describe("authorization code + PKCE + tokeny", () => {
  it("pelny przeplyw: kod -> access + refresh, zakres = zaznaczone checkboxy", async () => {
    const reg = await register();
    const clientId = reg.body.client_id;
    const { verifier, challenge } = pkce();
    const c = await ownerCookie();
    const { tx } = await getConsent(authorizeUrl({ clientId, challenge, scope: "stats:read coupons:write offline_access" }), c);
    // Wlasciciel odznacza coupons:write.
    const sub = await submitConsent(tx!, c, ["stats:read"]);
    expect(sub.redirect!.searchParams.get("state")).toBe("st-123");
    expect(sub.redirect!.searchParams.get("iss")).toBe(BASE);
    const code = sub.redirect!.searchParams.get("code")!;
    expect(code).toMatch(/^kmcp_code_/);

    const t = await token({ grant_type: "authorization_code", code, client_id: clientId, redirect_uri: CLAUDE_CB, code_verifier: verifier, resource: RESOURCE });
    expect(t.status).toBe(200);
    expect(t.headers.get("cache-control")).toBe("no-store");
    expect(t.body.token_type).toBe("Bearer");
    expect(t.body.expires_in).toBe(3600);
    expect(t.body.scope).toBe("stats:read");
    expect(t.body.access_token).toMatch(/^kmcp_at_/);
    expect(t.body.refresh_token).toMatch(/^kmcp_rt_/);

    // W bazie tylko skroty.
    const raw = await prisma.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*) AS n FROM "McpToken" WHERE "tokenHash" = ${t.body.access_token}`;
    expect(Number(raw[0].n)).toBe(0);

    const list = await mcp(t.body.access_token, "tools/list");
    expect(list.status).toBe(200);
  });

  it("zly code_verifier -> invalid_grant (i kod spalony)", async () => {
    const reg = await register();
    const { challenge } = pkce();
    const c = await ownerCookie();
    const { tx } = await getConsent(authorizeUrl({ clientId: reg.body.client_id, challenge }), c);
    const code = (await submitConsent(tx!, c, ["stats:read"])).redirect!.searchParams.get("code")!;
    const bad = await token({ grant_type: "authorization_code", code, client_id: reg.body.client_id, redirect_uri: CLAUDE_CB, code_verifier: pkce().verifier });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBe("invalid_grant");
  });

  it("ponowne uzycie kodu -> invalid_grant i uniewaznienie wydanych tokenow", async () => {
    const f = await fullFlow(["stats:read"]);
    expect((await mcp(f.access_token, "tools/list")).status).toBe(200);
    const again = await token({ grant_type: "authorization_code", code: f.code, client_id: f.clientId, redirect_uri: CLAUDE_CB, code_verifier: f.verifier });
    expect(again.status).toBe(400);
    expect(again.body.error).toBe("invalid_grant");
    expect((await mcp(f.access_token, "tools/list")).status).toBe(401);
    expect((await token({ grant_type: "refresh_token", refresh_token: f.refresh_token, client_id: f.clientId })).body.error).toBe("invalid_grant");
  });

  it("kod wygasa po 60 s; redirect_uri i client_id musza sie zgadzac", async () => {
    const reg = await register();
    const other = await register();
    const { verifier, challenge } = pkce();
    const c = await ownerCookie();
    const mk = async () => {
      const { tx } = await getConsent(authorizeUrl({ clientId: reg.body.client_id, challenge }), c);
      return (await submitConsent(tx!, c, ["stats:read"])).redirect!.searchParams.get("code")!;
    };
    const wrongClient = await token({ grant_type: "authorization_code", code: await mk(), client_id: other.body.client_id, redirect_uri: CLAUDE_CB, code_verifier: verifier });
    expect(wrongClient.body.error).toBe("invalid_grant");
    const wrongRedirect = await token({ grant_type: "authorization_code", code: await mk(), client_id: reg.body.client_id, redirect_uri: "https://claude.com/api/mcp/auth_callback", code_verifier: verifier });
    expect(wrongRedirect.body.error).toBe("invalid_grant");
    const wrongResource = await token({ grant_type: "authorization_code", code: await mk(), client_id: reg.body.client_id, redirect_uri: CLAUDE_CB, code_verifier: verifier, resource: "https://inny.example/mcp" });
    expect(wrongResource.body.error).toBe("invalid_target");

    const code = await mk();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 61_000);
    const late = await token({ grant_type: "authorization_code", code, client_id: reg.body.client_id, redirect_uri: CLAUDE_CB, code_verifier: verifier });
    expect(late.body.error).toBe("invalid_grant");
  });

  it("refresh: rotacja, stary access uniewazniony, zakres nie rosnie", async () => {
    const f = await fullFlow(["stats:read", "coupons:write"]);
    const r1 = await token({ grant_type: "refresh_token", refresh_token: f.refresh_token, client_id: f.clientId, resource: RESOURCE });
    expect(r1.status).toBe(200);
    expect(r1.body.refresh_token).not.toBe(f.refresh_token);
    expect(r1.body.scope).toBe("stats:read coupons:write");
    expect((await mcp(f.access_token, "tools/list")).status).toBe(401);
    expect((await mcp(r1.body.access_token, "tools/list")).status).toBe(200);

    const widen = await token({ grant_type: "refresh_token", refresh_token: r1.body.refresh_token, client_id: f.clientId, scope: "blog:write" });
    expect(widen.body.error).toBe("invalid_scope");
    const narrow = await token({ grant_type: "refresh_token", refresh_token: r1.body.refresh_token, client_id: f.clientId, scope: "stats:read" });
    expect(narrow.body.scope).toBe("stats:read");
  });

  it("ponowne uzycie zrotowanego refresh tokena -> uniewaznienie calej rodziny", async () => {
    const f = await fullFlow(["stats:read"]);
    const r1 = await token({ grant_type: "refresh_token", refresh_token: f.refresh_token, client_id: f.clientId });
    expect(r1.status).toBe(200);

    // Wyscig klienta tuz po rotacji: odrzucone, ale bez kary.
    const race = await token({ grant_type: "refresh_token", refresh_token: f.refresh_token, client_id: f.clientId });
    expect(race.body.error).toBe("invalid_grant");
    expect((await mcp(r1.body.access_token, "tools/list")).status).toBe(200);

    // Pozniej: kradziez -> cala rodzina (takze nowy refresh i access) martwa.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + REFRESH_REUSE_GRACE_MS + 1000);
    const reuse = await token({ grant_type: "refresh_token", refresh_token: f.refresh_token, client_id: f.clientId });
    expect(reuse.body.error).toBe("invalid_grant");
    vi.useRealTimers();
    expect((await mcp(r1.body.access_token, "tools/list")).status).toBe(401);
    expect((await token({ grant_type: "refresh_token", refresh_token: r1.body.refresh_token, client_id: f.clientId })).body.error).toBe("invalid_grant");
    const audit = await prisma.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*) AS n FROM "McpAudit" WHERE "tool" = 'oauth.refresh_reuse'`;
    expect(Number(audit[0].n)).toBeGreaterThan(0);
  });

  it("access token wygasa po godzinie", async () => {
    const f = await fullFlow(["stats:read"]);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 3601_000);
    expect((await mcp(f.access_token, "tools/list")).status).toBe(401);
  });

  it("token wydany dla innego zasobu (audience) jest odrzucany", async () => {
    const f = await fullFlow(["stats:read"]);
    await prisma.$executeRaw`UPDATE "McpToken" SET "resource" = 'https://inny.example/mcp' WHERE "familyId" IN (SELECT "familyId" FROM "McpToken" WHERE "clientId" = ${f.clientId})`;
    expect((await mcp(f.access_token, "tools/list")).status).toBe(401);
  });

  it("client_secret / nieznany grant_type odrzucone", async () => {
    expect((await token({ grant_type: "client_credentials", client_id: "x" })).body.error).toBe("unsupported_grant_type");
    expect((await token({ grant_type: "refresh_token", refresh_token: "x", client_id: "x", client_secret: "s" })).status).toBe(401);
  });

  it("revoke (RFC 7009) i odlaczenie klienta w panelu", async () => {
    const f = await fullFlow(["stats:read"]);
    const res = await revokePOST(new NextRequest(`${BASE}/oauth/revoke`, {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token: f.refresh_token, client_id: f.clientId }).toString(),
    }));
    expect(res.status).toBe(200);
    expect((await mcp(f.access_token, "tools/list")).status).toBe(401);

    const g = await fullFlow(["stats:read"]);
    const adminReq = (path: string, method = "GET") => new NextRequest(`${BASE}${path}`, { method, headers: { cookie: g.cookie } });
    const clients = await (await adminClientsGET(adminReq("/api/admin/mcp/clients"))).json();
    expect(clients.clients.some((c: { id: string }) => c.id === g.clientId)).toBe(true);
    const del = await adminRevokeClient(adminReq(`/api/admin/mcp/clients/${g.clientId}`, "DELETE"), { params: Promise.resolve({ id: g.clientId }) });
    expect(del.status).toBe(200);
    expect((await mcp(g.access_token, "tools/list")).status).toBe(401);
  });

  it("panel MCP: tylko wlasciciel (moderator 403, brak sesji 401)", async () => {
    const { moderator } = await createModerator(`modb${Date.now() % 100000}`, ["orders"] as never);
    const { cookie } = await createAdminSession("vitest", "127.0.0.1", moderator.id);
    const modReq = new NextRequest(`${BASE}/api/admin/mcp/audit`, { headers: { cookie: `${ADMIN_COOKIE_NAME}=${cookie}` } });
    expect((await adminAuditGET(modReq)).status).toBe(403);
    expect((await adminAuditGET(new NextRequest(`${BASE}/api/admin/mcp/audit`))).status).toBe(401);
    const owner = new NextRequest(`${BASE}/api/admin/mcp/audit`, { headers: { cookie: await ownerCookie() } });
    const body = await (await adminAuditGET(owner)).json();
    expect(body.entries.some((e: { tool: string }) => e.tool === "oauth.authorize")).toBe(true);
  });
});

describe("MCP_ENABLED wylaczone -> 404 wszedzie", () => {
  it("metadane, rejestracja, authorize, token, MCP, panel", async () => {
    process.env.MCP_ENABLED = "0";
    expect((await prmRoot()).status).toBe(404);
    expect((await asMeta()).status).toBe(404);
    expect((await register()).status).toBe(404);
    expect((await getConsent(authorizeUrl({ clientId: "x", challenge: pkce().challenge }), await ownerCookie())).res.status).toBe(404);
    expect((await token({ grant_type: "refresh_token", refresh_token: "x", client_id: "x" })).status).toBe(404);
    expect((await mcp("kmcp_at_x", "tools/list")).status).toBe(404);
    const owner = new NextRequest(`${BASE}/api/admin/mcp/audit`, { headers: { cookie: await ownerCookie() } });
    expect((await adminAuditGET(owner)).status).toBe(404);
  });
});
