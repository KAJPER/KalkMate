// Karta "Twoj poziom": aktualny poziom, pasek postepu do kolejnego.

import type { AffiliateData } from "./types";
import type { Dict } from "./dict";
import { Badge, CARD } from "./ui";

export function TierProgressCard({ data, t }: { data: AffiliateData; t: Dict }) {
  const { tier, next, units } = data;
  const progress = next ? Math.min(1, Math.max(0, (units - tier.minUnits) / Math.max(1, next.minUnits - tier.minUnits))) : 1;
  return (
    <div className={CARD}>
      <div className="flex flex-wrap items-baseline justify-between gap-3 mb-4">
        <div>
          <div className="km-mono-eyebrow text-[#F2EDE3]/45 mb-1">{t.yourTier}</div>
          <div className="flex items-baseline gap-3">
            <span className="km-display text-[32px] leading-none text-[#D8FF3D]">{t.tierNames[tier.key]}</span>
            <Badge tone="ok">{t.commission(tier.pct)}</Badge>
          </div>
        </div>
        <div className="km-mono-eyebrow text-[#F2EDE3]/45">
          {units}
          {next ? ` / ${next.minUnits}` : ""}
        </div>
      </div>
      <div className="h-1.5 bg-[#F2EDE3]/10" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
        <div className="h-full bg-[#D8FF3D] transition-[width] duration-500" style={{ width: `${progress * 100}%` }} />
      </div>
      <p className="text-sm text-[#F2EDE3]/60 mt-3">
        {next ? t.toNext(Math.max(0, next.minUnits - units), t.tierNames[next.key], next.pct) : t.maxTier}
      </p>
    </div>
  );
}
