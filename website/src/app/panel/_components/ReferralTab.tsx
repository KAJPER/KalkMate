"use client";

// Zakladka "Polec znajomemu" w panelu klienta. Dane: GET /api/referral
// (kod tworzony automatycznie dla kont z oplaconym zamowieniem — lib/affiliates.ts).
// Tlumaczenia PL/EN/DE, pozostale jezyki -> EN.

import { useCallback, useEffect, useRef, useState } from "react";
import type { Locale } from "@/lib/i18n";
import { fetchJson } from "../_lib/fetchJson";
import { copyText, NUM_LOCALE } from "./affiliate/format";
import { BTN_GHOST, BTN_PRIMARY, CARD, EYEBROW, INPUT } from "./affiliate/ui";

type ReferralData = {
  ok: boolean;
  code: string | null;
  eligible: boolean;
  shareUrl: string | null;
  stats: { friends: number; pending: number; granted: number; tokensEarned: number; tokensPending: number; nextRewardAt: number | null };
  config: { discountPct: number; holdDays: number; rewardTokens: number };
};

type Dict = {
  loading: string;
  loadError: string;
  retry: string;
  title: string;
  pitch: (pct: number, tokens: string, days: number) => string;
  notEligible: string;
  yourCode: string;
  shareLink: string;
  copy: string;
  copied: string;
  share: string;
  shareText: (code: string, pct: number) => string;
  friends: string;
  pending: string;
  earned: string;
  nextReward: (date: string) => string;
  rulesTitle: string;
  rules: (pct: number, tokens: string, days: number) => string[];
};

const DICT: Record<"pl" | "en" | "de", Dict> = {
  pl: {
    loading: "Wczytywanie…",
    loadError: "Nie udało się wczytać danych.",
    retry: "Spróbuj ponownie",
    title: "Poleć znajomemu",
    pitch: (pct, tok, days) =>
      `Znajomy dostaje −${pct}% na pierwszy zakup KalkMate, a Ty ${tok} tokenów AI — ${days} dni po opłaceniu jego zamówienia.`,
    notEligible: "Kod polecający pojawi się tutaj po opłaceniu Twojego pierwszego zamówienia.",
    yourCode: "Twój kod polecający",
    shareLink: "Link polecający",
    copy: "Kopiuj",
    copied: "Skopiowano",
    share: "Udostępnij",
    shareText: (code, pct) => `Kup KalkMate z moim kodem ${code} — dostaniesz −${pct}% na pierwszy zakup.`,
    friends: "Polecenia",
    pending: "Tokeny w drodze",
    earned: "Zdobyte tokeny",
    nextReward: (d) => `Najbliższe tokeny: ${d}`,
    rulesTitle: "Zasady",
    rules: (pct, tok, days) => [
      `Znajomy wpisuje kod w polu „Kod rabatowy" albo wchodzi z Twojego linku i dostaje −${pct}% na pierwszy zakup.`,
      "Rabat dotyczy tylko osób, które jeszcze nie kupowały KalkMate — nie działa na Twój własny e-mail ani konto.",
      `Za każde opłacone zamówienie znajomego dostajesz ${tok} tokenów AI, ${days} dni po opłaceniu (okres na odstąpienie od umowy).`,
      "Zamówienie anulowane lub zwrócone przed upływem tego terminu nie daje tokenów.",
      "Kodu nie łączy się z innymi kuponami.",
    ],
  },
  en: {
    loading: "Loading…",
    loadError: "Couldn't load data.",
    retry: "Try again",
    title: "Refer a friend",
    pitch: (pct, tok, days) =>
      `Your friend gets ${pct}% off their first KalkMate purchase, and you get ${tok} AI tokens — ${days} days after their order is paid.`,
    notEligible: "Your referral code will appear here once your first order is paid.",
    yourCode: "Your referral code",
    shareLink: "Referral link",
    copy: "Copy",
    copied: "Copied",
    share: "Share",
    shareText: (code, pct) => `Get KalkMate with my code ${code} — ${pct}% off your first purchase.`,
    friends: "Referrals",
    pending: "Tokens on the way",
    earned: "Tokens earned",
    nextReward: (d) => `Next tokens: ${d}`,
    rulesTitle: "Rules",
    rules: (pct, tok, days) => [
      `Your friend enters the code in the "Discount code" field or uses your link and gets ${pct}% off their first purchase.`,
      "The discount is only for people who haven't bought KalkMate yet — it doesn't work with your own e-mail or account.",
      `For every paid order from a friend you get ${tok} AI tokens, ${days} days after payment (the withdrawal period).`,
      "Orders cancelled or refunded before then don't earn tokens.",
      "The code can't be combined with other coupons.",
    ],
  },
  de: {
    loading: "Wird geladen…",
    loadError: "Daten konnten nicht geladen werden.",
    retry: "Erneut versuchen",
    title: "Freunde werben",
    pitch: (pct, tok, days) =>
      `Dein Freund erhält ${pct} % Rabatt auf den ersten KalkMate-Kauf, du bekommst ${tok} KI-Tokens — ${days} Tage nach Bezahlung seiner Bestellung.`,
    notEligible: "Dein Empfehlungscode erscheint hier, sobald deine erste Bestellung bezahlt ist.",
    yourCode: "Dein Empfehlungscode",
    shareLink: "Empfehlungslink",
    copy: "Kopieren",
    copied: "Kopiert",
    share: "Teilen",
    shareText: (code, pct) => `Hol dir KalkMate mit meinem Code ${code} — ${pct} % Rabatt auf den ersten Kauf.`,
    friends: "Empfehlungen",
    pending: "Tokens unterwegs",
    earned: "Erhaltene Tokens",
    nextReward: (d) => `Nächste Tokens: ${d}`,
    rulesTitle: "Regeln",
    rules: (pct, tok, days) => [
      `Dein Freund gibt den Code im Feld „Rabattcode" ein oder nutzt deinen Link und erhält ${pct} % Rabatt auf den ersten Kauf.`,
      "Der Rabatt gilt nur für Personen, die KalkMate noch nicht gekauft haben — nicht für deine eigene E-Mail oder dein Konto.",
      `Für jede bezahlte Bestellung eines Freundes erhältst du ${tok} KI-Tokens, ${days} Tage nach Zahlung (Widerrufsfrist).`,
      "Vor Ablauf dieser Frist stornierte oder erstattete Bestellungen bringen keine Tokens.",
      "Der Code ist nicht mit anderen Gutscheinen kombinierbar.",
    ],
  },
};

export default function ReferralTab({ lang }: { lang: Locale }) {
  const t = lang === "pl" || lang === "de" ? DICT[lang] : DICT.en;
  const loc = NUM_LOCALE[lang] ?? "pl-PL";
  const [data, setData] = useState<ReferralData | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState<"code" | "link" | null>(null);
  const [canShare] = useState(() => typeof navigator !== "undefined" && typeof navigator.share === "function");
  const ctl = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(() => {
    ctl.current?.abort();
    const ac = new AbortController();
    ctl.current = ac;
    void fetchJson<ReferralData>("/api/referral", { signal: ac.signal, cache: "no-store" }).then((r) => {
      if (r.aborted) return;
      if (r.ok && r.data) {
        setData(r.data);
        setFailed(false);
      } else setFailed(true);
    });
  }, []);

  useEffect(() => {
    load();
    return () => {
      ctl.current?.abort();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [load]);

  async function doCopy(text: string, which: "code" | "link") {
    if (!(await copyText(text))) return;
    setCopied(which);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(null), 1800);
  }

  if (failed) {
    return (
      <div className={`${CARD} max-w-2xl`}>
        <p className="text-sm text-[#FF4D2E] mb-3">{t.loadError}</p>
        <button
          onClick={() => {
            setFailed(false);
            load();
          }}
          className={BTN_GHOST}
        >
          {t.retry}
        </button>
      </div>
    );
  }
  if (!data) return <p className="km-mono-eyebrow text-[#F2EDE3]/55">{t.loading}</p>;

  const cfg = data.config;
  const tok = cfg.rewardTokens.toLocaleString(loc);
  const num = (n: number) => n.toLocaleString(loc);
  const code = data.code;
  const shareUrl = data.shareUrl;

  async function doShare() {
    if (!shareUrl || !code) return;
    try {
      await navigator.share({ title: "KalkMate", text: t.shareText(code, cfg.discountPct), url: shareUrl });
    } catch {
      /* anulowane przez uzytkownika */
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div className={CARD}>
        <div className={`${EYEBROW} mb-2`}>{t.title}</div>
        <p className="text-[15px] text-[#F2EDE3]/85 leading-relaxed">{t.pitch(cfg.discountPct, tok, cfg.holdDays)}</p>
      </div>

      {!code ? (
        <div className={CARD}>
          <p className="text-sm text-[#F2EDE3]/70">{t.notEligible}</p>
        </div>
      ) : (
        <>
          <div className={CARD}>
            <div className={`${EYEBROW} mb-3`}>{t.yourCode}</div>
            <div className="flex flex-wrap items-center gap-4">
              <span className="km-display text-[clamp(32px,6vw,60px)] leading-none tracking-wide text-[#F2EDE3] break-all">{code}</span>
              <button onClick={() => void doCopy(code, "code")} className={BTN_GHOST}>
                {copied === "code" ? t.copied : t.copy}
              </button>
            </div>
            {shareUrl && (
              <div className="mt-6 pt-5 border-t border-[rgba(242,237,227,0.10)]">
                <div className="km-mono-eyebrow text-[#F2EDE3]/45 mb-2">{t.shareLink}</div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input readOnly value={shareUrl} onFocus={(e) => e.currentTarget.select()} aria-label={t.shareLink} className={`${INPUT} font-mono sm:flex-1`} />
                  <div className="flex gap-2 shrink-0">
                    <button onClick={() => void doCopy(shareUrl, "link")} className={BTN_PRIMARY}>
                      {copied === "link" ? t.copied : t.copy}
                    </button>
                    {canShare && (
                      <button onClick={() => void doShare()} className={BTN_GHOST}>{t.share}</button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-px bg-[rgba(242,237,227,0.10)] border border-[rgba(242,237,227,0.10)]">
            {[
              { label: t.friends, value: num(data.stats.friends) },
              { label: t.pending, value: num(data.stats.tokensPending) },
              { label: t.earned, value: num(data.stats.tokensEarned) },
            ].map((s) => (
              <div key={s.label} className="bg-[#0E0E0E] p-5">
                <div className="km-mono-eyebrow text-[#F2EDE3]/45 mb-1">{s.label}</div>
                <div className="km-display text-3xl text-[#F2EDE3]">{s.value}</div>
              </div>
            ))}
          </div>
          {data.stats.nextRewardAt && (
            <p className="km-mono-eyebrow text-[#F2EDE3]/55">
              {t.nextReward(new Date(data.stats.nextRewardAt).toLocaleDateString(loc))}
            </p>
          )}
        </>
      )}

      <div className={CARD}>
        <div className={`${EYEBROW} mb-3`}>{t.rulesTitle}</div>
        <ul className="list-disc pl-5 space-y-1.5 text-sm text-[#F2EDE3]/75">
          {t.rules(cfg.discountPct, tok, cfg.holdDays).map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
