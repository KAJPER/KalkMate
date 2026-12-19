"use client";

// Pocztamaster — nieodpowiedziane maile z kontakt@kalkmate.pl jako karty:
// w prawo = wyslij szkic AI, w lewo = pomin, "Zmien" = instrukcja dla AI.
// Logika serwera: src/lib/pocztamaster.ts, API: /api/admin/mailbox/pocztamaster/**.

import { useCallback, useEffect, useRef, useState } from "react";
import AdminShell from "@/components/admin/AdminShell";

interface MailAddress {
  name: string;
  address: string;
}

interface QueueItem {
  uid: number;
  key: string;
  subject: string;
  from: MailAddress | null;
  date: string | null;
  hasCard: boolean;
}

interface OrderContext {
  orderNumber: string;
  status: string;
  fulfillmentStatus: string;
  trackingNumber: string | null;
  createdAt: string;
}

interface CardAi {
  language: string;
  languageName: string;
  translationPl: string;
  summaryPl: string;
  needsReply: boolean;
  noReplyReason: string;
  replyDraft: string;
  replyDraftPl: string;
}

interface Card {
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

type CardState = { status: "loading" } | { status: "ready"; card: Card } | { status: "error"; error: string };

interface Pending {
  type: "send" | "skip";
  item: QueueItem;
  text: string;
  deadline: number;
}

const API = "/api/admin/mailbox/pocztamaster";
const UNDO_MS = 5000;
const SWIPE_PX = 110;
const PREFETCH = 3;

const PAYMENT: Record<string, string> = { pending: "czeka na płatność", paid: "opłacone", cancelled: "anulowane", failed: "płatność nieudana" };
const FULFILL: Record<string, string> = {
  unfulfilled: "nieopracowane",
  in_progress: "w realizacji",
  packing: "pakujemy",
  shipped: "wysłane",
  fulfilled: "dostarczone",
  cancelled: "anulowane",
};

function fmtDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleString("pl-PL", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function fmtAddr(a: MailAddress | null): string {
  if (!a) return "(nieznany nadawca)";
  return a.name ? `${a.name} <${a.address}>` : a.address;
}

function isPlOrEn(lang: string): boolean {
  const l = (lang || "").toLowerCase().slice(0, 2);
  return l === "pl" || l === "en";
}

async function postJson(url: string, body: unknown): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok && data.ok === true, status: res.status, data };
}

function isInteractive(el: EventTarget | null): boolean {
  return el instanceof Element && !!el.closest("textarea, input, button, a, select, [data-nodrag]");
}

export default function PocztamasterPage() {
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [loadingQueue, setLoadingQueue] = useState(true);
  const [queueErr, setQueueErr] = useState("");
  const [provider, setProvider] = useState("");
  const [skippedCount, setSkippedCount] = useState(0);
  const [cards, setCards] = useState<Record<string, CardState>>({});
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [showOriginal, setShowOriginal] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [instruction, setInstruction] = useState("");
  const [regenerating, setRegenerating] = useState(false);
  const [notice, setNotice] = useState<{ text: string; kind: "ok" | "err" } | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [now, setNow] = useState(0);
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [doneCount, setDoneCount] = useState(0);

  const inflight = useRef(new Set<string>());
  const pendingRef = useRef<Pending | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const drag = useRef<{ id: number; startX: number; startY: number } | null>(null);

  const current = queue[0] ?? null;
  const currentState = current ? cards[current.key] : undefined;
  const card = currentState?.status === "ready" ? currentState.card : null;
  const draft = current && card ? (edits[current.key] ?? card.ai.replyDraft) : "";

  // ===== Kolejka =====
  const loadQueue = useCallback(async () => {
    setLoadingQueue(true);
    setQueueErr("");
    try {
      const res = await fetch(API);
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
      const pend = pendingRef.current;
      setQueue((data.items as QueueItem[]).filter((i) => i.key !== pend?.item.key));
      setProvider(data.provider || "");
      setSkippedCount(data.skipped || 0);
    } catch (e) {
      setQueueErr((e as Error).message);
    } finally {
      setLoadingQueue(false);
    }
  }, []);

  useEffect(() => {
    // Pobranie przy wejsciu; setState w .then (react-hooks/set-state-in-effect).
    const t = setTimeout(() => { void loadQueue(); }, 0);
    return () => clearTimeout(t);
  }, [loadQueue]);

  // ===== Karty (AI) =====
  const fetchCard = useCallback(async (item: QueueItem, opts: { regenerate?: boolean; instruction?: string } = {}) => {
    const r = await postJson(`${API}/card`, { uid: item.uid, key: item.key, ...opts });
    if (!r.ok) throw new Error((r.data.error as string) || `HTTP ${r.status}`);
    return r.data.card as Card;
  }, []);

  const ensureCard = useCallback(
    (item: QueueItem) => {
      if (inflight.current.has(item.key)) return;
      inflight.current.add(item.key);
      setCards((c) => (c[item.key]?.status === "ready" ? c : { ...c, [item.key]: { status: "loading" } }));
      fetchCard(item)
        .then((card) => setCards((c) => ({ ...c, [item.key]: { status: "ready", card } })))
        .catch((e: Error) => {
          inflight.current.delete(item.key);
          setCards((c) => ({ ...c, [item.key]: { status: "error", error: e.message } }));
        });
    },
    [fetchCard],
  );

  // Biezaca karta + prefetch kolejnych w tle, zeby swipe byl plynny.
  useEffect(() => {
    // Bledy nie sa ponawiane automatycznie (przycisk "Sprobuj ponownie").
    for (const item of queue.slice(0, PREFETCH)) {
      if (!cards[item.key]) ensureCard(item);
    }
  }, [queue, cards, ensureCard]);

  const retryCurrent = () => {
    if (!current) return;
    inflight.current.delete(current.key);
    ensureCard(current);
  };

  // ===== Wysylka / pominiecie z "Cofnij" =====
  const commit = useCallback(async (p: Pending) => {
    if (p.type === "send") {
      const r = await postJson(`${API}/send`, { uid: p.item.uid, key: p.item.key, text: p.text });
      if (!r.ok) {
        setNotice({ text: `Nie wysłano „${p.item.subject}”: ${(r.data.error as string) || `HTTP ${r.status}`}`, kind: "err" });
        setQueue((q) => [p.item, ...q.filter((i) => i.key !== p.item.key)]);
        return;
      }
      setDoneCount((n) => n + 1);
      setNotice({ text: `Wysłano do ${(r.data.to as string) || "klienta"}.`, kind: "ok" });
    } else {
      const r = await postJson(`${API}/skip`, {
        uid: p.item.uid,
        key: p.item.key,
        subject: p.item.subject,
        fromAddress: p.item.from?.address || "",
      });
      if (!r.ok) {
        setNotice({ text: `Nie udało się pominąć: ${(r.data.error as string) || `HTTP ${r.status}`}`, kind: "err" });
        setQueue((q) => [p.item, ...q.filter((i) => i.key !== p.item.key)]);
        return;
      }
      setDoneCount((n) => n + 1);
    }
  }, []);

  const flushPending = useCallback(() => {
    const p = pendingRef.current;
    if (!p) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    pendingRef.current = null;
    setPending(null);
    void commit(p);
  }, [commit]);

  const act = useCallback(
    (type: "send" | "skip") => {
      if (!current) return;
      if (type === "send") {
        if (!card) return;
        if (!draft.trim()) {
          setNotice({ text: "Szkic odpowiedzi jest pusty — dopisz treść albo pomiń.", kind: "err" });
          return;
        }
      }
      flushPending(); // poprzednia akcja idzie od razu
      const p: Pending = { type, item: current, text: draft, deadline: Date.now() + UNDO_MS };
      pendingRef.current = p;
      setPending(p);
      setNow(Date.now());
      setQueue((q) => q.slice(1));
      setEditOpen(false);
      setInstruction("");
      setShowOriginal(false);
      setNotice(null);
      timerRef.current = setTimeout(flushPending, UNDO_MS);
    },
    [current, card, draft, flushPending],
  );

  const undo = () => {
    const p = pendingRef.current;
    if (!p) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    pendingRef.current = null;
    setPending(null);
    setQueue((q) => [p.item, ...q.filter((i) => i.key !== p.item.key)]);
    if (p.type === "send") setEdits((e) => ({ ...e, [p.item.key]: p.text }));
  };

  // Odliczanie "Cofnij".
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [pending]);

  // Zamkniecie karty z oczekujaca akcja — wyslij ja beaconem (nie przepadnie).
  useEffect(() => {
    const onHide = () => {
      const p = pendingRef.current;
      if (!p) return;
      pendingRef.current = null;
      const url = p.type === "send" ? `${API}/send` : `${API}/skip`;
      const body = p.type === "send"
        ? { uid: p.item.uid, key: p.item.key, text: p.text }
        : { uid: p.item.uid, key: p.item.key, subject: p.item.subject, fromAddress: p.item.from?.address || "" };
      navigator.sendBeacon(url, new Blob([JSON.stringify(body)], { type: "application/json" }));
    };
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      onHide();
    };
  }, []);

  // ===== Zmien (instrukcja dla AI) =====
  const regenerate = async (withInstruction: boolean) => {
    if (!current) return;
    const text = instruction.trim();
    if (withInstruction && !text) return;
    setRegenerating(true);
    setNotice(null);
    try {
      const newCard = await fetchCard(current, withInstruction ? { instruction: text } : { regenerate: true });
      setCards((c) => ({ ...c, [current.key]: { status: "ready", card: newCard } }));
      setEdits((e) => {
        const n = { ...e };
        delete n[current.key];
        return n;
      });
      setEditOpen(false);
      setInstruction("");
    } catch (e) {
      setNotice({ text: `AI: ${(e as Error).message}`, kind: "err" });
    } finally {
      setRegenerating(false);
    }
  };

  // ===== Klawiatura =====
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const el = document.activeElement;
      if (el instanceof Element && el.closest("textarea, input, select, [contenteditable]")) return;
      if (e.key === "ArrowRight") { e.preventDefault(); act("send"); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); act("skip"); }
      else if (e.key === "e" || e.key === "E") { e.preventDefault(); setEditOpen(true); }
      else if ((e.key === "z" || e.key === "Z") && pendingRef.current) { e.preventDefault(); undo(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ===== Przeciaganie =====
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || isInteractive(e.target) || regenerating) return;
    drag.current = { id: e.pointerId, startX: e.clientX, startY: e.clientY };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!dragging) {
      if (Math.abs(dx) < 8) return;
      if (Math.abs(dy) > Math.abs(dx)) { drag.current = null; return; } // przewijanie w pionie
      setDragging(true);
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    setDragX(dx);
  };
  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.id !== e.pointerId || !dragging) return;
    setDragging(false);
    const dx = dragX;
    setDragX(0);
    if (dx > SWIPE_PX) act("send");
    else if (dx < -SWIPE_PX) act("skip");
  };

  const sendReady = !!card && !!draft.trim() && !regenerating;
  const pendingLeft = pending ? Math.max(0, Math.ceil((pending.deadline - now) / 1000)) : 0;
  const sendOpacity = Math.min(1, Math.max(0, dragX / SWIPE_PX));
  const skipOpacity = Math.min(1, Math.max(0, -dragX / SWIPE_PX));
  const translated = card && !isPlOrEn(card.ai.language) && card.ai.translationPl.trim();
  const draftEdited = !!current && edits[current.key] !== undefined && card && edits[current.key] !== card.ai.replyDraft;

  return (
    <AdminShell>
      <div className="mb-4 flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-[#E0E0E0] mb-1">Pocztamaster</h1>
          <p className="text-sm text-[#E0E0E0]/60">
            Nieodpowiedziane maile z kontakt@kalkmate.pl · {loadingQueue ? "…" : `${queue.length} do przejrzenia`}
            {doneCount > 0 && ` · załatwione w tej sesji: ${doneCount}`}
            {skippedCount > 0 && ` · pominięte wcześniej: ${skippedCount}`}
          </p>
          {provider && <p className="text-xs text-[#E0E0E0]/40 mt-0.5">AI: {provider}</p>}
        </div>
        <button
          onClick={() => void loadQueue()}
          className="px-3 py-2 rounded-lg text-xs font-medium bg-[#313338] hover:bg-[#3F4147] text-[#3B82F6] transition-colors"
        >
          Odśwież
        </button>
      </div>

      {notice && (
        <div className={`mb-3 rounded-lg px-3 py-2 text-sm ${notice.kind === "ok" ? "bg-emerald-500/10 text-emerald-300" : "bg-red-500/10 text-red-300"}`}>
          {notice.text}
        </div>
      )}

      {loadingQueue && !queue.length ? (
        <p className="text-sm text-[#E0E0E0]/50">Ładowanie skrzynki…</p>
      ) : queueErr ? (
        <p className="text-sm text-red-400">{queueErr}</p>
      ) : !current ? (
        <div className="max-w-2xl mx-auto bg-[#313338] rounded-2xl border border-[#3F4147] p-8 text-center">
          <p className="text-3xl mb-2">✓</p>
          <p className="text-[#E0E0E0] font-medium">Wszystko załatwione</p>
          <p className="text-sm text-[#E0E0E0]/50 mt-1">Brak nieodpowiedzianych maili do przejrzenia.</p>
        </div>
      ) : (
        <div className="max-w-2xl mx-auto -mx-3 sm:mx-auto">
          <div
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            style={{
              transform: `translateX(${dragX}px) rotate(${dragX / 22}deg)`,
              transition: dragging ? "none" : "transform 0.2s ease",
              touchAction: "pan-y",
            }}
            className="relative bg-[#313338] rounded-2xl border border-[#3F4147] overflow-hidden select-none sm:select-auto"
          >
            {/* Etykiety przy przeciaganiu */}
            <div
              className="pointer-events-none absolute top-4 left-4 z-10 rounded-lg border-2 border-emerald-400 px-3 py-1 text-lg font-bold text-emerald-400 rotate-[-12deg]"
              style={{ opacity: sendOpacity }}
            >
              WYŚLIJ
            </div>
            <div
              className="pointer-events-none absolute top-4 right-4 z-10 rounded-lg border-2 border-red-400 px-3 py-1 text-lg font-bold text-red-400 rotate-[12deg]"
              style={{ opacity: skipOpacity }}
            >
              POMIŃ
            </div>

            {/* Naglowek */}
            <div className="p-4 border-b border-[#3F4147] cursor-grab active:cursor-grabbing">
              <div className="flex items-start justify-between gap-3">
                <p className="text-base font-semibold text-[#E0E0E0] break-words min-w-0">{current.subject}</p>
                <span className="flex-shrink-0 text-xs text-[#E0E0E0]/40">{queue.length} w kolejce</span>
              </div>
              <p className="text-sm text-[#E0E0E0]/70 break-all mt-1">{fmtAddr(card?.from ?? current.from)}</p>
              {card?.replyTo && card.replyTo.address !== card.from?.address && (
                <p className="text-xs text-[#E0E0E0]/50 break-all">Odpowiedź pójdzie do: {card.replyTo.address}</p>
              )}
              <p className="text-xs text-[#E0E0E0]/40 mt-0.5">{fmtDate(card?.date ?? current.date)}</p>
            </div>

            {!card ? (
              <div className="p-6">
                {currentState?.status === "error" ? (
                  <div className="text-sm">
                    <p className="text-red-400 mb-3">AI nie przygotowało karty: {currentState.error}</p>
                    <button onClick={retryCurrent} className="px-3 py-2 rounded-lg bg-[#3B82F6] text-white text-sm">
                      Spróbuj ponownie
                    </button>
                  </div>
                ) : (
                  <p className="text-sm text-[#E0E0E0]/50 animate-pulse">AI czyta maila i przygotowuje odpowiedź…</p>
                )}
              </div>
            ) : (
              <div className="p-4 space-y-4">
                {!card.ai.needsReply && (
                  <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-sm text-amber-200">
                    Wygląda na spam / automat — raczej pomiń.{card.ai.noReplyReason && ` ${card.ai.noReplyReason}`}
                  </div>
                )}

                <div>
                  <p className="text-xs uppercase tracking-wide text-[#E0E0E0]/40 mb-1">
                    O co chodzi · język: {card.ai.languageName || card.ai.language}
                  </p>
                  <p className="text-sm text-[#E0E0E0]">{card.ai.summaryPl}</p>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <p className="text-xs uppercase tracking-wide text-[#E0E0E0]/40">
                      {translated && !showOriginal ? "Treść (tłumaczenie na polski)" : "Treść maila"}
                    </p>
                    {translated && (
                      <button onClick={() => setShowOriginal((v) => !v)} className="text-xs text-[#3B82F6]">
                        {showOriginal ? "Pokaż tłumaczenie" : "Pokaż oryginał"}
                      </button>
                    )}
                  </div>
                  <div data-nodrag className="max-h-64 overflow-y-auto rounded-lg bg-[#2B2D31] p-3 text-sm text-[#E0E0E0]/85 whitespace-pre-wrap break-words select-text">
                    {translated && !showOriginal ? card.ai.translationPl : card.bodyText}
                  </div>
                </div>

                <div>
                  <p className="text-xs uppercase tracking-wide text-[#E0E0E0]/40 mb-1">Zamówienia klienta</p>
                  {card.orders.length ? (
                    <ul className="space-y-1">
                      {card.orders.map((o) => (
                        <li key={o.orderNumber} className="text-sm text-[#E0E0E0]/80 break-words">
                          <span className="font-mono">{o.orderNumber}</span> · {o.createdAt.slice(0, 10)} · {PAYMENT[o.status] || o.status} ·{" "}
                          {FULFILL[o.fulfillmentStatus] || o.fulfillmentStatus}
                          {o.trackingNumber && <span className="font-mono text-[#E0E0E0]/50"> · {o.trackingNumber}</span>}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-[#E0E0E0]/50">Brak zamówień na ten adres.</p>
                  )}
                </div>

                <div>
                  <p className="text-xs uppercase tracking-wide text-[#E0E0E0]/40 mb-1">
                    Odpowiedź ({card.ai.languageName || card.ai.language}) — możesz poprawić
                  </p>
                  <textarea
                    value={draft}
                    onChange={(e) => setEdits((ed) => ({ ...ed, [current.key]: e.target.value }))}
                    rows={10}
                    className="w-full rounded-lg bg-[#2B2D31] border border-[#3F4147] p-3 text-sm text-[#E0E0E0] focus:outline-none focus:border-[#3B82F6]"
                  />
                  {!isPlOrEn(card.ai.language) && card.ai.replyDraftPl.trim() && (
                    <div className="mt-2">
                      <p className="text-xs uppercase tracking-wide text-[#E0E0E0]/40 mb-1">
                        Po polsku{draftEdited ? " (tłumaczenie szkicu AI, bez Twoich zmian)" : ""}
                      </p>
                      <div data-nodrag className="max-h-56 overflow-y-auto rounded-lg bg-[#2B2D31]/60 p-3 text-sm text-[#E0E0E0]/70 whitespace-pre-wrap break-words select-text">
                        {card.ai.replyDraftPl}
                      </div>
                    </div>
                  )}
                </div>

                {editOpen && (
                  <div className="rounded-lg border border-[#3B82F6]/40 bg-[#3B82F6]/5 p-3">
                    <p className="text-sm text-[#E0E0E0] mb-2">Co zmienić? (po polsku — AI przepisze odpowiedź w języku klienta)</p>
                    <textarea
                      autoFocus
                      value={instruction}
                      onChange={(e) => setInstruction(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void regenerate(true); }
                        if (e.key === "Escape") setEditOpen(false);
                      }}
                      rows={3}
                      placeholder="np. napisz, że wysyłamy jutro i dodaj numer przesyłki; krócej; bez przeprosin"
                      className="w-full rounded-lg bg-[#2B2D31] border border-[#3F4147] p-3 text-sm text-[#E0E0E0] focus:outline-none focus:border-[#3B82F6]"
                    />
                    <div className="flex flex-wrap gap-2 mt-2">
                      <button
                        onClick={() => void regenerate(true)}
                        disabled={regenerating || !instruction.trim()}
                        className="px-3 py-2 rounded-lg bg-[#3B82F6] hover:bg-[#2f6fd6] disabled:opacity-50 text-white text-sm"
                      >
                        {regenerating ? "AI pisze…" : "Nowy szkic"}
                      </button>
                      <button
                        onClick={() => void regenerate(false)}
                        disabled={regenerating}
                        className="px-3 py-2 rounded-lg bg-[#2B2D31] hover:bg-[#3F4147] disabled:opacity-50 text-[#E0E0E0]/80 text-sm"
                      >
                        Wygeneruj od nowa
                      </button>
                      <button onClick={() => setEditOpen(false)} className="px-3 py-2 rounded-lg text-[#E0E0E0]/60 text-sm">
                        Anuluj
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Przyciski */}
          <div className="grid grid-cols-3 gap-2 mt-3 px-3 sm:px-0">
            <button
              onClick={() => act("skip")}
              className="py-3 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-red-300 font-medium text-sm"
            >
              ← Pomiń
            </button>
            <button
              onClick={() => setEditOpen((v) => !v)}
              disabled={!card || regenerating}
              className="py-3 rounded-xl bg-[#313338] hover:bg-[#3F4147] disabled:opacity-40 text-[#E0E0E0] font-medium text-sm"
            >
              ✎ Zmień
            </button>
            <button
              onClick={() => act("send")}
              disabled={!sendReady}
              className="py-3 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 disabled:opacity-40 text-emerald-300 font-medium text-sm"
            >
              Wyślij →
            </button>
          </div>
          <p className="hidden sm:block text-center text-xs text-[#E0E0E0]/30 mt-2">
            Klawiatura: ← pomiń · → wyślij · E zmień · Z cofnij
          </p>
        </div>
      )}

      {pending && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-md rounded-xl bg-[#1E1F22] border border-[#3F4147] shadow-xl px-4 py-3 flex items-center justify-between gap-3">
          <p className="text-sm text-[#E0E0E0] min-w-0 truncate">
            {pending.type === "send" ? "Wysyłam" : "Pomijam"} „{pending.item.subject}” za {pendingLeft} s
          </p>
          <button onClick={undo} className="flex-shrink-0 px-3 py-1.5 rounded-lg bg-[#3B82F6] text-white text-sm font-medium">
            Cofnij
          </button>
        </div>
      )}
    </AdminShell>
  );
}
