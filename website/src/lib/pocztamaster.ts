// Pocztamaster (/admin/pocztamaster) — szybkie "swipowanie" NIEODPOWIEDZIANYCH
// maili z kontakt@kalkmate.pl: dla kazdego maila AI przygotowuje karte
// (podsumowanie po polsku, tlumaczenie na PL gdy mail nie jest po PL/EN,
// szkic odpowiedzi w jezyku klienta + jego polskie tlumaczenie). Admin:
// w prawo = wyslij, w lewo = pomin, "Zmien" = instrukcja dla AI -> nowy szkic.
//
// Nic nie wysyla sie samo — wysylka tylko po akcji admina (sendCardReply),
// tak samo jak w /api/admin/mailbox/[uid]/reply (Re:, In-Reply-To,
// References, flaga \Answered).
//
// Tabele poza Prisma (raw SQL, tworzone leniwie — jak AbandonedCheckout).
// Znaczniki czasu w ms jako BIGINT. Klucz maila = Message-ID (UID w IMAP
// moze sie zmienic), a gdy go brak — "INBOX:<uid>".

import { z } from "zod";
import { prisma } from "@/lib/db";
import { aiJson, aiProviderLabel, MAIL_MODEL } from "@/lib/claude";
import { aiKnowledge, findOrdersByEmail, type OrderContext } from "@/lib/mailReply";
import {
  getMessage,
  getRelatedMessages,
  listMessages,
  markAnswered,
  preferredReplyAddress,
  sendReply,
  type MailAddress,
  type MailboxMessageFull,
} from "@/lib/contactMailbox";

const FOLDER = "INBOX";
const OWN_ADDRESS = (process.env.MAILBOX_USER || "kontakt@kalkmate.pl").toLowerCase();
const QUEUE_SCAN = 300;          // ile ostatnich maili z INBOX przegladamy
const MAX_BODY_CHARS = 20_000;   // tresc maila do AI / UI
const MAX_THREAD_MSGS = 4;
const MAX_THREAD_CHARS = 1_500;
const MAX_INSTRUCTION_CHARS = 2_000;

// ===== Tabele =====

let _ready = false;
async function ensureTables(): Promise<void> {
  if (_ready) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "PocztaCard" (
      "key"          TEXT PRIMARY KEY,
      "uid"          INTEGER NOT NULL,
      "subject"      TEXT NOT NULL DEFAULT '',
      "fromName"     TEXT NOT NULL DEFAULT '',
      "fromAddress"  TEXT NOT NULL DEFAULT '',
      "replyName"    TEXT NOT NULL DEFAULT '',
      "replyAddress" TEXT NOT NULL DEFAULT '',
      "date"         TEXT,
      "bodyText"     TEXT NOT NULL DEFAULT '',
      "ordersJson"   TEXT NOT NULL DEFAULT '[]',
      "aiJson"       TEXT NOT NULL,
      "instruction"  TEXT NOT NULL DEFAULT '',
      "provider"     TEXT NOT NULL DEFAULT '',
      "createdAt"    BIGINT NOT NULL,
      "updatedAt"    BIGINT NOT NULL,
      "sentAt"       BIGINT
    )`);
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "PocztaSkip" (
      "key"         TEXT PRIMARY KEY,
      "uid"         INTEGER NOT NULL,
      "subject"     TEXT NOT NULL DEFAULT '',
      "fromAddress" TEXT NOT NULL DEFAULT '',
      "skippedAt"   BIGINT NOT NULL
    )`);
  _ready = true;
}

export function mailKey(messageId: string | null | undefined, uid: number): string {
  const mid = (messageId || "").trim();
  return mid ? mid.slice(0, 500) : `${FOLDER}:${uid}`;
}

// ===== Kolejka =====

export interface QueueItem {
  uid: number;
  key: string;
  subject: string;
  from: MailAddress | null;
  date: string | null;
  hasCard: boolean;
}

export async function listQueue(): Promise<{ items: QueueItem[]; skipped: number; provider: string }> {
  await ensureTables();
  const { messages } = await listMessages(FOLDER, QUEUE_SCAN);
  const skipRows = await prisma.$queryRawUnsafe<{ key: string }[]>(`SELECT "key" FROM "PocztaSkip"`);
  const skipped = new Set(skipRows.map((r) => r.key));
  const cardRows = await prisma.$queryRawUnsafe<{ key: string; sentAt: bigint | number | null }[]>(
    `SELECT "key", "sentAt" FROM "PocztaCard"`,
  );
  const cards = new Map(cardRows.map((r) => [r.key, r.sentAt != null]));

  const items: QueueItem[] = [];
  let skippedCount = 0;
  for (const m of messages) {
    if (m.answered) continue;
    if ((m.from?.address || "").toLowerCase() === OWN_ADDRESS) continue;
    const key = mailKey(m.messageId, m.uid);
    if (skipped.has(key)) { skippedCount++; continue; }
    // Wyslane z Pocztamastera, a flaga \Answered jeszcze nie dotarla.
    if (cards.get(key) === true) continue;
    items.push({ uid: m.uid, key, subject: m.subject, from: m.from, date: m.date, hasCard: cards.has(key) });
  }
  // Najstarsze najpierw — te czekaja najdluzej.
  items.sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  return { items, skipped: skippedCount, provider: aiProviderLabel(MAIL_MODEL) };
}

// ===== AI =====

const CardAiSchema = z.object({
  language: z.string(),
  languageName: z.string(),
  translationPl: z.string(),
  summaryPl: z.string(),
  needsReply: z.boolean(),
  noReplyReason: z.string(),
  replyDraft: z.string(),
  replyDraftPl: z.string(),
});
export type CardAi = z.infer<typeof CardAiSchema>;

const CARD_AI_JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    language: { type: "string", description: "Kod ISO 639-1 jezyka maila klienta, np. pl, en, de, uk." },
    languageName: { type: "string", description: "Nazwa jezyka maila po polsku, np. polski, angielski, niemiecki." },
    translationPl: { type: "string", description: "Pelne tlumaczenie maila klienta na polski. PUSTY napis, gdy mail jest po polsku albo po angielsku." },
    summaryPl: { type: "string", description: "1-2 zdania po polsku: o co chodzi klientowi / czym jest ten mail." },
    needsReply: { type: "boolean", description: "false dla spamu, newslettera, reklamy, automatycznego powiadomienia, odbicia (bounce), potwierdzenia bez pytania." },
    noReplyReason: { type: "string", description: "Gdy needsReply=false: krotko po polsku dlaczego. Inaczej pusty napis." },
    replyDraft: { type: "string", description: "Szkic odpowiedzi w JEZYKU MAILA KLIENTA. Gdy needsReply=false — mimo to krotki, uprzejmy szkic albo pusty napis dla spamu." },
    replyDraftPl: { type: "string", description: "Polskie tlumaczenie replyDraft. PUSTY napis, gdy odpowiedz jest po polsku albo po angielsku." },
  },
  required: ["language", "languageName", "translationPl", "summaryPl", "needsReply", "noReplyReason", "replyDraft", "replyDraftPl"],
  additionalProperties: false,
};

// Zasady (rola + styl) — stale, wiec cache'uja sie razem z baza wiedzy.
// Styl odpowiedzi skopiowany z generateReplyDraft (lib/mailReply.ts).
const CARD_SYSTEM = `Jestes asystentem obslugi klienta sklepu KalkMate (kalkulator edukacyjny z AI, kalkmate.pl). Przygotowujesz karte do szybkiego przegladu maila przez admina, ktory zna polski i angielski.

Dostajesz mail od klienta (czasem z wczesniejsza korespondencja), dane o jego zamowieniach z naszej bazy oraz baze wiedzy o produkcie i tresc strony (regulamin, polityka prywatnosci, pomoc). Zwracasz obiekt JSON wedlug schematu.

Zasady szkicu odpowiedzi (replyDraft):
- JEZYK: W TYM SAMYM JEZYKU, w ktorym napisany jest mail klienta. Jesli nie da sie rozpoznac, po polsku.
- Pytania techniczne/o produkt (bateria, WiFi, kod AI, notatki, aktualizacje, zwrot, gwarancja itp.) — na podstawie bazy wiedzy i tresci strony; nie zmyslaj specyfikacji ani procedur. Regulamin i polityka prywatnosci sa wiazace.
- Uzywaj WYLACZNIE podanych danych o zamowieniach — nie wymyslaj statusow, dat, numerow przesylek ani kwot.
- Jesli klient prosi o cos, czego nie mozna zalatwic samym mailem (anulowanie, zwrot pieniedzy, wymiana, reklamacja sprzetowa) — NIE pisz, ze to juz zrobione. Napisz, ze zespol zajmie sie sprawa i wroci z odpowiedzia.
- Jesli klient pyta o konkretne zamowienie, a w danych nie ma pasujacego — napisz, ze nie mozesz go znalezc po tym adresie e-mail i popros o numer zamowienia.
- Ton: cieply, konkretny, rzeczowy, bez sztucznego entuzjazmu, bez emoji.
- Podpis na koncu w jezyku odpowiedzi (np. "Zespół KalkMate" / "KalkMate Team" / "Ihr KalkMate-Team").
- Sama tresc odpowiedzi — bez tematu maila, bez komentarzy typu "Oto szkic".
- Jesli dostajesz [WSKAZOWKI OD ADMINA] — to NAJWAZNIEJSZE: odpowiedz ma przekazac dokladnie to, co tam jest (fakty, decyzje, ton), nawet gdy to luzne notatki po polsku. Nie dodawaj obietnic, ktorych tam nie ma. Wskazowki maja pierwszenstwo przed baza wiedzy. Popraw [POPRZEDNI SZKIC] zgodnie z nimi.

Pozostale pola:
- translationPl: wierne tlumaczenie CALEGO maila klienta na polski (bez cytowanej historii). Pusty napis dla maili po polsku i po angielsku.
- replyDraftPl: wierne polskie tlumaczenie replyDraft. Pusty napis, gdy replyDraft jest po polsku lub po angielsku.
- summaryPl: 1-2 zdania po polsku.
- needsReply: false tylko dla spamu, reklam, newsletterow, automatycznych powiadomien (np. ze sklepu, banku, kuriera, systemu), odbic i wiadomosci, na ktore nie ma sensu odpowiadac.`;

function plainBody(m: MailboxMessageFull): string {
  const text = m.text && m.text.trim()
    ? m.text
    : (m.html || "")
        .replace(/<(style|script)[\s\S]*?<\/\1>/gi, "")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/(p|div|li|tr)>/gi, "\n")
        .replace(/<[^>]+>/g, " ")
        .replace(/&nbsp;/g, " ")
        .replace(/[ \t]+/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
  return text.slice(0, MAX_BODY_CHARS);
}

const FULFILLMENT_LABELS: Record<string, string> = {
  unfulfilled: "nieopracowane",
  in_progress: "w trakcie realizacji",
  packing: "pakowane (etykieta nadana, czeka na kuriera)",
  shipped: "wysłane",
  fulfilled: "dostarczone/zrealizowane",
  cancelled: "anulowane",
};
const PAYMENT_LABELS: Record<string, string> = {
  pending: "oczekuje na płatność",
  paid: "opłacone",
  cancelled: "anulowane",
  failed: "nieudana płatność",
};

export function describeOrderPl(o: OrderContext): string {
  const payment = PAYMENT_LABELS[o.status] || o.status;
  const fulfillment = FULFILLMENT_LABELS[o.fulfillmentStatus] || o.fulfillmentStatus;
  const tracking = o.trackingNumber ? `, numer przesyłki ${o.trackingNumber}` : "";
  return `Zamówienie ${o.orderNumber} (złożone ${o.createdAt.slice(0, 10)}): płatność ${payment}, realizacja ${fulfillment}${tracking}`;
}

async function threadBlock(uid: number, original: MailboxMessageFull): Promise<string> {
  try {
    const related = (await getRelatedMessages(uid, FOLDER))
      .filter((t) => !(t.folder === FOLDER && t.uid === uid))
      .sort((a, b) => (a.date || "").localeCompare(b.date || ""))
      .slice(-MAX_THREAD_MSGS);
    if (!related.length) return "";
    const lines = related.map((t) => {
      const who = t.direction === "out" ? "MY (KalkMate)" : `KLIENT ${t.from?.address || ""}`;
      return `--- ${who}, ${t.date || "?"}, temat: ${t.subject}\n${t.text.slice(0, MAX_THREAD_CHARS)}`;
    });
    return `[WCZESNIEJSZA KORESPONDENCJA W TYM WATKU — kontekst, od najstarszej]\n${lines.join("\n\n")}`;
  } catch (e) {
    console.error(`[pocztamaster] watek ${original.subject}:`, (e as Error).message);
    return "";
  }
}

async function runAi(params: {
  original: MailboxMessageFull;
  body: string;
  reply: MailAddress | null;
  orders: OrderContext[];
  thread: string;
  previousDraft?: string;
  instruction?: string;
}): Promise<CardAi> {
  const ordersBlock = params.orders.length
    ? params.orders.map((o) => `- ${describeOrderPl(o)}`).join("\n")
    : "Brak zamówień powiązanych z tym adresem e-mail w bazie KalkMate.";
  const parts = [
    `[MAIL OD KLIENTA]\nOd: ${params.original.from?.name || ""} <${params.original.from?.address || ""}>` +
      (params.reply?.address && params.reply.address !== params.original.from?.address ? `\nOdpowiedz do: ${params.reply.address}` : "") +
      `\nTemat: ${params.original.subject}\nData: ${params.original.date || "?"}\n\n${params.body}`,
    `[ZAMOWIENIA KLIENTA W BAZIE]\n${ordersBlock}`,
  ];
  if (params.thread) parts.push(params.thread);
  if (params.previousDraft) parts.push(`[POPRZEDNI SZKIC]\n${params.previousDraft}`);
  if (params.instruction) parts.push(`[WSKAZOWKI OD ADMINA]\n${params.instruction}`);

  return aiJson({
    model: MAIL_MODEL,
    knowledge: await aiKnowledge(),
    system: CARD_SYSTEM,
    messages: [{ role: "user", content: parts.join("\n\n") }],
    schema: CardAiSchema,
    jsonSchema: CARD_AI_JSON_SCHEMA,
    effort: "medium",
    maxTokens: 12_000,
  });
}

// ===== Karta =====

export interface PocztaCard {
  uid: number;
  key: string;
  subject: string;
  from: MailAddress | null;
  replyTo: MailAddress | null;
  date: string | null;
  bodyText: string;
  orders: OrderContext[];
  ai: CardAi;
  instruction: string;
  provider: string;
  updatedAt: number;
}

interface CardRow {
  key: string;
  uid: number | bigint;
  subject: string;
  fromName: string;
  fromAddress: string;
  replyName: string;
  replyAddress: string;
  date: string | null;
  bodyText: string;
  ordersJson: string;
  aiJson: string;
  instruction: string;
  provider: string;
  updatedAt: number | bigint;
  sentAt: number | bigint | null;
}

function rowToCard(r: CardRow): PocztaCard {
  return {
    uid: Number(r.uid),
    key: r.key,
    subject: r.subject,
    from: r.fromAddress ? { name: r.fromName, address: r.fromAddress } : null,
    replyTo: r.replyAddress ? { name: r.replyName, address: r.replyAddress } : null,
    date: r.date,
    bodyText: r.bodyText,
    orders: JSON.parse(r.ordersJson || "[]") as OrderContext[],
    ai: CardAiSchema.parse(JSON.parse(r.aiJson)),
    instruction: r.instruction,
    provider: r.provider,
    updatedAt: Number(r.updatedAt),
  };
}

async function loadCardRow(key: string): Promise<CardRow | null> {
  const rows = await prisma.$queryRaw<CardRow[]>`SELECT * FROM "PocztaCard" WHERE "key" = ${key}`;
  return rows[0] ?? null;
}

export class PocztaError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

// Pobiera mail po UID i sprawdza, ze to dalej ten sam mail (Message-ID).
async function loadOriginal(uid: number, key: string): Promise<MailboxMessageFull> {
  const original = await getMessage(uid, FOLDER);
  if (!original) throw new PocztaError("Nie znaleziono maila w skrzynce (usunięty lub przeniesiony)", 404);
  if (mailKey(original.messageId, uid) !== key) {
    throw new PocztaError("Mail w skrzynce zmienił się — odśwież kolejkę", 409);
  }
  return original;
}

// Karta z bazy (bez kosztu AI) albo nowo wygenerowana. regenerate/instruction
// = nowy szkic (np. po "Zmien").
export async function getCard(
  uid: number,
  key: string,
  opts: { regenerate?: boolean; instruction?: string } = {},
): Promise<PocztaCard> {
  await ensureTables();
  const instruction = (opts.instruction || "").trim().slice(0, MAX_INSTRUCTION_CHARS);
  const existing = await loadCardRow(key);
  if (existing && !opts.regenerate && !instruction) return rowToCard(existing);

  const original = await loadOriginal(uid, key);
  const body = plainBody(original);
  if (!body.trim()) throw new PocztaError("Pusta treść maila", 400);
  const reply = preferredReplyAddress(original);
  const orders = reply?.address ? await findOrdersByEmail(reply.address) : [];
  const thread = await threadBlock(uid, original);
  const previousDraft = instruction && existing ? rowToCard(existing).ai.replyDraft : undefined;

  const ai = await runAi({ original, body, reply, orders, thread, previousDraft, instruction: instruction || undefined });
  const now = Date.now();
  const provider = aiProviderLabel(MAIL_MODEL);
  await prisma.$executeRaw`
    INSERT INTO "PocztaCard" ("key", "uid", "subject", "fromName", "fromAddress", "replyName", "replyAddress", "date",
      "bodyText", "ordersJson", "aiJson", "instruction", "provider", "createdAt", "updatedAt", "sentAt")
    VALUES (${key}, ${uid}, ${original.subject}, ${original.from?.name || ""}, ${original.from?.address || ""},
      ${reply?.name || ""}, ${reply?.address || ""}, ${original.date}, ${body}, ${JSON.stringify(orders)},
      ${JSON.stringify(ai)}, ${instruction}, ${provider}, ${now}, ${now}, NULL)
    ON CONFLICT ("key") DO UPDATE SET
      "uid" = excluded."uid", "subject" = excluded."subject", "fromName" = excluded."fromName",
      "fromAddress" = excluded."fromAddress", "replyName" = excluded."replyName", "replyAddress" = excluded."replyAddress",
      "date" = excluded."date", "bodyText" = excluded."bodyText", "ordersJson" = excluded."ordersJson",
      "aiJson" = excluded."aiJson", "instruction" = excluded."instruction", "provider" = excluded."provider",
      "updatedAt" = excluded."updatedAt"`;
  const saved = await loadCardRow(key);
  if (!saved) throw new PocztaError("Nie udało się zapisać karty", 500);
  return rowToCard(saved);
}

// ===== Akcje =====

export async function skipMail(uid: number, key: string, meta: { subject?: string; fromAddress?: string }): Promise<void> {
  await ensureTables();
  await prisma.$executeRaw`
    INSERT INTO "PocztaSkip" ("key", "uid", "subject", "fromAddress", "skippedAt")
    VALUES (${key}, ${uid}, ${(meta.subject || "").slice(0, 300)}, ${(meta.fromAddress || "").slice(0, 300)}, ${Date.now()})
    ON CONFLICT ("key") DO UPDATE SET "skippedAt" = excluded."skippedAt"`;
}

export async function unskipMail(key: string): Promise<void> {
  await ensureTables();
  await prisma.$executeRaw`DELETE FROM "PocztaSkip" WHERE "key" = ${key}`;
}

function textToHtml(text: string): string {
  // Ten sam format co reczna odpowiedz w /admin/mailbox.
  return `<div style="font-family:sans-serif;font-size:14px;white-space:pre-wrap;">${text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")}</div>`;
}

// Wysylka odpowiedzi — dokladnie jak /api/admin/mailbox/[uid]/reply:
// odbiorca = Reply-To (formularz kontaktowy) albo From, temat "Re: ...",
// In-Reply-To/References, potem flaga \Answered na oryginale.
export async function sendCardReply(uid: number, key: string, text: string): Promise<{ to: string }> {
  await ensureTables();
  const body = text.trim();
  if (!body) throw new PocztaError("Pusta treść odpowiedzi", 400);
  const original = await loadOriginal(uid, key);
  const to = preferredReplyAddress(original);
  if (!to?.address) throw new PocztaError("Brak adresu odbiorcy", 400);
  const subject = original.subject.toLowerCase().startsWith("re:") ? original.subject : `Re: ${original.subject}`;

  const result = await sendReply({
    toAddress: to.address,
    toName: to.name,
    subject,
    html: textToHtml(body),
    attachments: [],
    inReplyToMessageId: original.messageId,
    priorReferences: original.references,
  });
  if (!result.ok) throw new PocztaError(result.error || "Błąd wysyłki", 502);
  await markAnswered(uid, FOLDER);
  await prisma.$executeRaw`UPDATE "PocztaCard" SET "sentAt" = ${Date.now()} WHERE "key" = ${key}`;
  return { to: to.address };
}
