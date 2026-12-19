// Budowa historii rozmowy przekazywanej modelowi.
//
// M8 + audyt 2026-10-16: z konwersacja -> historia Z BAZY (ostatnie N), nie od
// klienta (rola assistant byla falszowalna, a klient wysylal cala historie
// z base64). Wczesniejsze obrazy -> tekst "[obraz]".
// Bez konwersacji -> z body max HISTORY_FROM_BODY poprzednich, tylko tekst,
// bez roli "system".
import { prisma } from "@/lib/db";
import {
  DB_ERROR_MSG,
  HISTORY_FROM_BODY,
  HISTORY_FROM_DB,
  IMAGE_PLACEHOLDER,
  MAX_MESSAGE_CHARS,
} from "./limits";
import type { ChatFailure, RawClientMessage } from "./request";
import type { ChatTurn } from "./upstream";

export type LoadedHistory = {
  ok: true;
  history: ChatTurn[];
  /** Id istniejacej konwersacji nalezacej do usera (null = trzeba utworzyc nowa). */
  existingConversationId: string | null;
};

function placeholders(count: number): string {
  return count > 0 ? Array(count).fill(IMAGE_PLACEHOLDER).join(" ") : "";
}

export async function loadHistory(
  userId: string,
  conversationId: string | null,
  clientMessages: RawClientMessage[]
): Promise<LoadedHistory | ChatFailure> {
  const history: ChatTurn[] = [];
  let existingConversationId: string | null = null;

  if (conversationId) {
    try {
      const existing = await prisma.conversation.findFirst({
        where: { id: conversationId, userId },
        select: { id: true },
      });
      if (!existing) return { ok: false, status: 404, error: "Konwersacja nie istnieje." };
      existingConversationId = existing.id;

      const rows = await prisma.chatMessage.findMany({
        where: { conversationId },
        orderBy: { createdAt: "desc" },
        take: HISTORY_FROM_DB,
        select: { role: true, content: true, _count: { select: { Attachment: true } } },
      });
      for (const row of rows.reverse()) {
        if (row.role !== "user" && row.role !== "assistant") continue;
        const content = [row.content || "", placeholders(row._count.Attachment)].filter(Boolean).join("\n");
        if (content) history.push({ role: row.role, content });
      }
    } catch (e) {
      console.error("[chat] history read fail:", e);
      return { ok: false, status: 503, error: DB_ERROR_MSG };
    }
  } else {
    const prior = clientMessages
      .slice(0, -1)
      .filter(
        (m): m is RawClientMessage & { role: "user" | "assistant"; content: string } =>
          !!m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string"
      )
      .slice(-HISTORY_FROM_BODY);
    for (const m of prior) {
      const n = Array.isArray(m.attachments) ? m.attachments.length : 0;
      const content = [m.content.slice(0, MAX_MESSAGE_CHARS), placeholders(n)].filter(Boolean).join("\n");
      if (content) history.push({ role: m.role, content });
    }
  }
  return { ok: true, history, existingConversationId };
}
