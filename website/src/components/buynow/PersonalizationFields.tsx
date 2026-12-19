"use client";

import type { BuyNowCopy } from "@/lib/content/buyNowCopy";
import { inputClass, type UnitPersonalization } from "./shared";

const digits4 = (v: string) => v.replace(/\D/g, "").slice(0, 4);

// Personalizacja — kod AI wgrywany do TEJ sztuki + imie na etykiete.
// Wymagane dla kazdego zamowienia: to podstawa wylaczenia prawa
// odstapienia (art. 38 pkt 3 ustawy o prawach konsumenta) —
// patrz lib/orderPersonalization.ts i regulamin/page.tsx §5.
export default function PersonalizationFields({
  t, orderQty, sameCode, onSameCodeChange, unitAt, setUnit, consent, onConsentChange,
}: {
  t: BuyNowCopy;
  orderQty: number;
  sameCode: boolean;
  onSameCodeChange: (v: boolean) => void;
  unitAt: (i: number) => UnitPersonalization;
  setUnit: (i: number, patch: Partial<UnitPersonalization>) => void;
  consent: boolean;
  onConsentChange: (v: boolean) => void;
}) {
  return (
    <div className="border border-[#D8FF3D]/30 bg-[#D8FF3D]/[0.03] p-4 space-y-4">
      <p className="km-mono-eyebrow text-[#D8FF3D] text-xs">
        {orderQty > 1 ? t.personalizeTitleMulti(orderQty) : t.personalizeTitle}
      </p>
      {orderQty === 1 ? (
        <>
          <div>
            <label className="km-mono-eyebrow text-[#F2EDE3]/55 block mb-2">
              {t.personalizeCodeLabel}
            </label>
            <input type="text" inputMode="numeric" pattern="\d{4}" maxLength={4} required autoComplete="off"
              value={unitAt(0).unlockCode}
              onChange={(e) => setUnit(0, { unlockCode: digits4(e.target.value) })}
              className={inputClass}
              placeholder={t.personalizeCodePlaceholder} />
            <p className="text-xs text-[#F2EDE3]/55 mt-1.5 leading-relaxed">{t.personalizeCodeHint}</p>
          </div>
          <div>
            <label className="km-mono-eyebrow text-[#F2EDE3]/55 block mb-2">
              {t.personalizeNameLabel}
            </label>
            <input type="text" required maxLength={40} autoComplete="off"
              value={unitAt(0).name}
              onChange={(e) => setUnit(0, { name: e.target.value })}
              className={inputClass}
              placeholder={t.personalizeNamePlaceholder} />
            <p className="text-xs text-[#F2EDE3]/55 mt-1.5 leading-relaxed">{t.personalizeNameHint}</p>
          </div>
        </>
      ) : (
        <>
          <label className="flex items-start gap-3 cursor-pointer">
            <input type="checkbox" checked={sameCode}
              onChange={(e) => onSameCodeChange(e.target.checked)}
              className="mt-0.5 accent-[#D8FF3D]" />
            <span className="text-xs text-[#F2EDE3]/80 leading-relaxed">{t.sameCodeLabel}</span>
          </label>
          {sameCode && (
            <div>
              <label className="km-mono-eyebrow text-[#F2EDE3]/55 block mb-2">
                {t.personalizeCodeLabelAll}
              </label>
              <input type="text" inputMode="numeric" pattern="\d{4}" maxLength={4} required autoComplete="off"
                value={unitAt(0).unlockCode}
                onChange={(e) => setUnit(0, { unlockCode: digits4(e.target.value) })}
                className={inputClass}
                placeholder={t.personalizeCodePlaceholder} />
              <p className="text-xs text-[#F2EDE3]/55 mt-1.5 leading-relaxed">{t.personalizeCodeHintMulti}</p>
            </div>
          )}
          <div className="space-y-3">
            {Array.from({ length: orderQty }, (_, i) => (
              <div key={i} className="border-t border-[#D8FF3D]/15 pt-3">
                <p className="km-mono-eyebrow text-[#F2EDE3]/70 text-[11px] mb-2">
                  {t.unitLabel(i + 1)} / {orderQty}
                </p>
                <div className={sameCode ? "" : "grid grid-cols-[84px_1fr] gap-2"}>
                  {!sameCode && (
                    <input type="text" inputMode="numeric" pattern="\d{4}" maxLength={4} required autoComplete="off"
                      aria-label={`${t.unitCode} — ${t.unitLabel(i + 1)}`}
                      value={unitAt(i).unlockCode}
                      onChange={(e) => setUnit(i, { unlockCode: digits4(e.target.value) })}
                      className={inputClass + " px-3 text-center tracking-[0.2em]"}
                      placeholder="0000" />
                  )}
                  <input type="text" required maxLength={40} autoComplete="off"
                    aria-label={`${t.unitName} — ${t.unitLabel(i + 1)}`}
                    value={unitAt(i).name}
                    onChange={(e) => setUnit(i, { name: e.target.value })}
                    className={inputClass + " min-w-0"}
                    placeholder={`${t.unitName}`} />
                </div>
              </div>
            ))}
          </div>
          <p className="text-xs text-[#F2EDE3]/55 leading-relaxed">
            {sameCode ? t.personalizeNameHintMulti : `${t.personalizeCodeHintEach} ${t.personalizeNameHintMulti}`}
          </p>
        </>
      )}
      <p className="text-xs text-[#F2EDE3]/55 leading-relaxed border-t border-[#D8FF3D]/20 pt-3">
        {t.personalizeNotice}
      </p>
      <label className="flex items-start gap-3 cursor-pointer">
        <input type="checkbox" required checked={consent}
          onChange={(e) => onConsentChange(e.target.checked)}
          className="mt-1 accent-[#D8FF3D]" />
        <span className="text-xs text-[#F2EDE3]/70 leading-relaxed">
          {orderQty > 1 ? t.personalizeConsentMulti : t.personalizeConsent}
        </span>
      </label>
    </div>
  );
}
