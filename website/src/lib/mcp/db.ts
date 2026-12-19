// Tabele konektora MCP — surowy SQL tworzony leniwie (jak SiteBanner,
// AdminSession). Produkcyjnej bazy NIE ruszamy przez prisma migrate.
// Czasy = BIGINT (ms od epoki; Prisma odrzuca ms w kolumnie INT). Tokeny i kody tylko jako sha256 (hex).
//
//   McpOAuthClient        — klienci z dynamicznej rejestracji (RFC 7591)
//   McpAuthCode           — kody autoryzacyjne (60 s, jednorazowe, PKCE)
//   McpToken              — access (1 h) i refresh (30 dni, rotacja) tokeny;
//                           familyId = jedno "polaczenie" (zgoda) — uniewaznienie
//                           rodziny odcina wszystkie tokeny tej zgody
//   McpAudit              — dziennik: kazde wywolanie narzedzia + zdarzenia OAuth
//   McpNewsletterDraft    — szkice newslettera z MCP; wysylka dopiero po
//                           zatwierdzeniu przez wlasciciela w panelu

import { prisma } from "@/lib/db";

const g = globalThis as unknown as { __kmMcpTables?: Promise<void> | null };

async function create(): Promise<void> {
  const stmts = [
    `CREATE TABLE IF NOT EXISTS "McpOAuthClient" (
      "id"            TEXT PRIMARY KEY,
      "name"          TEXT NOT NULL,
      "redirectUris"  TEXT NOT NULL,
      "clientUri"     TEXT,
      "softwareId"    TEXT,
      "softwareVersion" TEXT,
      "registeredIp"  TEXT,
      "createdAt"     BIGINT NOT NULL,
      "lastUsedAt"    BIGINT,
      "revokedAt"     BIGINT
    )`,
    `CREATE TABLE IF NOT EXISTS "McpAuthCode" (
      "codeHash"      TEXT PRIMARY KEY,
      "clientId"      TEXT NOT NULL,
      "redirectUri"   TEXT NOT NULL,
      "codeChallenge" TEXT NOT NULL,
      "scope"         TEXT NOT NULL,
      "resource"      TEXT NOT NULL,
      "adminSessionId" TEXT,
      "familyId"      TEXT,
      "createdAt"     BIGINT NOT NULL,
      "expiresAt"     BIGINT NOT NULL,
      "usedAt"        BIGINT
    )`,
    `CREATE TABLE IF NOT EXISTS "McpToken" (
      "id"            TEXT PRIMARY KEY,
      "tokenHash"     TEXT NOT NULL UNIQUE,
      "kind"          TEXT NOT NULL,
      "clientId"      TEXT NOT NULL,
      "familyId"      TEXT NOT NULL,
      "scope"         TEXT NOT NULL,
      "resource"      TEXT NOT NULL,
      "createdAt"     BIGINT NOT NULL,
      "expiresAt"     BIGINT NOT NULL,
      "usedAt"        BIGINT,
      "lastUsedAt"    BIGINT,
      "revokedAt"     BIGINT,
      "revokeReason"  TEXT
    )`,
    `CREATE INDEX IF NOT EXISTS "McpToken_family_idx" ON "McpToken" ("familyId")`,
    `CREATE INDEX IF NOT EXISTS "McpToken_client_idx" ON "McpToken" ("clientId")`,
    `CREATE TABLE IF NOT EXISTS "McpAudit" (
      "id"            INTEGER PRIMARY KEY AUTOINCREMENT,
      "at"            BIGINT NOT NULL,
      "clientId"      TEXT,
      "clientName"    TEXT,
      "familyId"      TEXT,
      "tool"          TEXT NOT NULL,
      "args"          TEXT,
      "status"        TEXT NOT NULL,
      "message"       TEXT,
      "durationMs"    INTEGER
    )`,
    `CREATE INDEX IF NOT EXISTS "McpAudit_at_idx" ON "McpAudit" ("at")`,
    `CREATE TABLE IF NOT EXISTS "McpNewsletterDraft" (
      "id"            TEXT PRIMARY KEY,
      "subject"       TEXT NOT NULL,
      "content"       TEXT NOT NULL,
      "audience"      TEXT NOT NULL,
      "status"        TEXT NOT NULL DEFAULT 'draft',
      "clientId"      TEXT,
      "note"          TEXT,
      "createdAt"     BIGINT NOT NULL,
      "updatedAt"     BIGINT NOT NULL,
      "requestedAt"   BIGINT,
      "decidedAt"     BIGINT,
      "campaignId"    TEXT
    )`,
  ];
  for (const s of stmts) await prisma.$executeRawUnsafe(s);
}

export function ensureMcpTables(): Promise<void> {
  if (!g.__kmMcpTables) {
    g.__kmMcpTables = create().catch((e) => {
      g.__kmMcpTables = null;
      throw e;
    });
  }
  return g.__kmMcpTables;
}

export const num = (v: unknown): number => Number(v ?? 0);
export const numOrNull = (v: unknown): number | null => (v == null ? null : Number(v));
