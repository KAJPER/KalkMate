// Szkice newslettera tworzone przez konektor MCP.
//
// Istniejacy newsletter (lib/newsletter.ts) nie ma stanu "szkic/do akceptacji"
// — createCampaign() od razu startuje wysylke. Dlatego szkice z MCP siedza w
// osobnej tabeli McpNewsletterDraft, a WYSYLKE uruchamia wylacznie wlasciciel
// z panelu: POST /api/admin/mcp/newsletter-drafts/<id> {action:"approve"}
// (dopiero to wola createCampaign). MCP moze najwyzej poprosic o akceptacje.
//
// Statusy: draft -> awaiting_approval -> approved (kampania wystartowala) | rejected
// Odbiorcy: ZAWSZE tylko osoby z aktywna zgoda marketingowa (consentOnly).

import { randomUUID } from "crypto";
import { prisma } from "@/lib/db";
import { buildMail, createCampaign, listRecipients, type AudienceFilter, type CampaignContent, type NlLang } from "@/lib/newsletter";
import { parseContent } from "@/lib/newsletterInput";
import { ensureMcpTables, num, numOrNull } from "./db";

export type DraftStatus = "draft" | "awaiting_approval" | "approved" | "rejected";

export interface NewsletterDraft {
  id: string;
  subject: string;
  content: CampaignContent;
  audience: AudienceFilter;
  status: DraftStatus;
  clientId: string | null;
  note: string | null;
  createdAt: number;
  updatedAt: number;
  requestedAt: number | null;
  decidedAt: number | null;
  campaignId: string | null;
}

type Row = Record<string, unknown>;

function fromRow(r: Row): NewsletterDraft {
  return {
    id: String(r.id), subject: String(r.subject), content: JSON.parse(String(r.content)), audience: JSON.parse(String(r.audience)),
    status: r.status as DraftStatus, clientId: (r.clientId as string) ?? null, note: (r.note as string) ?? null,
    createdAt: num(r.createdAt), updatedAt: num(r.updatedAt), requestedAt: numOrNull(r.requestedAt),
    decidedAt: numOrNull(r.decidedAt), campaignId: (r.campaignId as string) ?? null,
  };
}

/** Odbiorcy MCP: zawsze tylko ze zgoda marketingowa. */
export function mcpAudience(a: { registered?: boolean; buyers?: boolean; verifiedOnly?: boolean; country?: "all" | "PL" | "foreign" }): AudienceFilter {
  return {
    registered: a.registered !== false,
    buyers: a.buyers !== false,
    verifiedOnly: a.verifiedOnly === true,
    country: a.country ?? "all",
    consentOnly: true,
  };
}

export async function recipientStats(filter: AudienceFilter): Promise<{ total: number; byLang: Record<string, number> }> {
  const list = (await listRecipients({ ...filter, consentOnly: true })).filter((r) => !r.unsubscribed);
  const byLang: Record<string, number> = {};
  for (const r of list) byLang[r.lang] = (byLang[r.lang] ?? 0) + 1;
  return { total: list.length, byLang };
}

export async function createDraft(content: CampaignContent, audience: AudienceFilter, clientId: string | null): Promise<NewsletterDraft> {
  await ensureMcpTables();
  const id = randomUUID();
  const now = Date.now();
  await prisma.$executeRaw`
    INSERT INTO "McpNewsletterDraft" ("id", "subject", "content", "audience", "status", "clientId", "createdAt", "updatedAt")
    VALUES (${id}, ${content.subject}, ${JSON.stringify(content)}, ${JSON.stringify({ ...audience, consentOnly: true })}, 'draft', ${clientId}, ${now}, ${now})`;
  return (await getDraft(id))!;
}

export async function updateDraftContent(id: string, content: CampaignContent, audience: AudienceFilter): Promise<NewsletterDraft | null> {
  await ensureMcpTables();
  const n = await prisma.$executeRaw`
    UPDATE "McpNewsletterDraft" SET "subject" = ${content.subject}, "content" = ${JSON.stringify(content)},
      "audience" = ${JSON.stringify({ ...audience, consentOnly: true })}, "status" = 'draft', "requestedAt" = NULL, "updatedAt" = ${Date.now()}
    WHERE "id" = ${id} AND "status" IN ('draft', 'awaiting_approval', 'rejected')`;
  return Number(n) > 0 ? getDraft(id) : null;
}

export async function getDraft(id: string): Promise<NewsletterDraft | null> {
  await ensureMcpTables();
  const rows = await prisma.$queryRaw<Row[]>`SELECT * FROM "McpNewsletterDraft" WHERE "id" = ${id} LIMIT 1`;
  return rows[0] ? fromRow(rows[0]) : null;
}

export async function listDrafts(status?: DraftStatus | null, limit = 50): Promise<NewsletterDraft[]> {
  await ensureMcpTables();
  const rows = status
    ? await prisma.$queryRaw<Row[]>`SELECT * FROM "McpNewsletterDraft" WHERE "status" = ${status} ORDER BY "updatedAt" DESC LIMIT ${limit}`
    : await prisma.$queryRaw<Row[]>`SELECT * FROM "McpNewsletterDraft" ORDER BY "updatedAt" DESC LIMIT ${limit}`;
  return rows.map(fromRow);
}

/** MCP: prosba o akceptacje. NIC nie wysyla. */
export async function requestApproval(id: string, note: string | null): Promise<NewsletterDraft | null> {
  await ensureMcpTables();
  const now = Date.now();
  const n = await prisma.$executeRaw`
    UPDATE "McpNewsletterDraft" SET "status" = 'awaiting_approval', "requestedAt" = ${now}, "note" = ${note}, "updatedAt" = ${now}
    WHERE "id" = ${id} AND "status" IN ('draft', 'awaiting_approval', 'rejected')`;
  return Number(n) > 0 ? getDraft(id) : null;
}

export type DecisionResult =
  | { ok: true; draft: NewsletterDraft; campaign?: { id: string; total: number; duplicate?: boolean } }
  | { ok: false; status: number; error: string };

/**
 * Decyzja WLASCICIELA (tylko z panelu, requireOwnerAuth). approve startuje
 * wysylke przez createCampaign (idempotentnie: clientRequestId = id szkicu).
 */
export async function decideDraft(id: string, action: "approve" | "reject"): Promise<DecisionResult> {
  await ensureMcpTables();
  const d = await getDraft(id);
  if (!d) return { ok: false, status: 404, error: "Nie ma takiego szkicu." };
  const now = Date.now();
  if (action === "reject") {
    if (d.status === "approved") return { ok: false, status: 409, error: "Szkic już zatwierdzony (wysyłka ruszyła)." };
    await prisma.$executeRaw`UPDATE "McpNewsletterDraft" SET "status" = 'rejected', "decidedAt" = ${now}, "updatedAt" = ${now} WHERE "id" = ${id}`;
    return { ok: true, draft: (await getDraft(id))! };
  }
  if (d.status !== "awaiting_approval") {
    return { ok: false, status: 409, error: d.status === "approved" ? "Już zatwierdzony." : "Szkic nie czeka na akceptację (najpierw request_newsletter_send)." };
  }
  // Atomowe przejecie: drugie klikniecie nie wystartuje drugiej kampanii.
  const claimed = await prisma.$executeRaw`
    UPDATE "McpNewsletterDraft" SET "status" = 'approved', "decidedAt" = ${now}, "updatedAt" = ${now}
    WHERE "id" = ${id} AND "status" = 'awaiting_approval'`;
  if (Number(claimed) !== 1) return { ok: false, status: 409, error: "Szkic właśnie zatwierdzono w innym oknie." };
  try {
    const campaign = await createCampaign(d.content, { ...d.audience, consentOnly: true }, `mcp-draft:${id}`);
    await prisma.$executeRaw`UPDATE "McpNewsletterDraft" SET "campaignId" = ${campaign.id} WHERE "id" = ${id}`;
    return { ok: true, draft: (await getDraft(id))!, campaign };
  } catch (e) {
    await prisma.$executeRaw`UPDATE "McpNewsletterDraft" SET "status" = 'awaiting_approval', "decidedAt" = NULL WHERE "id" = ${id}`;
    return { ok: false, status: 400, error: (e as Error)?.message || "Nie udało się utworzyć kampanii." };
  }
}

export interface OwnerDraftEdit {
  subject?: string;
  title?: string;
  preheader?: string;
  eyebrow?: string;
  body?: string;
  ctaText?: string;
  ctaUrl?: string;
  /** Usun tlumaczenia (po zmianie tresci PL bylyby nieaktualne) — serwer przetlumaczy przy wysylce. */
  dropTranslations?: boolean;
}

/**
 * Poprawki WLASCICIELA w panelu przed zatwierdzeniem (wersja PL + link).
 * W odroznieniu od updateDraftContent (MCP) NIE cofa statusu do "draft" —
 * szkic czekajacy na akceptacje dalej czeka, mozna go od razu zatwierdzic.
 */
export async function ownerEditDraft(id: string, edit: OwnerDraftEdit): Promise<
  { ok: true; draft: NewsletterDraft } | { ok: false; status: number; error: string }
> {
  const d = await getDraft(id);
  if (!d) return { ok: false, status: 404, error: "Nie ma takiego szkicu." };
  if (d.status === "approved") return { ok: false, status: 409, error: "Szkic już zatwierdzony (wysyłka ruszyła) — nie można go zmienić." };
  const c = d.content;
  const pick = (v: string | undefined, old: string | undefined) => (typeof v === "string" ? v : old ?? "");
  const parsed = parseContent({
    subject: pick(edit.subject, c.subject), title: pick(edit.title, c.title), preheader: pick(edit.preheader, c.preheader),
    eyebrow: pick(edit.eyebrow, c.eyebrow), body: pick(edit.body, c.body), ctaText: pick(edit.ctaText, c.ctaText),
    ctaUrl: pick(edit.ctaUrl, c.ctaUrl), lang: "pl", image: c.image ?? null,
    translations: edit.dropTranslations ? {} : c.translations ?? {},
  });
  if (!parsed.ok) return { ok: false, status: 400, error: parsed.error };
  if (parsed.content.ctaUrl && !/^https:\/\//.test(parsed.content.ctaUrl)) {
    return { ok: false, status: 400, error: "Link przycisku musi zaczynać się od https://" };
  }
  const now = Date.now();
  const n = await prisma.$executeRaw`
    UPDATE "McpNewsletterDraft" SET "subject" = ${parsed.content.subject}, "content" = ${JSON.stringify(parsed.content)}, "updatedAt" = ${now}
    WHERE "id" = ${id} AND "status" IN ('draft', 'awaiting_approval', 'rejected')`;
  if (Number(n) !== 1) return { ok: false, status: 409, error: "Szkic właśnie zatwierdzono w innym oknie." };
  return { ok: true, draft: (await getDraft(id))! };
}

/** Podglad szkicu dla panelu: HTML jak u odbiorcy (obrazek wstawiony jako data: zamiast cid:). */
export function draftPreview(d: NewsletterDraft, lang: NlLang): { subject: string; html: string; translated: boolean } {
  const mail = buildMail(d.content, "odbiorca@example.com", "Jan", lang);
  let html = mail.html;
  const img = d.content.image;
  if (img) html = html.replace(/src="cid:[^"]*"/g, `src="data:${img.contentType};base64,${img.data}"`);
  const translated = lang === "pl" || !!d.content.translations?.[lang as Exclude<NlLang, "pl">]?.body;
  return { subject: mail.subject, html, translated };
}

export function draftSummary(d: NewsletterDraft) {
  return {
    id: d.id, subject: d.subject, status: d.status, audience: d.audience,
    languages: ["pl", ...Object.keys(d.content.translations ?? {})],
    createdAt: new Date(d.createdAt).toISOString(), updatedAt: new Date(d.updatedAt).toISOString(),
    requestedAt: d.requestedAt ? new Date(d.requestedAt).toISOString() : null,
    decidedAt: d.decidedAt ? new Date(d.decidedAt).toISOString() : null,
    campaignId: d.campaignId, note: d.note,
  };
}
