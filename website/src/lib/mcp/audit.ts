// Dziennik konektora MCP: kazde wywolanie narzedzia (kto, co, z jakimi
// argumentami, wynik) + zdarzenia OAuth (zgoda, uniewaznienie, wykryte
// ponowne uzycie refresh tokena). Argumenty skracane, bez sekretow.

import { prisma } from "@/lib/db";
import { ensureMcpTables, num, numOrNull } from "./db";

export type AuditStatus = "ok" | "error" | "denied" | "info";

const SECRET_KEY_RE = /token|secret|password|haslo|hasło|verifier|authorization|cookie/i;
const MAX_STR = 200;
const MAX_JSON = 2000;

/** Skrot argumentow do dziennika: bez kluczy wygladajacych na sekrety, dlugie teksty uciete. */
export function summarizeArgs(args: unknown, depth = 0): unknown {
  if (args == null) return args;
  if (typeof args === "string") return args.length > MAX_STR ? `${args.slice(0, MAX_STR)}… (${args.length} zn.)` : args;
  if (typeof args === "number" || typeof args === "boolean") return args;
  if (depth > 3) return "…";
  if (Array.isArray(args)) return args.slice(0, 20).map((v) => summarizeArgs(v, depth + 1));
  if (typeof args === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(args as Record<string, unknown>)) {
      out[k] = SECRET_KEY_RE.test(k) ? "[ukryte]" : summarizeArgs(v, depth + 1);
    }
    return out;
  }
  return String(args);
}

export function argsJson(args: unknown): string | null {
  if (args === undefined) return null;
  const s = JSON.stringify(summarizeArgs(args));
  return s.length > MAX_JSON ? `${s.slice(0, MAX_JSON)}…` : s;
}

export interface AuditEntry {
  clientId?: string | null;
  clientName?: string | null;
  familyId?: string | null;
  tool: string;
  args?: unknown;
  status: AuditStatus;
  message?: string | null;
  durationMs?: number | null;
}

export async function writeAudit(e: AuditEntry): Promise<void> {
  try {
    await ensureMcpTables();
    await prisma.$executeRaw`
      INSERT INTO "McpAudit" ("at", "clientId", "clientName", "familyId", "tool", "args", "status", "message", "durationMs")
      VALUES (${Date.now()}, ${e.clientId ?? null}, ${e.clientName ?? null}, ${e.familyId ?? null}, ${e.tool.slice(0, 80)},
              ${argsJson(e.args)}, ${e.status}, ${(e.message ?? "").slice(0, 500) || null}, ${e.durationMs ?? null})`;
  } catch (err) {
    console.error("[mcp audit] write failed:", err);
  }
}

export interface AuditRow {
  id: number;
  at: number;
  clientId: string | null;
  clientName: string | null;
  familyId: string | null;
  tool: string;
  args: string | null;
  status: AuditStatus;
  message: string | null;
  durationMs: number | null;
}

export async function listAudit(opts: { limit?: number; beforeId?: number | null; tool?: string | null } = {}): Promise<AuditRow[]> {
  await ensureMcpTables();
  const limit = Math.max(1, Math.min(500, Math.floor(opts.limit ?? 100)));
  const before = opts.beforeId && opts.beforeId > 0 ? opts.beforeId : Number.MAX_SAFE_INTEGER;
  const tool = opts.tool || null;
  const rows = await prisma.$queryRaw<Record<string, unknown>[]>`
    SELECT * FROM "McpAudit" WHERE "id" < ${before} AND (${tool} IS NULL OR "tool" = ${tool})
    ORDER BY "id" DESC LIMIT ${limit}`;
  return rows.map((r) => ({
    id: num(r.id), at: num(r.at), clientId: (r.clientId as string) ?? null, clientName: (r.clientName as string) ?? null,
    familyId: (r.familyId as string) ?? null, tool: String(r.tool), args: (r.args as string) ?? null,
    status: r.status as AuditStatus, message: (r.message as string) ?? null, durationMs: numOrNull(r.durationMs),
  }));
}

export const AUDIT_RETENTION_DAYS = 365;

export async function purgeOldAudit(days = AUDIT_RETENTION_DAYS): Promise<void> {
  await ensureMcpTables();
  await prisma.$executeRaw`DELETE FROM "McpAudit" WHERE "at" < ${Date.now() - days * 86_400_000}`;
}
