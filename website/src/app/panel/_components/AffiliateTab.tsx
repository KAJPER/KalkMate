"use client";

// Zakladka "Program partnerski" w panelu klienta. Dane: GET /api/user/affiliate,
// utworzenie kodu: POST /api/user/affiliate, odbior prowizji:
// POST /api/user/affiliate/redeem. Kwoty zawsze w groszach PLN.
//
// Ten plik sklada widok z podkomponentow w ./affiliate/ (tlumaczenia w
// ./affiliate/dict/, dane w useAffiliateData, odbior prowizji w RedeemCard).

import type { Locale } from "@/lib/i18n";
import { DICT } from "./affiliate/dict";
import { NUM_LOCALE, useFormatters } from "./affiliate/format";
import { useAffiliateData } from "./affiliate/useAffiliateData";
import { CodeShareCard } from "./affiliate/CodeShareCard";
import { CommissionsHistory } from "./affiliate/CommissionsHistory";
import { CreateCodeCard } from "./affiliate/CreateCodeCard";
import { HowItWorksCard, PitchCard } from "./affiliate/IntroCards";
import { MailPrefsCard } from "./affiliate/MailPrefsCard";
import { PayoutsHistory } from "./affiliate/PayoutsHistory";
import { RedeemCard } from "./affiliate/RedeemCard";
import { RulesCard } from "./affiliate/RulesCard";
import { StatsGrid } from "./affiliate/StatsGrid";
import { CollapsibleTierCard, TierTable } from "./affiliate/TierTable";
import { TierProgressCard } from "./affiliate/TierProgressCard";
import { BTN_GHOST, CARD, EYEBROW } from "./affiliate/ui";

export default function AffiliateTab({ lang }: { lang: Locale }) {
  const t = DICT[lang] ?? DICT.pl;
  const loc = NUM_LOCALE[lang] ?? "pl-PL";
  const fmt = useFormatters(loc);
  const { data, loading, reload, retry } = useAffiliateData();

  if (loading) {
    return <p className="km-mono-eyebrow text-[#F2EDE3]/55">{t.loading}</p>;
  }
  if (!data) {
    return (
      <div className={`${CARD} max-w-2xl`}>
        <p className="text-sm text-[#FF4D2E] mb-3">{t.loadError}</p>
        <button onClick={retry} className={BTN_GHOST}>
          {t.retry}
        </button>
      </div>
    );
  }

  const cfg = data.config;

  // ===== Brak kodu: opis programu + utworzenie kodu =====
  if (!data.code) {
    return (
      <div className="max-w-3xl space-y-6">
        <PitchCard t={t} cfg={cfg} />
        <HowItWorksCard t={t} cfg={cfg} minCash={fmt.money(cfg.minCashCents)} />
        <div className={CARD}>
          <div className={`${EYEBROW} mb-2`}>{t.tiersTitle}</div>
          <TierTable data={data} t={t} fmt={fmt} />
        </div>
        <CreateCodeCard t={t} reload={reload} />
        <RulesCard t={t} lang={lang} holdDays={cfg.holdDays} />
      </div>
    );
  }

  // ===== Ma kod: kod, poziom, saldo, odbior, historia =====
  return (
    <div className="max-w-4xl space-y-6">
      <CodeShareCard data={data} code={data.code} t={t} />
      <TierProgressCard data={data} t={t} />
      <StatsGrid data={data} t={t} fmt={fmt} />
      <RedeemCard data={data} t={t} fmt={fmt} reload={reload} />
      <CommissionsHistory data={data} t={t} fmt={fmt} />
      <PayoutsHistory data={data} t={t} fmt={fmt} />
      <CollapsibleTierCard data={data} t={t} fmt={fmt} />
      <MailPrefsCard lang={lang} />
      <RulesCard t={t} lang={lang} holdDays={cfg.holdDays} />
    </div>
  );
}
