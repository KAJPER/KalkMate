// Endpoint MCP (Streamable HTTP, spec 2025-11-25) — logika dla
// src/app/api/mcp/route.ts.
//
// Tryb bezstanowy: kazde zadanie POST = nowy McpServer + transport z
// odpowiedzia JSON (bez sesji i bez dlugich strumieni SSE) — dziala za nginx
// i przy restartach procesu. GET (osobny strumien SSE) nie jest oferowany -> 405.
//
// Kolejnosc: MCP_ENABLED -> Origin -> Bearer token (401 + WWW-Authenticate z
// resource_metadata) -> limit -> zakres narzedzia (403 insufficient_scope) ->
// SDK. Kazde wywolanie narzedzia trafia do McpAudit.

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { rateLimit } from "@/lib/rate-limit";
import { allowedOrigins, MCP_SERVER_NAME, MCP_SERVER_VERSION, mcpEnabled, resourceUrl } from "./config";
import { verifyAccessToken, type AccessContext } from "./oauth";
import { NO_STORE, notFound, wwwAuthenticate } from "./http";
import { writeAudit } from "./audit";
import { MCP_TOOLS, findTool } from "./tools/registry";
import { ToolError, type McpTool } from "./tools/types";

const MAX_BODY = 1_000_000;

const INSTRUCTIONS = `Jesteś asystentem marketingu sklepu KalkMate (kalkulator AI do matury, kalkmate.pl; klienci: uczniowie i rodzice w Polsce, częściowo DE/EN).
Zasady:
- Zanim zaproponujesz kampanię, sprawdź dane (get_sales_stats, list_campaign_results, get_traffic_sources).
- Kupony: krótki kod WIELKIMI literami, zawsze z terminem (validDays/expiresAt) i rozsądnym rabatem.
- Banery tworzysz jako szkic; aktywujesz tylko po wyraźnej zgodzie właściciela (confirm: true).
- Newsletter: szkic → podgląd → test do właściciela → request_newsletter_send. Nigdy nie obiecuj, że coś zostało wysłane do klientów — wysyłkę zatwierdza właściciel w panelu.
- Blog: tylko szkice. Pisz po polsku, rzetelnie, bez danych osobowych.`;

function jsonRpcError(status: number, message: string, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message }, id: null }), {
    status,
    headers: { "Content-Type": "application/json", ...NO_STORE, ...headers },
  });
}

function corsHeaders(origin: string | null): Record<string, string> {
  if (!origin) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, GET, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID",
    "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id",
    Vary: "Origin",
  };
}

function withHeaders(res: Response, extra: Record<string, string>): Response {
  const h = new Headers(res.headers);
  for (const [k, v] of Object.entries(extra)) h.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

function textResult(text: string, isError = false) {
  return { content: [{ type: "text" as const, text }], ...(isError ? { isError: true } : {}) };
}

function registerTools(server: McpServer, ctx: AccessContext): void {
  for (const tool of MCP_TOOLS) {
    if (!ctx.scopes.includes(tool.scope)) continue; // narzedzie niewidoczne bez zakresu
    const t = tool as McpTool;
    server.registerTool(
      t.name,
      { title: t.title, description: t.description, inputSchema: t.inputSchema, annotations: { title: t.title, ...t.annotations } },
      (async (args: Record<string, unknown>) => runTool(t, args, ctx)) as never,
    );
  }
}

export async function runTool(tool: McpTool, args: Record<string, unknown>, ctx: AccessContext) {
  const started = Date.now();
  const base = { clientId: ctx.clientId, clientName: ctx.clientName, familyId: ctx.familyId, tool: tool.name, args };
  if (!ctx.scopes.includes(tool.scope)) {
    await writeAudit({ ...base, status: "denied", message: `Brak zakresu ${tool.scope}` });
    return textResult(`Brak uprawnienia ${tool.scope} — właściciel musi połączyć konektor ponownie z tym zakresem.`, true);
  }
  try {
    const r = await tool.handler(args as never, ctx);
    await writeAudit({ ...base, status: "ok", message: r.summary, durationMs: Date.now() - started });
    const body = r.data === undefined ? "" : `\n\n${JSON.stringify(r.data)}`;
    return textResult(`${r.summary}${body}`);
  } catch (e) {
    const isUser = e instanceof ToolError;
    const msg = isUser ? (e as Error).message : "Błąd serwera — szczegóły w logach sklepu.";
    if (!isUser) console.error(`[mcp] tool ${tool.name} failed:`, e);
    await writeAudit({ ...base, status: "error", message: isUser ? msg : `${(e as Error)?.message ?? e}`.slice(0, 300), durationMs: Date.now() - started });
    return textResult(msg, true);
  }
}

/** Zakres wymagany przez wywolania tools/call w body, ktorych token nie ma. */
function missingScopes(body: unknown, ctx: AccessContext): { tool: string; scope: string }[] {
  const msgs = Array.isArray(body) ? body : [body];
  const out: { tool: string; scope: string }[] = [];
  for (const m of msgs) {
    if (!m || typeof m !== "object") continue;
    const msg = m as { method?: unknown; params?: { name?: unknown } };
    if (msg.method !== "tools/call" || typeof msg.params?.name !== "string") continue;
    const tool = findTool(msg.params.name);
    if (tool && !ctx.scopes.includes(tool.scope)) out.push({ tool: tool.name, scope: tool.scope });
  }
  return out;
}

export async function handleMcpRequest(req: Request): Promise<Response> {
  if (!mcpEnabled()) return notFound();

  // DNS rebinding (spec transportu): obcy Origin -> 403. Brak Origin (serwer-serwer, CLI) jest OK.
  const origin = req.headers.get("origin");
  if (origin && !allowedOrigins().has(origin)) return jsonRpcError(403, "Origin not allowed");
  const cors = corsHeaders(origin);

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") {
    return jsonRpcError(405, "Method not allowed — this server is stateless (POST only).", { Allow: "POST, OPTIONS", ...cors });
  }

  const auth = req.headers.get("authorization") || "";
  const m = /^Bearer\s+(\S+)$/i.exec(auth.trim());
  if (!m) return jsonRpcError(401, "Unauthorized", { "WWW-Authenticate": wwwAuthenticate(), ...cors });
  const ctx = await verifyAccessToken(m[1]);
  if (!ctx) {
    return jsonRpcError(401, "Invalid or expired token", {
      "WWW-Authenticate": wwwAuthenticate({ error: "invalid_token", description: "Invalid or expired access token" }), ...cors,
    });
  }

  const rl = rateLimit(`mcp-call:${ctx.familyId}`, 120, 60_000);
  if (!rl.ok) return jsonRpcError(429, "Too many requests", { "Retry-After": String(Math.ceil(rl.resetMs / 1000)), ...cors });

  const len = Number(req.headers.get("content-length") || 0);
  if (len > MAX_BODY) return jsonRpcError(413, "Payload too large", cors);
  const text = await req.text();
  if (text.length > MAX_BODY) return jsonRpcError(413, "Payload too large", cors);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return new Response(JSON.stringify({ jsonrpc: "2.0", error: { code: -32700, message: "Parse error" }, id: null }), {
      status: 400, headers: { "Content-Type": "application/json", ...cors },
    });
  }

  const missing = missingScopes(body, ctx);
  if (missing.length) {
    for (const x of missing) {
      await writeAudit({ clientId: ctx.clientId, clientName: ctx.clientName, familyId: ctx.familyId, tool: x.tool, status: "denied", message: `Brak zakresu ${x.scope}` });
    }
    const need = Array.from(new Set([...ctx.scopes, ...missing.map((x) => x.scope)])).join(" ");
    return jsonRpcError(403, `Insufficient scope: ${missing.map((x) => x.scope).join(", ")}`, {
      "WWW-Authenticate": wwwAuthenticate({ error: "insufficient_scope", scope: need, description: "Additional scope required" }), ...cors,
    });
  }

  const server = new McpServer({ name: MCP_SERVER_NAME, version: MCP_SERVER_VERSION, title: "KalkMate — sklep" }, { instructions: INSTRUCTIONS });
  registerTools(server, ctx);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  try {
    await server.connect(transport);
    const res = await transport.handleRequest(req, {
      parsedBody: body,
      authInfo: { token: m[1], clientId: ctx.clientId, scopes: ctx.scopes, expiresAt: Math.floor(ctx.expiresAt / 1000), resource: new URL(resourceUrl()) },
    });
    return withHeaders(res, { ...cors, "Cache-Control": "no-store" });
  } finally {
    await server.close().catch(() => {});
  }
}
