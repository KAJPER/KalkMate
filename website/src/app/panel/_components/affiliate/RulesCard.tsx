// Karta "Zasady" z linkiem do regulaminu.

import Link from "next/link";
import { localePath, type Locale } from "@/lib/i18n";
import type { Dict } from "./dict";
import { CARD, EYEBROW } from "./ui";

export function RulesCard({ t, lang, holdDays }: { t: Dict; lang: Locale; holdDays: number }) {
  return (
    <div className={CARD}>
      <div className={`${EYEBROW} mb-3`}>{t.rulesTitle}</div>
      <ul className="space-y-2 text-sm text-[#F2EDE3]/70 leading-relaxed">
        {t.rules({ days: holdDays }).map((r, i) => (
          <li key={i} className="flex gap-3">
            <span className="text-[#D8FF3D]/70 shrink-0">—</span>
            <span>{r}</span>
          </li>
        ))}
      </ul>
      <Link href={localePath(lang, "/regulamin#program-partnerski")} className="inline-block mt-4 km-mono-eyebrow text-[#D8FF3D] hover:text-[#F2EDE3] transition-colors">
        {t.regulamin}
      </Link>
    </div>
  );
}
