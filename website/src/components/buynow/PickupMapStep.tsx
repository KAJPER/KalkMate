"use client";

import { lazy, Suspense } from "react";
import type { InPostPoint } from "@/components/InPostGeowidget";
import type { BuyNowCopy } from "@/lib/content/buyNowCopy";
import { INPOST_TOKEN } from "./shared";

const InPostGeowidget = lazy(() => import("@/components/InPostGeowidget"));

// Etap "map": wybor Paczkomatu InPost (tylko dostawa do Polski).
export default function PickupMapStep({ t, onBack, onPointSelect }: {
  t: BuyNowCopy;
  onBack: () => void;
  onPointSelect: (point: InPostPoint) => void;
}) {
  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h3 className="km-display text-3xl text-[#F2EDE3]">{t.selectParcelTitle}</h3>
        <button onClick={onBack} className="km-mono-eyebrow text-[#D8FF3D]">{t.back}</button>
      </div>
      <div className="border border-[rgba(242,237,227,0.10)] overflow-hidden">
        <Suspense fallback={
          <div className="flex items-center justify-center h-[440px] bg-[#0E0E0E]">
            <span className="km-mono-eyebrow text-[#F2EDE3]/55">{t.loadingMap}</span>
          </div>
        }>
          <InPostGeowidget token={INPOST_TOKEN} onPointSelect={onPointSelect} height="440px" />
        </Suspense>
      </div>
    </div>
  );
}
