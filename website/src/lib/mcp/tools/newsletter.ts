// Newsletter (scope campaigns:write): szkice, podglad, test do wlasciciela,
// prosba o akceptacje. MCP NIGDY nie wysyla do klientow — wysylke startuje
// wlasciciel w panelu (lib/mcp/newsletterDrafts.ts decideDraft).

import { z } from "zod";
import { buildMail, sendTest, type NlLang } from "@/lib/newsletter";
import { parseContent } from "@/lib/newsletterInput";
import { rateLimit } from "@/lib/rate-limit";
import { ownerEmail } from "../config";
import { htmlToText } from "../format";
import {
  createDraft, draftSummary, getDraft, listDrafts, mcpAudience, recipientStats, requestApproval, updateDraftContent,
  type NewsletterDraft,
} from "../newsletterDrafts";
import { defineTool, ToolError, type McpTool } from "./types";

const texts = z.object({
  subject: z.string().max(200).describe("Temat maila"),
  title: z.string().max(200).optional().describe("Duży nagłówek w treści"),
  preheader: z.string().max(200).optional().describe("Podgląd w skrzynce (szary tekst obok tematu)"),
  eyebrow: z.string().max(60).optional().describe("Mały napis nad nagłówkiem, np. 'Mikołajki'"),
  body: z.string().max(50_000).describe("Treść"),
  ctaText: z.string().max(60).optional().describe("Tekst przycisku"),
});

const contentShape = {
  pl: texts.describe(
    "Wersja polska (wymagana). Format treści: pusta linia = nowy akapit, '## ' = śródtytuł, '- ' = lista, **pogrubienie**, *kursywa*, [tekst](https://link). Bez HTML. {{imie}} = imię odbiorcy.",
  ),
  en: texts.optional().describe("Wersja angielska (opcjonalnie; brakujące języki serwer przetłumaczy automatycznie przy wysyłce)"),
  de: texts.optional().describe("Wersja niemiecka (opcjonalnie)"),
  ctaUrl: z.string().max(500).optional().describe("Link przycisku, np. https://kalkmate.pl/#kup (UTM dodaje się automatycznie)"),
  audience: z.object({
    registered: z.boolean().optional().describe("Konta na stronie (domyślnie tak)"),
    buyers: z.boolean().optional().describe("Kupujący — opłacone zamówienia/tokeny (domyślnie tak)"),
    verifiedOnly: z.boolean().optional().describe("Tylko konta z potwierdzonym e-mailem"),
    country: z.enum(["all", "PL", "foreign"]).optional().describe("all | PL | foreign (wg kraju zamówienia)"),
  }).optional().describe("Odbiorcy — zawsze wyłącznie osoby ze zgodą marketingową"),
};

type ContentArgs = {
  pl: z.infer<typeof texts>;
  en?: z.infer<typeof texts>;
  de?: z.infer<typeof texts>;
  ctaUrl?: string;
  audience?: { registered?: boolean; buyers?: boolean; verifiedOnly?: boolean; country?: "all" | "PL" | "foreign" };
};

function buildContent(a: ContentArgs) {
  const tr = (t?: z.infer<typeof texts>) =>
    t ? { subject: t.subject, title: t.title ?? "", preheader: t.preheader ?? "", eyebrow: t.eyebrow ?? "", body: t.body, ctaText: t.ctaText ?? "" } : undefined;
  const parsed = parseContent({
    subject: a.pl.subject, title: a.pl.title ?? "", preheader: a.pl.preheader, eyebrow: a.pl.eyebrow, body: a.pl.body,
    ctaText: a.pl.ctaText, ctaUrl: a.ctaUrl, lang: "pl",
    translations: { ...(a.en ? { en: tr(a.en) } : {}), ...(a.de ? { de: tr(a.de) } : {}) },
  });
  if (!parsed.ok) throw new ToolError(parsed.error);
  if (a.ctaUrl && !/^https:\/\//.test(a.ctaUrl)) throw new ToolError("ctaUrl musi zaczynać się od https://");
  return { content: parsed.content, audience: mcpAudience(a.audience ?? {}) };
}

async function requireDraft(id: string): Promise<NewsletterDraft> {
  const d = await getDraft(id);
  if (!d) throw new ToolError("Nie ma szkicu o tym id (list_newsletter_drafts).");
  return d;
}

const LANGS = ["pl", "en", "de"] as const;

export const newsletterTools: McpTool[] = [
  defineTool({
    name: "create_newsletter_draft",
    title: "Szkic newslettera",
    description:
      "Tworzy SZKIC newslettera (nic nie wysyła). Treść PL wymagana, EN/DE opcjonalne. Odbiorcy zawsze tylko ze zgodą marketingową. " +
      "Zwraca id szkicu i liczbę odbiorców. Dalej: preview_newsletter → send_newsletter_test (mail tylko do właściciela) → request_newsletter_send (prośba o akceptację; wysyłkę uruchamia właściciel w panelu). " +
      "Jeśli kampania ma kod rabatowy, najpierw utwórz go create_coupon i wpisz go w treść.",
    scope: "campaigns:write",
    inputSchema: contentShape,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    async handler(args, ctx) {
      const { content, audience } = buildContent(args);
      const d = await createDraft(content, audience, ctx.clientId);
      const rec = await recipientStats(audience);
      return { summary: `Szkic „${d.subject}” zapisany (id ${d.id}). Odbiorców ze zgodą: ${rec.total}.`, data: { ...draftSummary(d), recipients: rec } };
    },
  }),
  defineTool({
    name: "update_newsletter_draft",
    title: "Popraw szkic newslettera",
    description: "Nadpisuje treść i odbiorców istniejącego szkicu (pełna nowa treść, jak w create_newsletter_draft). Szkic wraca do statusu draft — po poprawkach ponownie request_newsletter_send.",
    scope: "campaigns:write",
    inputSchema: { id: z.string().min(1).max(100), ...contentShape },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async handler({ id, ...rest }) {
      const { content, audience } = buildContent(rest);
      const d = await updateDraftContent(id, content, audience);
      if (!d) throw new ToolError("Nie można zmienić tego szkicu (nie istnieje albo już zatwierdzony).");
      return { summary: `Szkic „${d.subject}” zaktualizowany.`, data: draftSummary(d) };
    },
  }),
  defineTool({
    name: "list_newsletter_drafts",
    title: "Szkice newslettera",
    description: "Lista szkiców newslettera utworzonych przez konektor, ze statusem: draft, awaiting_approval (czeka na właściciela), approved (wysyłka ruszyła), rejected.",
    scope: "campaigns:write",
    inputSchema: { status: z.enum(["draft", "awaiting_approval", "approved", "rejected"]).optional() },
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    async handler({ status }) {
      const list = (await listDrafts(status ?? null)).map(draftSummary);
      return { summary: `${list.length} szkiców.`, data: { drafts: list } };
    },
  }),
  defineTool({
    name: "preview_newsletter",
    title: "Podgląd newslettera",
    description: "Renderuje szkic tak, jak zobaczy go odbiorca (tekst wyciągnięty z HTML, z linkami i UTM) w wybranym języku oraz podaje liczbę odbiorców ze zgodą (z podziałem na języki). Bez wersji EN/DE pokazuje treść PL — przy wysyłce brakujące języki tłumaczy AI.",
    scope: "campaigns:write",
    inputSchema: { id: z.string().min(1).max(100), lang: z.enum(LANGS).default("pl") },
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    async handler({ id, lang }) {
      const d = await requireDraft(id);
      const mail = buildMail(d.content, "odbiorca@example.com", "Jan", lang as NlLang);
      const rec = await recipientStats(d.audience);
      const translated = lang === "pl" || !!d.content.translations?.[lang as "en" | "de"];
      return {
        summary: `Podgląd „${mail.subject}” (${lang.toUpperCase()}${translated ? "" : ", brak tłumaczenia — pokazano PL"}). Odbiorców: ${rec.total}.`,
        data: { id: d.id, lang, subject: mail.subject, text: htmlToText(mail.html).slice(0, 20_000), recipients: rec, status: d.status },
      };
    },
  }),
  defineTool({
    name: "send_newsletter_test",
    title: "Mail testowy",
    description: "Wysyła szkic jako mail testowy WYŁĄCZNIE na adres właściciela sklepu (ustawiony na serwerze — nie da się podać innego). Osobny mail na każdy język z listy. Limit: 10 testów na godzinę.",
    scope: "campaigns:write",
    inputSchema: { id: z.string().min(1).max(100), langs: z.array(z.enum(LANGS)).min(1).max(3).default(["pl"]) },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    async handler({ id, langs }, ctx) {
      const d = await requireDraft(id);
      const rl = rateLimit(`mcp-nl-test:${ctx.familyId}`, 10, 60 * 60_000);
      if (!rl.ok) throw new ToolError("Limit maili testowych (10/h) — spróbuj później.");
      const to = ownerEmail();
      const r = await sendTest(d.content, to, Array.from(new Set(langs)) as NlLang[]);
      if (!r.ok) throw new ToolError(`Nie udało się wysłać testu: ${r.error || "błąd SMTP"}`);
      const masked = to.replace(/^(.{2}).*@/, "$1***@");
      return { summary: `Wysłano test (${langs.join(", ").toUpperCase()}) na ${masked}.`, data: { id: d.id, to: masked, langs } };
    },
  }),
  defineTool({
    name: "request_newsletter_send",
    title: "Poproś o wysyłkę",
    description:
      "NIE wysyła newslettera. Oznacza szkic jako 'czeka na akceptację' — właściciel zatwierdza lub odrzuca wysyłkę w panelu admina (sekcja MCP → Newsletter). Zrób to dopiero, gdy właściciel zaakceptował treść (najlepiej po send_newsletter_test).",
    scope: "campaigns:write",
    inputSchema: { id: z.string().min(1).max(100), note: z.string().max(500).optional().describe("Krótka notka dla właściciela, np. 'wysłać 5.12 rano'") },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async handler({ id, note }) {
      await requireDraft(id);
      const d = await requestApproval(id, note ?? null);
      if (!d) throw new ToolError("Ten szkic jest już zatwierdzony.");
      const rec = await recipientStats(d.audience);
      return { summary: `Szkic „${d.subject}” czeka na akceptację właściciela w panelu (${rec.total} odbiorców). Nic nie zostało wysłane.`, data: { ...draftSummary(d), recipients: rec } };
    },
  }),
];
