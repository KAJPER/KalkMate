"use client";

import type { BuyNowCopy } from "@/lib/content/buyNowCopy";
import { inputClass } from "./shared";
import type { CouponState } from "./useCoupon";

// Kod rabatowy — zwiniety za linkiem (pelne pole na gorze formularza
// odsylalo ludzi na poszukiwanie kuponow); rozwiniety, gdy kod juz jest
// (np. z linku partnera ?ref=) albo jest komunikat bledu.
export default function CouponField({
  t, coupon, couponCurrent, discountCents, fmtMoney, onToggle, onApply,
}: {
  t: BuyNowCopy;
  coupon: CouponState;
  couponCurrent: boolean;
  discountCents: number;
  fmtMoney: (cents: number) => string;
  onToggle: () => void;
  onApply: () => void;
}) {
  const { applied, open, input, msg, loading } = coupon;
  if (!applied && !open && !input && !msg) {
    return (
      <button type="button" onClick={onToggle}
        className="text-xs text-[#F2EDE3]/65 underline underline-offset-4 hover:text-[#D8FF3D]">
        {t.couponToggle}
      </button>
    );
  }
  return (
    <div>
      <label htmlFor="km-co-coupon" className="km-mono-eyebrow text-[#F2EDE3]/55 block mb-2">
        {t.couponLabel} <span className="normal-case tracking-normal">({t.optional})</span>
      </label>
      {applied ? (
        <div className="flex items-center justify-between p-3 border border-[#D8FF3D]/50 bg-[#D8FF3D]/[0.05]">
          <span className="text-sm text-[#F2EDE3]">
            <span className="km-mono-eyebrow text-[#D8FF3D]">{applied.code}</span>
            {" · "}{couponCurrent ? `−${fmtMoney(discountCents)}` : "…"}
          </span>
          <button type="button" onClick={coupon.remove} className="km-mono-eyebrow text-[#F2EDE3]/55 hover:text-[#FF4D2E] ml-3">
            {t.couponRemove}
          </button>
        </div>
      ) : (
        <div className="flex gap-2">
          <input
            id="km-co-coupon"
            type="text"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={input}
            onChange={(e) => coupon.setInput(e.target.value.toUpperCase())}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onApply(); } }}
            placeholder={t.couponPlaceholder}
            className={inputClass + " uppercase flex-1"}
          />
          <button
            type="button"
            onClick={onApply}
            disabled={loading || !input.trim()}
            className="px-4 km-mono-eyebrow border border-[#D8FF3D]/50 text-[#D8FF3D] hover:bg-[#D8FF3D] hover:text-[#0B0B0B] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {loading ? "..." : t.couponApply}
          </button>
        </div>
      )}
      {msg && <p className="text-xs text-[#FF4D2E] mt-2" role="alert">{msg}</p>}
    </div>
  );
}
