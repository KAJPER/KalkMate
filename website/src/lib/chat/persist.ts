// Zapis wymiany (wiadomosc usera + odpowiedz AI) w historii czatu.
import { randomUUID } from "crypto";
import { prisma } from "@/lib/db";
import { MAX_STORED_RESPONSE_CHARS } from "./limits";
import type { IncomingAttachment } from "./request";

export function conversationTitle(lastText: string): string {
  const title = lastText.substring(0, 100) || "Nowa konwersacja";
  return (
    title
      .replace(/<[^>]*>/g, "")
      .replace(/[^\w\sĀ-ſЀ-ӿ?!.,()-]/g, "")
      .trim() || "Nowa konwersacja"
  );
}

/**
 * Zapisuje wymiane w jednej transakcji — wczesniej kolejne zapisy byly
 * niezalezne, a blad w polowie zostawial konwersacje z samym pytaniem bez
 * odpowiedzi. Zwraca id konwersacji.
 */
export async function saveExchange(args: {
  userId: string;
  existingConversationId: string | null;
  lastText: string;
  attachments: IncomingAttachment[];
  aiResponse: string;
}): Promise<string> {
  const { userId, existingConversationId, lastText, attachments, aiResponse } = args;
  const conversationId = existingConversationId ?? randomUUID();
  const userMessageId = randomUUID();
  // Jawne, rozne znaczniki czasu — gwarantuja kolejnosc pytanie -> odpowiedz przy sortowaniu po createdAt.
  const userAt = new Date();
  const assistantAt = new Date(userAt.getTime() + 1);

  await prisma.$transaction(async (tx) => {
    if (!existingConversationId) {
      await tx.conversation.create({
        data: { id: conversationId, userId, title: conversationTitle(lastText), updatedAt: new Date() },
      });
    }
    await tx.chatMessage.create({
      data: { id: userMessageId, conversationId, role: "user", content: lastText, createdAt: userAt },
    });
    // Pelne dane obrazow — za duze zostaly odrzucone przy walidacji.
    if (attachments.length > 0) {
      await tx.attachment.createMany({
        data: attachments.map((att) => ({
          id: randomUUID(),
          messageId: userMessageId,
          filename: att.filename,
          mimeType: att.mimeType,
          fileSize: att.fileSize,
          fileData: att.dataUrl,
          storageType: "base64",
        })),
      });
    }
    await tx.chatMessage.create({
      data: {
        id: randomUUID(),
        conversationId,
        role: "assistant",
        createdAt: assistantAt,
        content: aiResponse.substring(0, MAX_STORED_RESPONSE_CHARS),
      },
    });
    await tx.conversation.update({ where: { id: conversationId }, data: { updatedAt: new Date() } });
  });
  return conversationId;
}
