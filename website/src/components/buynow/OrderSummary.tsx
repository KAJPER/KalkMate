"use client";

import type { BuyNowCopy } from "@/lib/content/buyNowCopy";
import type { AppliedCoupon } from "./shared";

// Podsumowanie w formularzu (wycena lokalna) — wysylka stala na zamowienie,
// rabat od subtotalu. Autorytatywna kwote podaje serwer na etapie platnosci.
export default function OrderSummary({
  t, orderQty, productCents, subtotalCents, isPoland, isEU, shippingCents,
  appliedCoupon, couponCurrent, couponLoading, discountCents, totalCents, fmtMoney,
}: {
  t: BuyNowCopy;
  orderQty: number;
  productCents: number;
  subtotalCents: number;
  isPoland: boolean;
  isEU: boolean;
  shippingCents: number;
  appliedCoupon: AppliedCoupon | null;
  couponCurrent: boolean;
  couponLoading: boolean;
  discountCents: number;
  totalCents: number;
  fmtMoney: (cents: number) => string;
}) {
  return (
    <div className="border border-[rgba(242,237,227,0.10)] p-4 grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-sm">
      <span className="text-[#F2EDE3]/65">
        KalkMate v3.0{orderQty > 1 ? ` × ${orderQty}` : ""}
        {orderQty > 1 && (
          <span className="block text-xs text-[#F2EDE3]/55">{fmtMoney(productCents)} {t.perUnit}</span>
        )}
      </span>
      <span className="text-right text-[#F2EDE3]">
        {fmtMoney(subtotalCents)}
      </span>
      <span className="text-[#F2EDE3]/55 text-xs">
        {isPoland ? t.inpostParcel : isEU ? t.euCourier : t.intlCourier}
        {orderQty > 1 && <span className="block text-[#F2EDE3]/55">{t.shippingPerOrder}</span>}
      </span>
      {shippingCents === 0 ? (
        <span className="text-right text-[#D8FF3D] km-mono-eyebrow">{t.free}</span>
      ) : (
        <span className="text-right text-[#F2EDE3]">{fmtMoney(shippingCents)}</span>
      )}
      {appliedCoupon && (
        <>
          <span className="text-[#D8FF3D] text-xs">{t.couponTag} {appliedCoupon.code}</span>
          <span className="text-right text-[#D8FF3D]">{couponCurrent ? `−${fmtMoney(discountCents)}` : "…"}</span>
        </>
      )}
      {/* Suma zawsze (takze PL z darmowa wysylka) + czas realizacji — klient
          widzi koszt i termin, zanim zacznie wypelniac pola. */}
      <span className="km-mono-eyebrow text-[#F2EDE3] pt-2 border-t border-[rgba(242,237,227,0.10)] mt-1">{t.total}</span>
      <span className="text-right km-display text-xl text-[#F2EDE3] pt-2 border-t border-[rgba(242,237,227,0.10)] mt-1">
        {appliedCoupon && !couponCurrent && couponLoading ? "…" : fmtMoney(totalCents)}
      </span>
      <p className="col-span-2 text-xs text-[#F2EDE3]/55 leading-relaxed">
        {t.productionNote1}{t.productionNoteHand}{t.productionNote2}<span className="text-[#F2EDE3]/80">{t.productionNoteWeeks}</span>.
      </p>
    </div>
  );
}
