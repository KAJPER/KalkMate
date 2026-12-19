// Historia wyplat i wymian na tokeny (tabela).

import type { AffiliateData } from "./types";
import type { Dict } from "./dict";
import type { Formatters } from "./format";
import { Badge, CARD, EYEBROW, type Tone } from "./ui";

function payoutTone(status: string): Tone {
  if (status === "done" || status === "paid") return "ok";
  if (status === "requested") return "warn";
  if (status === "rejected") return "bad";
  return "muted";
}

export function PayoutsHistory({ data, t, fmt }: { data: AffiliateData; t: Dict; fmt: Formatters }) {
  return (
    <div className={CARD}>
      <div className={`${EYEBROW} mb-3`}>{t.historyPayouts}</div>
      {data.payouts.length === 0 ? (
        <p className="text-sm text-[#F2EDE3]/50">{t.noPayouts}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left km-mono-eyebrow text-[#F2EDE3]/45">
                <th className="py-2 pr-4 font-normal">{t.colDate}</th>
                <th className="py-2 pr-4 font-normal">{t.colKind}</th>
                <th className="py-2 pr-4 font-normal text-right">{t.colAmount}</th>
                <th className="py-2 font-normal">{t.colStatus}</th>
              </tr>
            </thead>
            <tbody>
              {data.payouts.map((p, i) => (
                <tr key={`${p.createdAt}-${i}`} className="border-t border-[rgba(242,237,227,0.08)] text-[#F2EDE3]/85">
                  <td className="py-2.5 pr-4 whitespace-nowrap text-[#F2EDE3]/60">{fmt.date(p.createdAt)}</td>
                  <td className="py-2.5 pr-4 whitespace-nowrap">
                    {p.kind === "tokens" ? t.kindTokens : t.kindCash}
                    <span className="ml-2 text-xs text-[#F2EDE3]/40 font-mono">
                      {p.kind === "tokens" && p.tokens ? fmt.compact(p.tokens) : p.iban ?? ""}
                    </span>
                  </td>
                  <td className="py-2.5 pr-4 text-right font-mono whitespace-nowrap">{fmt.money(p.amountCents)}</td>
                  <td className="py-2.5 whitespace-nowrap">
                    <Badge tone={payoutTone(p.status)}>{Object.hasOwn(t.pStatus, p.status) ? t.pStatus[p.status as keyof Dict["pStatus"]] : p.status}</Badge>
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
