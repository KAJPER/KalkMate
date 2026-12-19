// Historia prowizji (tabela).

import type { AffiliateData, CommissionStatus } from "./types";
import type { Dict } from "./dict";
import type { Formatters } from "./format";
import { Badge, CARD, EYEBROW, type Tone } from "./ui";

const STATUS_TONE: Record<CommissionStatus, Tone> = { pending: "warn", available: "ok", reversed: "bad" };

export function CommissionsHistory({ data, t, fmt }: { data: AffiliateData; t: Dict; fmt: Formatters }) {
  return (
    <div className={CARD}>
      <div className={`${EYEBROW} mb-3`}>{t.historyCommissions}</div>
      {data.commissions.length === 0 ? (
        <p className="text-sm text-[#F2EDE3]/50">{t.noCommissions}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left km-mono-eyebrow text-[#F2EDE3]/45">
                <th className="py-2 pr-4 font-normal">{t.colDate}</th>
                <th className="py-2 pr-4 font-normal">{t.colOrder}</th>
                <th className="py-2 pr-4 font-normal text-right">{t.colUnits}</th>
                <th className="py-2 pr-4 font-normal text-right">{t.colAmount}</th>
                <th className="py-2 font-normal">{t.colStatus}</th>
              </tr>
            </thead>
            <tbody>
              {data.commissions.map((c, i) => (
                <tr key={`${c.orderNumber ?? ""}-${c.createdAt}-${i}`} className="border-t border-[rgba(242,237,227,0.08)] text-[#F2EDE3]/85">
                  <td className="py-2.5 pr-4 whitespace-nowrap text-[#F2EDE3]/60">{fmt.date(c.createdAt)}</td>
                  <td className="py-2.5 pr-4 whitespace-nowrap font-mono text-xs">{c.orderNumber ?? "—"}</td>
                  <td className="py-2.5 pr-4 text-right font-mono">{c.units}</td>
                  <td className={`py-2.5 pr-4 text-right font-mono whitespace-nowrap ${c.status === "reversed" ? "line-through text-[#F2EDE3]/40" : ""}`}>
                    {fmt.money(c.amountCents)}
                    <span className="text-[#F2EDE3]/35 ml-1.5 text-xs">{c.pct}%</span>
                  </td>
                  <td className="py-2.5 whitespace-nowrap">
                    <Badge tone={STATUS_TONE[c.status] ?? "muted"}>{t.cStatus[c.status] ?? c.status}</Badge>
                    {c.status === "pending" && <span className="ml-2 text-xs text-[#F2EDE3]/40">{t.availableFrom(fmt.date(c.availableAt))}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
