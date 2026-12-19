"use client";

// Karta z kodem i linkiem polecajacym: kopiowanie i natywne udostepnianie.

import { useEffect, useRef, useState } from "react";
import type { AffiliateData } from "./types";
import type { Dict } from "./dict";
import { copyText } from "./format";
import { BTN_GHOST, BTN_PRIMARY, CARD, EYEBROW, INPUT } from "./ui";

export function CodeShareCard({ data, code, t }: { data: AffiliateData; code: string; t: Dict }) {
  const [copied, setCopied] = useState<"code" | "link" | null>(null);
  const [canShare] = useState(() => typeof navigator !== "undefined" && typeof navigator.share === "function");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Nie zostawiamy wiszacego timera po odmontowaniu zakladki.
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  async function doCopy(text: string, which: "code" | "link") {
    if (!(await copyText(text))) return;
    setCopied(which);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(null), 1800);
  }

  async function doShare() {
    if (!data.shareUrl) return;
    try {
      await navigator.share({ title: "KalkMate", text: t.shareText(code, data.config.buyerDiscountPct), url: data.shareUrl });
    } catch {
      /* anulowane przez uzytkownika */
    }
  }

  const shareUrl = data.shareUrl;
  return (
    <div className={CARD}>
      <div className={`${EYEBROW} mb-3`}>{t.yourCode}</div>
      <div className="flex flex-wrap items-center gap-4">
        <span className="km-display text-[clamp(40px,7vw,72px)] leading-none tracking-wide text-[#F2EDE3] break-all">{code}</span>
        <button onClick={() => void doCopy(code, "code")} className={BTN_GHOST}>
          {copied === "code" ? t.copied : t.copy}
        </button>
      </div>
      {!data.active && (
        <div role="status" className="mt-4 border border-[#FFB800]/40 bg-[#FFB800]/[0.06] p-3 text-sm text-[#FFB800]">
          {t.inactive}
        </div>
      )}
      {shareUrl && (
        <div className="mt-6 pt-5 border-t border-[rgba(242,237,227,0.10)]">
          <div className="km-mono-eyebrow text-[#F2EDE3]/45 mb-2">{t.shareLink}</div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input readOnly value={shareUrl} onFocus={(e) => e.currentTarget.select()} aria-label={t.shareLink} className={`${INPUT} font-mono sm:flex-1`} />
            <div className="flex gap-2 shrink-0">
              <button onClick={() => void doCopy(shareUrl, "link")} className={BTN_PRIMARY}>
                {copied === "link" ? t.copied : t.copy}
              </button>
              {canShare && (
                <button onClick={() => void doShare()} className={BTN_GHOST}>
                  {t.share}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
