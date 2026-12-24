// Wspólne typy panelu klienta. Kształty odpowiedzi API czytamy tolerancyjnie —
// pola opcjonalne tam, gdzie starsze wersje API ich nie zwracały.

import type { TAB_IDS } from "./constants";

export type TabId = (typeof TAB_IDS)[number];
export type ReturnNotice = "tokens_success" | "tokens_cancelled";
export type Msg = { ok: boolean; text: string };

// --- AI Chat ---
export type ChatAttachment = { filename: string; mimeType: string; fileSize: number; data: string };
export type ChatMessage = { role: string; content: string; attachments?: ChatAttachment[] };
export type ChatError = { text: string; action?: "ai" };
export type ConversationSummary = {
  id: string;
  title: string;
  _count?: { messages?: number; ChatMessage?: number };
};
// Odpowiedź GET /api/conversations/[id] — nowy kształt (messages/attachments)
// albo surowy Prisma (ChatMessage/Attachment).
export type RawAttachment = { filename: string; mimeType?: string | null; fileSize: number; fileData?: string; data?: string };
export type RawChatMessage = {
  role: string;
  content?: string | null;
  attachments?: RawAttachment[];
  Attachment?: RawAttachment[];
};
export type RawConversation = { messages?: RawChatMessage[]; ChatMessage?: RawChatMessage[] };

// --- Zamówienia ---
export type Order = {
  id: string;
  orderNumber: string;
  status: string;
  quantity?: number | null;
  createdAt: string;
  amount: number;
  currency: string;
  pickupPoint?: string | null;
  fulfillmentStatus?: string | null;
  trackingNumber?: string | null;
};

// --- AI: ustawienia + saldo ---
export type AiMode = "matura" | "raw" | "custom";
export type AiModel = { id: string; label: string; provider: string; note?: string; costMultiplier: number };

// --- Kalkulator ---
export type CalcDevice = {
  deviceId: string;
  firmwareVersion?: string | null;
  requestCount?: number;
  lastSeen?: string | null;
  name?: string | null; // nazwa nadana w panelu
  beta?: boolean; // kanał aktualizacji Beta
  paired?: boolean; // false = znaleziony tylko po licencji (nazwy nie da się ustawić)
};
export type CalcInfo = {
  claimed?: boolean;
  license?: { code?: string } | null;
  device?: CalcDevice | null; // ostatnio używany
  devices?: CalcDevice[]; // wszystkie na koncie
};
export type DeviceSolveItem = {
  id: string;
  mode?: string | null;
  question: string;
  answer?: string | null;
  createdAt: string;
  deviceId?: string;
};
export type CalcItem = { id: string; title: string; content: string };
export type Capture = { filename: string; deviceId: string; timestamp: string; sizeKB: number };
