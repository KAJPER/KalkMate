import { prisma } from "@/lib/db";
import { randomUUID } from "crypto";
import { sendMail, type MailAttachment } from "@/lib/mailer";
import { addUtm, consentStatus, unsubscribeUrl } from "@/lib/newsletter";
import type { EmailLocale } from "@/lib/email-templates/locale";

// ===========================================================================
// Wspolny fundament automatycznych maili ("flow") — porzucone koszyki,
// lifecycle partnerow, seria powitalna, onboarding, back-in-stock itd.
//
// Zasady (RODO + art. 398 PKE + regulamin §11):
//  - category "transactional" = mail serwisowy (dotyczy zamowienia / konta /
//    uslugi, BEZ tresci promocyjnych) — idzie bez zgody marketingowej, ale
//    nadal respektuje wylaczenie flow w adminie.
//  - category "marketing" = cokolwiek z rabatem / oferta / zacheta — wymaga
//    AKTYWNEJ zgody marketingowej (MarketingConsent) i braku wypisu.
//    Mail dostaje stopke z linkiem wypisu + naglowki List-Unsubscribe.
//  - Kazda wysylka ma refKey — (flowId, refKey) jest UNIQUE, wiec ten sam mail
//    nie pojdzie dwa razy (rownolegle crony, restart w trakcie).
//  - UTM: utm_source=email, utm_medium=flow, utm_campaign=<flowId> — przychod
//    per mail widac w Konwersji (lib/attribution.ts). Zadnych pikseli.
// ===========================================================================

export type FlowCategory = "transactional" | "marketing";

export interface FlowPreview {
  subject: string;
  html: string;
}

export interface FlowDef {
  id: string;                 // np. "abandoned-checkout-coupon" (kebab-case)
  name: string;               // nazwa po polsku do panelu
  description: string;        // 1-2 zdania: kiedy i do kogo idzie
  category: FlowCategory;
  defaultEnabled: boolean;
  // Jeden przebieg (wolany z crona co godzine). Zwraca liczbe wyslanych.
  run?: () => Promise<number>;
  // Podglad w panelu (przykladowe dane).
  preview: (locale: EmailLocale) => FlowPreview | Promise<FlowPreview>;
}

// Rejestr na globalThis — modul bywa ladowany w kilku bundlach route'ow.
const g = globalThis as unknown as { __kmFlows?: Map<string, FlowDef> };
const REGISTRY: Map<string, FlowDef> = (g.__kmFlows ??= new Map());

export function registerFlow(def: FlowDef): FlowDef {
  REGISTRY.set(def.id, def);
  return def;
}

export function getFlow(id: string): FlowDef | undefined {
  return REGISTRY.get(id);
}

export function listFlows(): FlowDef[] {
  return [...REGISTRY.values()].sort((a, b) => a.id.localeCompare(b.id));
}

// === Tabele ===

let _ready = false;
export async function ensureMailingTables(): Promise<void> {
  if (_ready) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "MailingFlow" (
      "id"        TEXT PRIMARY KEY,
      "enabled"   INTEGER NOT NULL,
      "config"    TEXT,
      "updatedAt" TEXT NOT NULL
    )`);
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "MailingSend" (
      "id"        TEXT PRIMARY KEY,
      "flowId"    TEXT NOT NULL,
      "email"     TEXT NOT NULL,
      "refKey"    TEXT NOT NULL,
      "status"    TEXT NOT NULL,
      "error"     TEXT,
      "locale"    TEXT,
      "createdAt" TEXT NOT NULL
    )`);
  await prisma.$executeRawUnsafe(
    `CREATE UNIQUE INDEX IF NOT EXISTS "MailingSend_flow_ref" ON "MailingSend" ("flowId", "refKey")`);
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "MailingSend_email" ON "MailingSend" ("email")`);
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "MailingSend_created" ON "MailingSend" ("createdAt")`);
  _ready = true;
}

// Test helper — po podmianie bazy w testach.
export function _resetMailingTablesCache(): void {
  _ready = false;
}

export async function isFlowEnabled(id: string): Promise<boolean> {
  await ensureMailingTables();
  const rows = await prisma.$queryRaw<{ enabled: number }[]>`
    SELECT "enabled" FROM "MailingFlow" WHERE "id" = ${id} LIMIT 1`;
  if (rows.length) return Number(rows[0].enabled) === 1;
  return getFlow(id)?.defaultEnabled ?? false;
}

export async function setFlowEnabled(id: string, enabled: boolean): Promise<void> {
  await ensureMailingTables();
  const now = new Date().toISOString();
  await prisma.$executeRaw`
    INSERT INTO "MailingFlow" ("id", "enabled", "updatedAt") VALUES (${id}, ${enabled ? 1 : 0}, ${now})
    ON CONFLICT("id") DO UPDATE SET "enabled" = excluded."enabled", "updatedAt" = excluded."updatedAt"`;
}

export async function getFlowConfig<T extends object>(id: string, defaults: T): Promise<T> {
  await ensureMailingTables();
  const rows = await prisma.$queryRaw<{ config: string | null }[]>`
    SELECT "config" FROM "MailingFlow" WHERE "id" = ${id} LIMIT 1`;
  try {
    return { ...defaults, ...(rows[0]?.config ? JSON.parse(rows[0].config) : {}) };
  } catch {
    return defaults;
  }
}

export async function setFlowConfig(id: string, config: object): Promise<void> {
  await ensureMailingTables();
  const now = new Date().toISOString();
  const enabled = (await isFlowEnabled(id)) ? 1 : 0;
  await prisma.$executeRaw`
    INSERT INTO "MailingFlow" ("id", "enabled", "config", "updatedAt") VALUES (${id}, ${enabled}, ${JSON.stringify(config)}, ${now})
    ON CONFLICT("id") DO UPDATE SET "config" = excluded."config", "updatedAt" = excluded."updatedAt"`;
}

// === Zgoda ===

const EMAIL_RE = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;

export function normalizeEmail(email: string | null | undefined): string | null {
  const e = String(email || "").trim().toLowerCase();
  return EMAIL_RE.test(e) ? e : null;
}

/** Czy wolno wyslac TRESC MARKETINGOWA (aktywna zgoda i brak wypisu). */
export async function canSendMarketing(email: string): Promise<boolean> {
  const e = normalizeEmail(email);
  if (!e) return false;
  const { consent } = await consentStatus(e); // tworzy tez tabele newslettera
  if (!consent) return false;
  const rows = await prisma.$queryRaw<{ n: number | bigint }[]>`
    SELECT COUNT(*) AS n FROM "NewsletterUnsubscribe" WHERE "email" = ${e}`;
  return Number(rows[0]?.n ?? 0) === 0;
}

/** Czy adres jest na liscie wypisanych (dla maili serwisowych "miekkich"). */
export async function isUnsubscribed(email: string): Promise<boolean> {
  const e = normalizeEmail(email);
  if (!e) return true;
  await consentStatus(e);
  const rows = await prisma.$queryRaw<{ n: number | bigint }[]>`
    SELECT COUNT(*) AS n FROM "NewsletterUnsubscribe" WHERE "email" = ${e}`;
  return Number(rows[0]?.n ?? 0) > 0;
}

// === UTM ===

/** UTM per flow: utm_source=email&utm_medium=flow&utm_campaign=<flowId>. */
export function addFlowUtm(html: string, flowId: string): string {
  return addUtm(html, flowId)
    .replace(/utm_source=newsletter&amp;utm_medium=email&amp;utm_campaign=/g,
      "utm_source=email&amp;utm_medium=flow&amp;utm_campaign=");
}

export function flowUrl(path: string, flowId: string): string {
  const base = path.startsWith("http") ? path : `https://kalkmate.pl${path.startsWith("/") ? "" : "/"}${path}`;
  const [u, hash] = base.split("#");
  const sep = u.includes("?") ? "&" : "?";
  return `${u}${sep}utm_source=email&utm_medium=flow&utm_campaign=${encodeURIComponent(flowId)}${hash ? "#" + hash : ""}`;
}

// === Wysylka ===

export type FlowSendStatus = "sent" | "duplicate" | "disabled" | "no_consent" | "invalid" | "failed" | "dry_run";

export interface FlowMail {
  flowId: string;
  to: string;
  refKey: string;          // unikalny w obrebie flow, np. orderId / `${userId}:2026-W51`
  subject: string;
  html: string;            // gotowy HTML (np. z flowEmail()); UTM dokladamy tu
  locale?: EmailLocale;
  attachments?: MailAttachment[];
  // Wymus kategorie (domyslnie z definicji flow; nieznany flow = marketing).
  category?: FlowCategory;
  dryRun?: boolean;
  // Pomija sprawdzenie "flow wlaczony" — dla wysylki testowej z panelu.
  test?: boolean;
}

export async function sendFlowMail(m: FlowMail): Promise<FlowSendStatus> {
  const to = normalizeEmail(m.to);
  if (!to) return "invalid";
  const def = getFlow(m.flowId);
  const category: FlowCategory = m.category ?? def?.category ?? "marketing";

  if (!m.test) {
    if (!(await isFlowEnabled(m.flowId))) return "disabled";
    if (category === "marketing" && !(await canSendMarketing(to))) return "no_consent";
  }
  if (m.dryRun) return "dry_run";

  await ensureMailingTables();
  const id = randomUUID();
  const now = new Date().toISOString();
  const refKey = m.test ? `test:${id}` : m.refKey;
  // Atomowy "claim" — drugi proces z tym samym (flowId, refKey) nic nie wstawi.
  const claimed = await prisma.$executeRaw`
    INSERT OR IGNORE INTO "MailingSend" ("id", "flowId", "email", "refKey", "status", "locale", "createdAt")
    VALUES (${id}, ${m.flowId}, ${to}, ${refKey}, 'sending', ${m.locale ?? null}, ${now})`;
  if (Number(claimed) !== 1) return "duplicate";

  const headers: Record<string, string> = {};
  if (category === "marketing") {
    const unsub = unsubscribeUrl(to);
    headers["List-Unsubscribe"] = `<${unsub}>, <mailto:kontakt@kalkmate.pl?subject=unsubscribe>`;
    headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
  }
  const res = await sendMail({
    to,
    subject: m.test ? `[TEST] ${m.subject}` : m.subject,
    html: addFlowUtm(m.html, m.flowId),
    attachments: m.attachments,
    headers: Object.keys(headers).length ? headers : undefined,
  });
  await prisma.$executeRaw`
    UPDATE "MailingSend" SET "status" = ${res.ok ? (m.test ? "test" : "sent") : "failed"}, "error" = ${res.error ?? null}
    WHERE "id" = ${id}`;
  if (!res.ok && !m.test) {
    // Pozwol na ponowna probe przy nastepnym przebiegu crona.
    await prisma.$executeRaw`UPDATE "MailingSend" SET "refKey" = ${`failed:${id}:${refKey}`} WHERE "id" = ${id}`;
  }
  return res.ok ? "sent" : "failed";
}

/** Czy dany (flowId, refKey) juz poszedl (np. zeby nie generowac kuponu drugi raz). */
export async function alreadySent(flowId: string, refKey: string): Promise<boolean> {
  await ensureMailingTables();
  const rows = await prisma.$queryRaw<{ n: number | bigint }[]>`
    SELECT COUNT(*) AS n FROM "MailingSend" WHERE "flowId" = ${flowId} AND "refKey" = ${refKey}`;
  return Number(rows[0]?.n ?? 0) > 0;
}

// === Statystyki do panelu ===

export interface FlowStats {
  flowId: string;
  sent7d: number;
  sent30d: number;
  sentTotal: number;
  failed30d: number;
  lastSentAt: string | null;
}

export async function flowStats(): Promise<Record<string, FlowStats>> {
  await ensureMailingTables();
  const d7 = new Date(Date.now() - 7 * 86400_000).toISOString();
  const d30 = new Date(Date.now() - 30 * 86400_000).toISOString();
  const rows = await prisma.$queryRaw<{
    flowId: string; sent7d: number | bigint; sent30d: number | bigint; sentTotal: number | bigint;
    failed30d: number | bigint; lastSentAt: string | null;
  }[]>`
    SELECT "flowId",
      SUM(CASE WHEN "status" = 'sent' AND "createdAt" >= ${d7} THEN 1 ELSE 0 END) AS sent7d,
      SUM(CASE WHEN "status" = 'sent' AND "createdAt" >= ${d30} THEN 1 ELSE 0 END) AS sent30d,
      SUM(CASE WHEN "status" = 'sent' THEN 1 ELSE 0 END) AS sentTotal,
      SUM(CASE WHEN "status" = 'failed' AND "createdAt" >= ${d30} THEN 1 ELSE 0 END) AS failed30d,
      MAX(CASE WHEN "status" = 'sent' THEN "createdAt" END) AS lastSentAt
    FROM "MailingSend" GROUP BY "flowId"`;
  const out: Record<string, FlowStats> = {};
  for (const r of rows) {
    out[r.flowId] = {
      flowId: r.flowId,
      sent7d: Number(r.sent7d ?? 0),
      sent30d: Number(r.sent30d ?? 0),
      sentTotal: Number(r.sentTotal ?? 0),
      failed30d: Number(r.failed30d ?? 0),
      lastSentAt: r.lastSentAt,
    };
  }
  return out;
}
