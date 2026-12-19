import { fetchJson, sendJson } from "./fetchJson";
import { fileToDataUrl } from "./compressImage";
import type { PanelStore } from "./panelStore";
import type { PanelDict } from "./panelDict";
import { chatErrorFrom, errText } from "./errors";
import { AI } from "./aiSettings";
import type { ChatDraft, ChatDraftStore } from "../_components/ChatInput";
import type {
  ChatAttachment,
  ChatError,
  ChatMessage,
  ConversationSummary,
  RawConversation,
} from "./types";

// Logika AI Chat poza komponentem: stan w PanelStore, więc wysyłka/wczytywanie
// rozmowy trwa dalej po przełączeniu zakładki, a odpowiedź trafia do właściwej
// rozmowy po powrocie. Handlery czytają aktualne wartości ze store (bez
// nieaktualnych domknięć).

export const CHAT = {
  messages: "chat.messages",
  sending: "chat.sending",
  error: "chat.error",
  conversations: "chat.conversations",
  currentId: "chat.currentId",
  loadingConvId: "chat.loadingConvId",
  sidebarOpen: "chat.sidebarOpen",
  // Zmiana remountuje ChatInput po przywróceniu szkicu (błąd wysyłki).
  draftEpoch: "chat.draftEpoch",
  draft: "chat.draft",
  // Zmienia się przy każdym przełączeniu rozmowy — odpowiedź z serwera dla
  // poprzedniej rozmowy nie może trafić do aktualnie otwartej.
  epoch: "chat.epoch",
} as const;

export const CONVS_FETCH = "convs";
const SEND = "chat.send";
const LOAD = "chat.load";

const isDesktop = () => typeof window !== "undefined" && !!window.matchMedia?.("(min-width: 768px)").matches;

/** Poniżej md sidebar jest szufladą i domyślnie zamknięty. */
export const initialSidebarOpen = () => isDesktop();

/** Szkic pola czatu poza Reactem (pisanie nie przerenderowuje panelu). */
export function chatDraftStore(store: PanelStore): ChatDraftStore {
  return store.get<ChatDraftStore>("chat.draftStore", () => ({
    get: () => store.get<ChatDraft>(CHAT.draft, () => ({ text: "", files: [] })),
    // Nikt nie subskrybuje szkicu (renderuje go tylko sam ChatInput) — zapis nie przerenderowuje panelu.
    set: (d: ChatDraft) => store.set(CHAT.draft, d),
  }));
}

function closeSidebarOnMobile(store: PanelStore) {
  if (!isDesktop()) store.set(CHAT.sidebarOpen, false);
}

function bumpEpoch(store: PanelStore): number {
  const next = store.get<number>(CHAT.epoch, 0) + 1;
  store.set(CHAT.epoch, next);
  return next;
}

export async function fetchConversations(store: PanelStore, ac: AbortController = store.begin(CONVS_FETCH)): Promise<void> {
  const r = await fetchJson<{ conversations?: ConversationSummary[] }>("/api/conversations", { cache: "no-store", signal: ac.signal });
  // Nowsze odświeżenie listy przerywa starsze — wcześniej odpowiedzi mogły
  // przyjść w odwrotnej kolejności i nadpisać listę starszą wersją.
  if (!store.isCurrent(CONVS_FETCH, ac)) return;
  if (!r.ok) return; // lista historii — błąd nie blokuje samego czatu
  store.end(CONVS_FETCH, ac);
  store.set(CHAT.conversations, Array.isArray(r.data?.conversations) ? r.data.conversations : []);
  store.markFetched(CONVS_FETCH);
}

// Tolerancyjnie: nowy kształt (messages/attachments) i surowy Prisma (ChatMessage/Attachment).
function mapConversation(conv: RawConversation | null | undefined): ChatMessage[] {
  const rawMessages = conv?.messages ?? conv?.ChatMessage ?? [];
  return rawMessages.map((msg) => {
    const atts = msg.attachments ?? msg.Attachment ?? [];
    return {
      role: msg.role,
      content: msg.content ?? "",
      attachments: atts.length
        ? atts.map((att) => ({
            filename: att.filename,
            mimeType: att.mimeType || "",
            fileSize: att.fileSize,
            data: att.fileData ?? att.data ?? "",
          }))
        : undefined,
    };
  });
}

export async function loadConversation(store: PanelStore, t: PanelDict, conversationId: string): Promise<void> {
  if (store.get<boolean>(CHAT.sending)) return;
  const ac = store.begin(LOAD);
  bumpEpoch(store);
  store.set(CHAT.error, null);
  store.set(CHAT.loadingConvId, conversationId);
  const r = await fetchJson<{ conversation?: RawConversation }>(`/api/conversations/${encodeURIComponent(conversationId)}`, {
    cache: "no-store",
    signal: ac.signal,
  });
  if (!store.isCurrent(LOAD, ac)) return; // w międzyczasie kliknięto inną rozmowę
  store.end(LOAD, ac);
  store.set(CHAT.loadingConvId, null);
  if (r.aborted) return;
  if (!r.ok) {
    store.set<ChatError | null>(CHAT.error, { text: errText(t, r, t.convLoadFailed) });
    return;
  }
  store.set(CHAT.currentId, conversationId);
  store.set(CHAT.messages, mapConversation(r.data?.conversation));
  closeSidebarOnMobile(store);
}

// "Nowy chat" = pusta rozmowa lokalnie; serwer tworzy konwersację przy
// pierwszej wiadomości (z tytułem z treści). Bez POST-a nie ma też problemu
// podwójnego kliknięcia i pustych "Nowa konwersacja" na liście.
export function startNewChat(store: PanelStore): void {
  if (store.get<boolean>(CHAT.sending)) return;
  store.begin(LOAD); // przerywa i unieważnia ewentualne wczytywanie w toku
  store.set(CHAT.loadingConvId, null);
  bumpEpoch(store);
  store.set(CHAT.currentId, null);
  store.set<ChatMessage[]>(CHAT.messages, []);
  store.set(CHAT.error, null);
  closeSidebarOnMobile(store);
}

export async function deleteConversation(store: PanelStore, t: PanelDict, conversationId: string): Promise<void> {
  if (store.get<boolean>(CHAT.sending)) return;
  if (!confirm(t.confirmDeleteConversation)) return;
  const r = await fetchJson(`/api/conversations/${encodeURIComponent(conversationId)}`, { method: "DELETE" });
  if (!r.ok) {
    alert(errText(t, r, t.convDeleteFailed));
    return;
  }
  if (store.get<string | null>(CHAT.currentId) === conversationId) startNewChat(store);
  store.set<ConversationSummary[]>(CHAT.conversations, (prev) => prev.filter((c) => c.id !== conversationId));
  void fetchConversations(store);
}

export async function sendChatMessage(store: PanelStore, t: PanelDict, text: string, files: File[]): Promise<void> {
  if (store.get<boolean>(CHAT.sending)) return;
  if (!text.trim() && files.length === 0) return;
  store.set(CHAT.sending, true);
  store.set(CHAT.error, null);

  const epoch = store.get<number>(CHAT.epoch, 0);
  const convIdAtSend = store.get<string | null>(CHAT.currentId, null);
  const prevMessages = store.get<ChatMessage[]>(CHAT.messages, []);
  const ac = store.begin(SEND);
  let shownOptimistic = false;

  // Błąd: treść i zdjęcia wracają do pola (nic nie ginie), a z listy znika
  // niewysłana wiadomość — serwer jej nie zapisał.
  const fail = (err: ChatError) => {
    chatDraftStore(store).set({ text, files });
    store.set<number>(CHAT.draftEpoch, (e) => (e ?? 0) + 1);
    if (store.get<number>(CHAT.epoch, 0) === epoch) {
      if (shownOptimistic) store.set(CHAT.messages, prevMessages);
      store.set<ChatError | null>(CHAT.error, err);
    }
  };

  try {
    let attachments: ChatAttachment[] = [];
    try {
      attachments = await Promise.all(
        files.map(async (file) => ({
          filename: file.name,
          mimeType: file.type,
          fileSize: file.size,
          data: await fileToDataUrl(file),
        }))
      );
    } catch {
      fail({ text: t.chatReadFailed });
      return;
    }

    const newMessage: ChatMessage = {
      role: "user",
      content: text.trim() ? text : t.fileAttached,
      attachments: attachments.length > 0 ? attachments : undefined,
    };
    store.set(CHAT.messages, [...prevMessages, newMessage]);
    shownOptimistic = true;

    // Historia bez base64 starych zdjęć — serwer bierze historię z bazy po
    // conversationId, a stare obrazy tylko pompowały żądanie (413 z nginx).
    const history = prevMessages.map((m) => ({ role: m.role, content: m.content }));
    const r = await sendJson<{ response?: string; conversationId?: string; tokensLeft?: number }>(
      "/api/chat",
      "POST",
      { messages: [...history, newMessage], conversationId: convIdAtSend || undefined },
      { signal: ac.signal }
    );
    if (r.aborted) return;
    const reply = r.ok && typeof r.data?.response === "string" ? r.data.response : null;
    if (reply === null) {
      fail(r.ok ? { text: `${t.serverError(r.status)} ${t.tryAgain}` } : chatErrorFrom(t, r));
      // Przy 504 serwer mógł jednak dokończyć i zapisać rozmowę — odśwież listę.
      void fetchConversations(store);
      return;
    }
    if (typeof r.data?.tokensLeft === "number") store.set(AI.tokenBalance, r.data.tokensLeft);
    if (store.get<number>(CHAT.epoch, 0) !== epoch) {
      // Użytkownik przełączył rozmowę — odpowiedź należy do innej, nie mieszamy.
      void fetchConversations(store);
      return;
    }
    store.set<ChatMessage[]>(CHAT.messages, (cur) => [...cur, { role: "assistant", content: reply }]);
    const newConvId = r.data?.conversationId;
    if (newConvId && !convIdAtSend) store.set(CHAT.currentId, newConvId);
    void fetchConversations(store);
  } finally {
    store.end(SEND, ac);
    store.set(CHAT.sending, false);
  }
}
