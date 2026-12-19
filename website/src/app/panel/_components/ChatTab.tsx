"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { usePanel, usePanelState } from "../_lib/panelStore";
import {
  CHAT,
  CONVS_FETCH,
  chatDraftStore,
  deleteConversation,
  fetchConversations,
  initialSidebarOpen,
  loadConversation,
  sendChatMessage,
  startNewChat,
} from "../_lib/chat";
import { copyToClipboard } from "../_lib/errors";
import type { ChatError, ChatMessage, ConversationSummary } from "../_lib/types";
import ChatInput, { type ChatInputLabels } from "./ChatInput";

// react-markdown + remark/rehype + KaTeX (JS i CSS) to najcięższa część panelu —
// ładujemy je dopiero, gdy w zakładce czatu pojawi się odpowiedź AI.
const MessageRenderer = dynamic(() => import("@/components/MessageRenderer"), {
  ssr: false,
  loading: () => <div className="h-4 w-24 bg-[#F2EDE3]/10 animate-pulse" />,
});

const NO_MESSAGES: ChatMessage[] = [];
const NO_CONVERSATIONS: ConversationSummary[] = [];

// Zakładka "AI Chat": historia rozmów (szuflada na telefonie) + rozmowa + pole wpisywania.
export default function ChatTab() {
  const { store, t } = usePanel();
  const [messages] = usePanelState<ChatMessage[]>(CHAT.messages, NO_MESSAGES);
  const [isSending] = usePanelState(CHAT.sending, false);
  const [currentConversationId] = usePanelState<string | null>(CHAT.currentId, null);
  const [chatError, setChatError] = usePanelState<ChatError | null>(CHAT.error, null);
  const [draftEpoch] = usePanelState(CHAT.draftEpoch, 0);
  const [isSidebarOpen, setIsSidebarOpen] = usePanelState(CHAT.sidebarOpen, initialSidebarOpen);
  const messagesBoxRef = useRef<HTMLDivElement>(null);

  // Lista historii: przy wejściu w zakładkę, jeśli starsza niż FRESH_MS.
  useEffect(() => {
    if (store.isFresh(CONVS_FETCH)) return;
    const ac = store.begin(CONVS_FETCH);
    void fetchConversations(store, ac);
    return () => ac.abort();
  }, [store]);

  // Przewijamy tylko kontener wiadomości (nie całą stronę).
  useEffect(() => {
    const el = messagesBoxRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages, isSending]);

  // Stabilne referencje dla memo(ChatInput) — zakładka może się przerenderować,
  // pole tekstowe nie.
  const draft = useMemo(() => chatDraftStore(store), [store]);
  const onSend = useMemo(
    () => (text: string, files: File[]) => void sendChatMessage(store, t, text, files),
    [store, t]
  );
  const chatInputLabels = useMemo<ChatInputLabels>(
    () => ({
      placeholder: t.chatPlaceholder,
      attach: t.attachFile,
      send: t.send,
      remove: t.removeFile,
      processing: t.imgProcessing,
      tooMany: t.imgTooMany,
      onlyImages: t.chatOnlyImages,
      decodeFailed: t.imgDecodeFailed,
      tooLarge: t.imgTooLarge,
    }),
    [t]
  );

  return (
    <div className="km-panel-fade relative bg-[#0E0E0E] border border-[rgba(242,237,227,0.10)] overflow-hidden flex h-[calc(100dvh-5rem)] md:h-[calc(100dvh-8rem)] min-h-[420px] max-h-[900px]">
      {/* Telefon: tło pod otwartą szufladą historii */}
      {isSidebarOpen && (
        <div
          className="md:hidden absolute inset-0 z-20 bg-black/60"
          onClick={() => setIsSidebarOpen(false)}
          aria-hidden="true"
        />
      )}
      <ChatSidebar open={isSidebarOpen} isSending={isSending} currentConversationId={currentConversationId} onClose={() => setIsSidebarOpen(false)} />

      {/* Main chat area */}
      <div className="flex-1 min-w-0 flex flex-col">
      {/* Chat header */}
      <div className="px-3 py-3 md:p-6 border-b border-[rgba(242,237,227,0.10)]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 md:gap-3 min-w-0">
            <button
              onClick={() => setIsSidebarOpen((v) => !v)}
              className="p-2 shrink-0 hover:bg-[#141414]/50 transition-colors"
              title={isSidebarOpen ? t.hideHistory : t.showHistory}
              aria-label={isSidebarOpen ? t.hideHistory : t.showHistory}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="3" y1="12" x2="21" y2="12"/>
                <line x1="3" y1="6" x2="21" y2="6"/>
                <line x1="3" y1="18" x2="21" y2="18"/>
              </svg>
            </button>
            <div className="hidden md:flex w-12 h-12 shrink-0 items-center justify-center">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
            </div>
            <div className="min-w-0">
              <h2 className="text-base md:text-xl font-bold text-[#F2EDE3] truncate">{t.chatTitle}</h2>
              <p className="hidden sm:block text-sm text-[#F2EDE3]/60">
                {t.chatSubtitle}
              </p>
            </div>
          </div>
          {(currentConversationId || messages.length > 0) && (
            <button
              onClick={() => startNewChat(store)}
              disabled={isSending}
              className="shrink-0 px-3 md:px-4 py-2 bg-[#D8FF3D] text-[#0B0B0B] hover:opacity-80 transition-opacity text-sm font-medium disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {t.newChat}
            </button>
          )}
        </div>
      </div>

      {/* Messages */}
      <div ref={messagesBoxRef} className="flex-1 overflow-y-auto p-3 md:p-6 space-y-4 bg-[#141414]">
        {messages.length === 0 && <ChatWelcome />}
        <ChatMessageList messages={messages} />
        {isSending && (
          <div className="flex justify-start">
            <div className="bg-[#0E0E0E] border border-[rgba(242,237,227,0.10)]  px-6 py-4">
              <div className="flex items-center gap-2">
                <div className="flex gap-1">
                  <div className="w-2 h-2 bg-[#D8FF3D] rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
                  <div className="w-2 h-2 bg-[#D8FF3D] rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
                  <div className="w-2 h-2 bg-[#D8FF3D] rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
                </div>
                <span className="text-sm text-[#F2EDE3]/60">{t.thinking}</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Błąd wysyłki / wczytywania — treść wiadomości wróciła do pola */}
      {chatError && <ChatErrorBar error={chatError} onDismiss={() => setChatError(null)} />}

      {/* Input — własny stan (memo), zakładka dostaje tekst dopiero przy wysyłce */}
      <ChatInput
        key={draftEpoch}
        draft={draft}
        disabled={isSending}
        labels={chatInputLabels}
        onSend={onSend}
      />
      </div>
    </div>
  );
}

// Sidebar with conversations — poniżej md szuflada nad czatem
function ChatSidebar({
  open,
  isSending,
  currentConversationId,
  onClose,
}: {
  open: boolean;
  isSending: boolean;
  currentConversationId: string | null;
  onClose: () => void;
}) {
  const { store, t } = usePanel();
  const [conversations] = usePanelState<ConversationSummary[]>(CHAT.conversations, NO_CONVERSATIONS);
  const [loadingConvId] = usePanelState<string | null>(CHAT.loadingConvId, null);

  return (
    <div
      className={`absolute md:relative inset-y-0 left-0 z-30 md:z-auto w-64 max-w-[85%] shrink-0 bg-[#0E0E0E] border-r border-[rgba(242,237,227,0.10)] flex flex-col overflow-hidden transition-[transform,width,visibility] duration-200 ${
        open
          ? "translate-x-0 md:w-64"
          : "-translate-x-full invisible md:visible md:translate-x-0 md:w-0 md:border-r-0"
      }`}
    >
      {/* Sidebar header */}
      <div className="p-4 border-b border-[rgba(242,237,227,0.10)] flex items-center justify-between">
        <h3 className="font-semibold text-[#F2EDE3] text-sm">{t.chatHistories}</h3>
        <div className="flex items-center gap-1">
          <button
            onClick={() => startNewChat(store)}
            disabled={isSending}
            className="p-1.5  bg-[#D8FF3D] text-[#0B0B0B] hover:opacity-80 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
            title={t.newConversation}
            aria-label={t.newConversation}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="5" x2="12" y2="19"/>
              <line x1="5" y1="12" x2="19" y2="12"/>
            </svg>
          </button>
          <button
            onClick={onClose}
            className="md:hidden p-1.5 text-[#F2EDE3]/60 hover:text-[#F2EDE3]"
            title={t.hideHistory}
            aria-label={t.hideHistory}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18"/>
              <line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>
      </div>

      {/* Conversations list — zablokowana w trakcie wysyłania, żeby odpowiedź nie trafiła do innej rozmowy */}
      <div
        className={`flex-1 overflow-y-auto p-2 space-y-1 ${isSending ? "opacity-50 pointer-events-none" : ""}`}
        aria-busy={isSending}
      >
        {conversations.map((conv) => (
          <div
            key={conv.id}
            className={`group relative p-3  cursor-pointer transition-colors ${
              currentConversationId === conv.id
                ? 'bg-[#D8FF3D]/10'
                : 'hover:bg-[#141414]'
            }`}
            onClick={() => void loadConversation(store, t, conv.id)}
          >
            <p className="text-sm font-medium text-[#F2EDE3] truncate pr-6">
              {conv.title}
            </p>
            <p className="text-xs text-[#F2EDE3]/60 mt-1">
              {loadingConvId === conv.id
                ? t.loading
                : t.messagesCount(conv._count?.messages ?? conv._count?.ChatMessage ?? 0)}
            </p>
            <button
              onClick={(e) => {
                e.stopPropagation();
                void deleteConversation(store, t, conv.id);
              }}
              className="absolute top-2 right-2 p-1 rounded bg-red-500/10 hover:bg-red-500/20 opacity-100 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 transition-opacity"
              title={t.deleteTitle}
              aria-label={t.deleteTitle}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-red-600 dark:text-red-400">
                <polyline points="3 6 5 6 21 6"/>
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
              </svg>
            </button>
          </div>
        ))}
        {conversations.length === 0 && (
          <div className="text-center py-8">
            <p className="text-xs text-[#F2EDE3]/60">
              {t.noConversations}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function ChatWelcome() {
  const { t } = usePanel();
  const subjects = [
    { icon: "📐", name: t.subjMath, level: t.subjMathLevel },
    { icon: "⚡", name: t.subjPhysics, level: t.subjExtended },
    { icon: "🧪", name: t.subjChemistry, level: t.subjExtended },
    { icon: "🧬", name: t.subjBiology, level: t.subjExtended },
  ];
  return (
    <div className="flex flex-col items-center justify-center min-h-full py-4 text-center">
      <div className="w-16 h-16 md:w-20 md:h-20 mb-4  bg-[#0E0E0E] flex items-center justify-center">
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-[#D8FF3D]">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
      </div>
      <h3 className="text-lg font-bold text-[#F2EDE3] mb-2">
        {t.chatStart}
      </h3>
      <p className="text-sm text-[#F2EDE3]/60 max-w-md mb-4">
        {t.chatStartDesc}
      </p>
      <div className="grid grid-cols-2 gap-3 max-w-lg">
        {subjects.map((s) => (
          <div key={s.icon} className="bg-[#0E0E0E] p-3  border border-[rgba(242,237,227,0.15)]">
            <div className="text-2xl mb-1">{s.icon}</div>
            <p className="text-xs font-semibold text-[#F2EDE3]">{s.name}</p>
            <p className="text-xs text-[#F2EDE3]/60">{s.level}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

// Lista wiadomości — memo: odświeżenie listy rozmów czy otwarcie szuflady nie
// przerenderowuje markdown+KaTeX wszystkich odpowiedzi.
const ChatMessageList = memo(function ChatMessageList({ messages }: { messages: ChatMessage[] }) {
  const { t } = usePanel();
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (copyTimer.current) clearTimeout(copyTimer.current);
  }, []);

  const copy = async (text: string, idx: number) => {
    await copyToClipboard(text);
    setCopiedIdx(idx);
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopiedIdx((cur) => (cur === idx ? null : cur)), 1600);
  };

  return (
    <>
      {messages.map((msg, i) => (
        <div
          key={i}
          className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"} group`}
        >
          <div
            className={`max-w-[92%] md:max-w-[85%] min-w-0 flex flex-col ${msg.role === "user" ? "items-end" : "items-start"}`}
          >
          <div
            className={`w-full px-3 py-2.5 md:px-5 md:py-3.5 ${
              msg.role === "user"
                ? "bg-[#D8FF3D] text-[#0B0B0B] border border-[#D8FF3D]"
                : "bg-[#0E0E0E] text-[#F2EDE3] border border-[rgba(242,237,227,0.10)] overflow-x-auto"
            }`}
          >
            {msg.role === "user" ? (
              <>
                {msg.content && <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">{msg.content}</p>}
                {msg.attachments && msg.attachments.length > 0 && (
                  <div className="mt-2 space-y-2">
                    {msg.attachments.map((att, j) => (
                      <div key={j}>
                        {att.mimeType.startsWith("image/") && att.data ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={att.data.startsWith("data:") ? att.data : `data:${att.mimeType};base64,${att.data}`}
                            alt={att.filename}
                            loading="lazy"
                            decoding="async"
                            className="max-w-full sm:max-w-sm"
                          />
                        ) : (
                          <div className="flex items-center gap-2 bg-white/20 px-3 py-2 rounded">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/>
                              <polyline points="13 2 13 9 20 9"/>
                            </svg>
                            <span className="text-xs">{att.filename}</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <MessageRenderer content={msg.content} isUser={false} />
            )}
          </div>
          {msg.role === "assistant" && msg.content && (
            <button
              onClick={() => void copy(msg.content, i)}
              className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 km-mono-eyebrow border border-[rgba(242,237,227,0.15)] text-[#F2EDE3]/55 hover:text-[#D8FF3D] hover:border-[#D8FF3D] transition-colors"
              title={t.copyAnswer}
            >
              {copiedIdx === i ? (
                <>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  {t.copied}
                </>
              ) : (
                <>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                  </svg>
                  {t.copy}
                </>
              )}
            </button>
          )}
          </div>
        </div>
      ))}
    </>
  );
});

function ChatErrorBar({ error, onDismiss }: { error: ChatError; onDismiss: () => void }) {
  const { t, navigate } = usePanel();
  return (
    <div role="alert" className="border-t border-[#FF4D2E]/30 bg-[#FF4D2E]/[0.06] px-3 md:px-6 py-3 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm text-[#FF4D2E]">{error.text}</p>
        {error.action && (
          <button
            onClick={() => navigate("ai")}
            className="mt-1.5 km-mono-eyebrow text-[#D8FF3D] hover:underline"
          >
            {t.goBuyTokens}
          </button>
        )}
      </div>
      <button
        onClick={onDismiss}
        className="km-mono-eyebrow text-[#F2EDE3]/60 hover:text-[#F2EDE3] shrink-0 p-1"
        title={t.dismiss}
        aria-label={t.dismiss}
      >
        ×
      </button>
    </div>
  );
}
