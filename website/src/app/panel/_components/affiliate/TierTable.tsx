// Tabela poziomow prowizji (+ wersja zwijana dla widoku z kodem).

import { useState } from "react";
import type { AffiliateData } from "./types";
import type { Dict } from "./dict";
import type { Formatters } from "./format";
import { CARD, EYEBROW } from "./ui";

export function TierTable({ data, t, fmt }: { data: AffiliateData; t: Dict; fmt: Formatters }) {
  const cfg = data.config;
  const perUnit = (pct: number) => Math.round((cfg.productCents * (100 - cfg.buyerDiscountPct) * pct) / 10000);
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left km-mono-eyebrow text-[#F2EDE3]/45">
              <th className="py-2 pr-4 font-normal">{t.colTier}</th>
              <th className="py-2 pr-4 font-normal">{t.colFrom}</th>
              <th className="py-2 pr-4 font-normal text-right">{t.colPct}</th>
              <th className="py-2 font-normal text-right">{t.colPerUnit}</th>
            </tr>
          </thead>
          <tbody>
            {data.tiers.map((tier) => {
              const current = !!data.code && tier.key === data.tier.key;
              return (
                <tr key={tier.key} className={`border-t border-[rgba(242,237,227,0.08)] ${current ? "text-[#D8FF3D]" : "text-[#F2EDE3]/85"}`}>
                  <td className="py-2.5 pr-4 whitespace-nowrap">
                    {t.tierNames[tier.key]}
                    {current && <span className="ml-2">●</span>}
                  </td>
                  <td className="py-2.5 pr-4 whitespace-nowrap text-[#F2EDE3]/60">{t.fromUnits(tier.minUnits)}</td>
                  <td className="py-2.5 pr-4 text-right font-mono">{tier.pct}%</td>
                  <td className="py-2.5 text-right font-mono whitespace-nowrap">≈ {fmt.money(perUnit(tier.pct))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-[#F2EDE3]/40 mt-3">{t.perUnitNote(fmt.money(cfg.productCents), cfg.buyerDiscountPct)}</p>
    </div>
  );
}

/** Karta z poziomami zwinietymi domyslnie. */
export function CollapsibleTierCard({ data, t, fmt }: { data: AffiliateData; t: Dict; fmt: Formatters }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={CARD}>
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className={`${EYEBROW} hover:text-[#F2EDE3] transition-colors`}>
        {open ? "−" : "+"} {open ? t.hideTiers : t.showTiers}
      </button>
      {open && (
        <div className="mt-4">
          <TierTable data={data} t={t} fmt={fmt} />
        </div>
      )}
    </div>
  );
}
