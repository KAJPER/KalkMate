"use client";

// Odbior prowizji: wymiana na tokeny albo zlecenie przelewu
// (POST /api/user/affiliate/redeem).

import { useRef, useState } from "react";
import { sendJson } from "../../_lib/fetchJson";
import type { AffiliateData } from "./types";
import type { Dict } from "./dict";
import { apiErrorText } from "./apiError";
import { normalizeIban, parseZl, type Formatters } from "./format";
import { BTN_GHOST, BTN_PRIMARY, CARD, EYEBROW, INPUT } from "./ui";

type Busy = "tokens" | "cash" | null;
type Msg = { ok: boolean; text: string };

export function RedeemCard({ data, t, fmt, reload }: { data: AffiliateData; t: Dict; fmt: Formatters; reload: () => Promise<boolean> }) {
  const cfg = data.config;
  const b = data.balance;

  // null = pole nietkniete: pokazujemy cale dostepne saldo (aktualizuje sie
  // razem z danymi, bez kopiowania go do stanu w efekcie).
  const [amountInput, setAmountInput] = useState<string | null>(null);
  const [cashOpen, setCashOpen] = useState(false);
  const [iban, setIban] = useState("");
  const [ibanTouched, setIbanTouched] = useState(false);
  const [holder, setHolder] = useState("");
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState<Busy>(null);
  const [msg, setMsg] = useState<Msg | null>(null);
  // Blokada podwojnego wyslania (stan `busy` odswieza sie dopiero po renderze).
  const inFlight = useRef(false);

  const amount = amountInput ?? fmt.zlInput(b.availableCents);
  const cents = parseZl(amount);
  const amountValid = Number.isFinite(cents) && cents > 0;
  const overBalance = amountValid && cents > b.availableCents;
  const cashPending = data.payouts.some((p) => p.kind === "cash" && p.status === "requested");
  const ibanOk = normalizeIban(iban) !== null;
  const ibanError = ibanTouched && iban.trim() !== "" && !ibanOk;
  const canTokens = amountValid && !overBalance && cents >= cfg.minTokenCents && busy === null;
  const canCashOpen = b.availableCents >= cfg.minCashCents && !cashPending;
  const canCashSubmit = amountValid && !overBalance && cents >= cfg.minCashCents && adult && ibanOk && holder.trim().length >= 3 && busy === null;

  // Wspolny przebieg obu rodzajow: blokada, wywolanie API, komunikat, odswiezenie.
  async function submit(kind: "tokens" | "cash", body: Record<string, unknown>, onOk: (tokens: number) => Msg) {
    inFlight.current = true;
    setBusy(kind);
    setMsg(null);
    try {
      const r = await sendJson("/api/user/affiliate/redeem", "POST", { kind, amountCents: cents, ...body });
      if (r.ok) {
        setMsg(onOk(Number(r.data?.tokens) || 0));
        setAmountInput(null);
        if (kind === "cash") {
          setCashOpen(false);
          setIban("");
          setIbanTouched(false);
          setHolder("");
          setAdult(false);
        }
        await reload();
      } else {
        setMsg({ ok: false, text: apiErrorText(t, r) });
      }
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  }

  function redeemTokens() {
    if (inFlight.current || !canTokens) return;
    const tokens = cents * cfg.tokensPerGrosz;
    if (!window.confirm(t.confirmTokens(fmt.money(cents), fmt.compact(tokens)))) return;
    void submit("tokens", {}, (granted) => ({ ok: true, text: t.tokensDone(fmt.compact(granted || tokens)) }));
  }

  function redeemCash() {
    if (inFlight.current || !canCashSubmit) return;
    void submit("cash", { iban, holder, adult }, () => ({ ok: true, text: t.cashDone }));
  }

  return (
    <div className={CARD}>
      <div className={`${EYEBROW} mb-4`}>{t.redeemTitle}</div>
      {b.availableCents < 0 && (
        <div role="status" className="mb-4 border border-[#FFB800]/40 bg-[#FFB800]/[0.06] p-3 text-sm text-[#FFB800]">
          {t.negative}
        </div>
      )}
      <label className="block km-mono-eyebrow text-[#F2EDE3]/45 mb-2" htmlFor="aff-amount">
        {t.amountLabel}
      </label>
      <input
        id="aff-amount"
        type="text"
        inputMode="decimal"
        value={amount}
        onChange={(e) => {
          setAmountInput(e.target.value);
          setMsg(null);
        }}
        placeholder="0"
        autoComplete="off"
        className={`${INPUT} font-mono max-w-[220px]`}
      />
      {overBalance && <div className="text-xs mt-2 text-[#FF4D2E]">{t.tooMuch}</div>}

      <div className="grid md:grid-cols-2 gap-4 mt-5">
        {/* Tokeny */}
        <div className="border border-[rgba(242,237,227,0.10)] p-4 flex flex-col">
          <div className="km-display text-[22px] leading-tight text-[#F2EDE3]">
            {amountValid ? t.tokensPreview(fmt.compact(cents * cfg.tokensPerGrosz)) : t.tokensPreview("—")}
          </div>
          <p className="text-xs text-[#F2EDE3]/50 mt-2 leading-relaxed flex-1">{t.tokensBonus}</p>
          <p className="text-[11px] text-[#F2EDE3]/35 mt-2">{t.minTokens(fmt.money(cfg.minTokenCents))}</p>
          <button onClick={redeemTokens} disabled={!canTokens} className={`${BTN_PRIMARY} mt-3 self-start`}>
            {busy === "tokens" ? t.sending : t.toTokens}
          </button>
        </div>

        {/* Przelew */}
        <div className="border border-[rgba(242,237,227,0.10)] p-4 flex flex-col">
          <div className="km-display text-[22px] leading-tight text-[#F2EDE3]">{t.toCash}</div>
          <p className="text-xs text-[#F2EDE3]/50 mt-2 leading-relaxed flex-1">{t.cashAdultOnly}</p>
          <p className="text-[11px] text-[#F2EDE3]/35 mt-2">{t.minCash(fmt.money(cfg.minCashCents))}</p>
          {cashPending && <p className="text-xs text-[#FFB800] mt-2">{t.cashPending}</p>}
          {!cashOpen && (
            <button
              onClick={() => {
                setCashOpen(true);
                setMsg(null);
              }}
              disabled={!canCashOpen || busy !== null}
              className={`${BTN_GHOST} mt-3 self-start`}
            >
              {t.toCash}
            </button>
          )}
        </div>
      </div>

      {cashOpen && (
        <div className="mt-4 border border-[#D8FF3D]/30 bg-[#D8FF3D]/[0.03] p-4">
          <div className="space-y-2">
            <input
              type="text"
              value={iban}
              onChange={(e) => setIban(e.target.value.toUpperCase())}
              onBlur={() => setIbanTouched(true)}
              placeholder={t.ibanLabel}
              aria-label={t.ibanLabel}
              aria-invalid={ibanError}
              autoComplete="off"
              spellCheck={false}
              className={`${INPUT} font-mono`}
            />
            {ibanError && (
              <div role="alert" className="text-xs text-[#FF4D2E]">
                {t.err.iban}
              </div>
            )}
            <input
              type="text"
              value={holder}
              onChange={(e) => setHolder(e.target.value)}
              placeholder={t.holderLabel}
              aria-label={t.holderLabel}
              autoComplete="name"
              maxLength={120}
              className={INPUT}
            />
          </div>
          <label className="flex items-center gap-2.5 mt-3 text-sm text-[#F2EDE3]/80 cursor-pointer select-none">
            <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} className="accent-[#D8FF3D] w-4 h-4" />
            {t.adultLabel}
          </label>
          <p className="text-xs text-[#F2EDE3]/45 mt-3">{t.cashNote}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button onClick={redeemCash} disabled={!canCashSubmit} className={BTN_PRIMARY}>
              {busy === "cash" ? t.sending : t.cashSubmit}
            </button>
            <button onClick={() => setCashOpen(false)} disabled={busy !== null} className={BTN_GHOST}>
              {t.cancel}
            </button>
          </div>
        </div>
      )}

      {msg && (
        <div role={msg.ok ? "status" : "alert"} className={`text-sm mt-4 ${msg.ok ? "text-[#D8FF3D]" : "text-[#FF4D2E]"}`}>
          {msg.text}
        </div>
      )}
    </div>
  );
}
