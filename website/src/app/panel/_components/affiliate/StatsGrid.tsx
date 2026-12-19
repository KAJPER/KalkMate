// Cztery kafelki statystyk: sztuki, w drodze, dostepne, lacznie.

import type { AffiliateData } from "./types";
import type { Dict } from "./dict";
import type { Formatters } from "./format";

export function StatsGrid({ data, t, fmt }: { data: AffiliateData; t: Dict; fmt: Formatters }) {
  const b = data.balance;
  const stats: { label: string; value: string; hint: string | null; hl: boolean }[] = [
    { label: t.statUnits, value: String(data.units), hint: null, hl: false },
    { label: t.statPending, value: fmt.money(b.pendingCents), hint: t.pendingHint(data.config.holdDays), hl: false },
    { label: t.statAvailable, value: fmt.money(b.availableCents), hint: null, hl: true },
    { label: t.statTotal, value: fmt.money(b.earnedTotalCents), hint: null, hl: false },
  ];
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-px bg-[rgba(242,237,227,0.10)] border border-[rgba(242,237,227,0.10)]">
      {stats.map((s) => (
        <div key={s.label} className="bg-[#0E0E0E] p-5">
          <div className="km-mono-eyebrow text-[#F2EDE3]/45 mb-2">{s.label}</div>
          <div className={`km-display text-[26px] md:text-[30px] leading-none ${s.hl ? "text-[#D8FF3D]" : "text-[#F2EDE3]"}`}>{s.value}</div>
          {s.hint && <div className="text-[11px] text-[#F2EDE3]/40 mt-2">{s.hint}</div>}
        </div>
      ))}
    </div>
  );
}
