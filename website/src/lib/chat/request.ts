// Odczyt i walidacja zadania POST /api/chat. Funkcje zwracaja albo wynik, albo
// gotowy blad {status, error} — route tylko mapuje go na odpowiedz HTTP.
import {
  MAX_BODY_BYTES,
  MAX_IMAGES_PER_MESSAGE,
  MAX_IMAGE_B64_CHARS,
  MAX_MESSAGE_CHARS,
} from "./limits";

export type ChatFailure = { ok: false; status: number; error: string };

export type IncomingAttachment = {
  filename: string;
  mimeType: string;
  fileSize: number;
  dataUrl: string;
};

/** Wiadomosc z body — ksztalt nieufny, pola sprawdzane przy uzyciu. */
export type RawClientMessage = {
  role?: unknown;
  content?: unknown;
  attachments?: unknown;
};

export type ParsedChatRequest = {
  ok: true;
  messages: RawClientMessage[];
  conversationId: string | null;
  lastText: string;
  attachments: IncomingAttachment[];
};

const DATA_URL_RE = /^data:(image\/[a-z0-9.+-]+);base64,/i;
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

function fail(status: number, error: string): ChatFailure {
  return { ok: false, status, error };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/**
 * Czyta body jako JSON z twardym limitem bajtow. Sam naglowek Content-Length
 * nie wystarcza (brak go przy chunked transfer), wiec liczymy bajty strumienia
 * i przerywamy po przekroczeniu limitu — bez buforowania calosci w pamieci.
 */
export async function readJsonBounded(
  request: Request,
  maxBytes: number = MAX_BODY_BYTES
): Promise<{ ok: true; body: unknown } | ChatFailure> {
  const tooLarge = fail(413, "Zapytanie za duze.");
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > maxBytes) return tooLarge;
  if (!request.body) return fail(400, "Nieprawidlowy format zapytania.");

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return tooLarge;
      }
      chunks.push(value);
    }
  } catch {
    return fail(400, "Nieprawidlowy format zapytania.");
  }
  try {
    return { ok: true, body: JSON.parse(Buffer.concat(chunks).toString("utf8")) };
  } catch {
    return fail(400, "Nieprawidlowy format zapytania.");
  }
}

/** Waliduje body i wyciaga biezaca wiadomosc usera wraz ze zdjeciami. */
export function parseChatBody(body: unknown): ParsedChatRequest | ChatFailure {
  const obj = isRecord(body) ? body : {};
  const messages = Array.isArray(obj.messages) ? (obj.messages as RawClientMessage[]) : [];
  const conversationId =
    typeof obj.conversationId === "string" && obj.conversationId ? obj.conversationId : null;

  // Biezaca wiadomosc usera — jedyna, z ktorej bierzemy obrazy.
  const last = messages[messages.length - 1];
  if (!isRecord(last) || last.role !== "user") {
    return fail(400, "Brak wiadomosci uzytkownika.");
  }
  const lastText = typeof last.content === "string" ? last.content : "";
  if (lastText.length > MAX_MESSAGE_CHARS) {
    return fail(413, `Wiadomosc za dluga (max ${MAX_MESSAGE_CHARS} znakow).`);
  }
  const rawAtts: unknown[] = Array.isArray(last.attachments) ? last.attachments : [];
  if (rawAtts.length > MAX_IMAGES_PER_MESSAGE) {
    return fail(413, `Maksymalnie ${MAX_IMAGES_PER_MESSAGE} zdjecia w jednej wiadomosci.`);
  }

  const attachments: IncomingAttachment[] = [];
  for (const raw of rawAtts) {
    const att = isRecord(raw) ? raw : {};
    const declared = typeof att.mimeType === "string" ? att.mimeType.toLowerCase() : "";
    const data = typeof att.data === "string" ? att.data : "";
    if (!declared.startsWith("image/")) {
      return fail(415, "Obslugiwane sa tylko zdjecia");
    }
    let mime = declared;
    let b64 = data;
    const m = DATA_URL_RE.exec(data);
    if (m) {
      mime = m[1].toLowerCase();
      b64 = data.slice(m[0].length);
    } else if (data.startsWith("data:")) {
      return fail(415, "Obslugiwane sa tylko zdjecia");
    }
    if (!/^image\/[a-z0-9.+-]+$/.test(mime)) {
      return fail(415, "Obslugiwane sa tylko zdjecia");
    }
    if (b64.length > MAX_IMAGE_B64_CHARS) {
      return fail(413, "Zdjecie za duze (max 2 MB po zakodowaniu). Zmniejsz je i sprobuj ponownie.");
    }
    if (!b64 || !BASE64_RE.test(b64)) {
      return fail(400, "Uszkodzony plik zdjecia.");
    }
    const size = Number(att.fileSize);
    attachments.push({
      filename: String(att.filename || "obraz").slice(0, 255),
      mimeType: mime,
      fileSize: Number.isFinite(size) ? Math.max(0, Math.floor(size)) : 0,
      dataUrl: `data:${mime};base64,${b64}`,
    });
  }
  if (!lastText.trim() && attachments.length === 0) {
    return fail(400, "Pusta wiadomosc.");
  }
  return { ok: true, messages, conversationId, lastText, attachments };
}
