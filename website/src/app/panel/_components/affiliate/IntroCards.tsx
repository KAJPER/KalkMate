// Karty opisowe widoczne przed utworzeniem kodu: pitch + "Jak to dziala".

import type { AffiliateConfig } from "./types";
import type { Dict } from "./dict";
import { CARD, EYEBROW } from "./ui";

export function PitchCard({ t, cfg }: { t: Dict; cfg: AffiliateConfig }) {
  return (
    <div className={CARD}>
      <div className={`${EYEBROW} mb-3`}>{t.eyebrow}</div>
      <h2 className="km-display text-[clamp(30px,4.5vw,48px)] leading-[1.05]">{t.pitchTitle}</h2>
      <p className="text-[15px] text-[#F2EDE3]/70 mt-4 leading-relaxed max-w-xl">{t.pitch(cfg.buyerDiscountPct)}</p>
    </div>
  );
}

export function HowItWorksCard({ t, cfg, minCash }: { t: Dict; cfg: AffiliateConfig; minCash: string }) {
  return (
    <div className={CARD}>
      <div className={`${EYEBROW} mb-4`}>{t.howTitle}</div>
      <ol className="space-y-3">
        {t.how({ pct: cfg.buyerDiscountPct, days: cfg.holdDays, minCash }).map((line, i) => (
          <li key={i} className="flex gap-4 text-sm text-[#F2EDE3]/75 leading-relaxed">
            <span className="km-mono-eyebrow text-[#D8FF3D] shrink-0 pt-0.5">{String(i + 1).padStart(2, "0")}</span>
            <span>{line}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
