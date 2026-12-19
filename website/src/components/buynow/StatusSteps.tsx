"use client";

import type { BuyNowCopy } from "@/lib/content/buyNowCopy";

// Ekrany po platnosci: weryfikacja, brak potwierdzenia, sukces.

export function ProcessingStep({ t }: { t: BuyNowCopy }) {
  return (
    <div className="text-center py-10 space-y-5">
      <div className="mx-auto w-16 h-16 border border-[#D8FF3D] flex items-center justify-center">
        <svg className="animate-spin h-8 w-8 text-[#D8FF3D]" viewBox="0 0 24 24" fill="none">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3"/>
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
        </svg>
      </div>
      <div>
        <p className="km-display text-2xl text-[#F2EDE3]">{t.processingTitle}</p>
        <p className="mt-2 text-sm text-[#F2EDE3]/60">
          {t.processingBody}
        </p>
      </div>
    </div>
  );
}

export function PendingStep({ t, email, onClose }: { t: BuyNowCopy; email: string; onClose: () => void }) {
  return (
    <div className="text-center py-6 space-y-5">
      <div className="mx-auto w-16 h-16 border border-[#F2EDE3]/30 flex items-center justify-center">
        <span className="km-display text-3xl text-[#F2EDE3]/60">?</span>
      </div>
      <div>
        <p className="km-display text-2xl text-[#F2EDE3]">{t.pendingTitle}</p>
        <p className="mt-3 text-sm text-[#F2EDE3]/60 max-w-sm mx-auto leading-relaxed">
          {t.pendingBody1}
          {email && (
            <>
              {" "}{t.pendingBody2}{" "}
              <span className="text-[#F2EDE3]">{email}</span>{t.pendingBody3}
            </>
          )}
        </p>
        <p className="mt-3 text-xs text-[#F2EDE3]/55">
          {t.pendingRetry}
        </p>
      </div>
      <button
        onClick={onClose}
        className="mt-2 px-8 py-3 border border-[rgba(242,237,227,0.18)] text-[#F2EDE3]/70 km-mono-eyebrow hover:border-[#D8FF3D] hover:text-[#F2EDE3] transition-colors"
      >
        {t.close}
      </button>
    </div>
  );
}

export function SuccessStep({ t, email, onClose }: { t: BuyNowCopy; email: string; onClose: () => void }) {
  return (
    <div className="text-center py-6">
      <div className="mx-auto w-16 h-16 border border-[#D8FF3D] flex items-center justify-center">
        <span className="km-display text-4xl text-[#D8FF3D]">✓</span>
      </div>
      <h3 className="mt-6 km-display text-3xl text-[#F2EDE3]">
        {t.paymentComplete}
      </h3>
      <p className="mt-3 text-sm text-[#F2EDE3]/60 max-w-sm mx-auto leading-relaxed">
        {t.thankYou1}{" "}
        <span className="text-[#F2EDE3]">{email}</span>{t.thankYou2}
      </p>
      <button onClick={onClose} className="mt-8 px-8 py-3 bg-[#D8FF3D] text-[#0B0B0B] km-mono-eyebrow hover:bg-[#F2EDE3] transition-colors">
        {t.close}
      </button>
    </div>
  );
}
