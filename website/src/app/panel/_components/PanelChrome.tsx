"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { signOut } from "next-auth/react";
import PanelLangSwitcher from "@/components/PanelLangSwitcher";
import { type Locale, localePath } from "@/lib/i18n";
import { fetchJson } from "../_lib/fetchJson";
import { DATE_LOCALE, tabPath } from "../_lib/constants";
import type { PanelDict } from "../_lib/panelDict";
import type { ReturnNotice, TabId } from "../_lib/types";

// Stałe elementy panelu wokół zakładek: nagłówek, powitanie, pasek zakładek,
// banery (aktualizacja firmware, powrót z płatności).

export function PanelHeader({
  t,
  lang,
  setLang,
  email,
}: {
  t: PanelDict;
  lang: Locale;
  setLang: (l: Locale) => void;
  email: string | null | undefined;
}) {
  return (
    <header className="sticky top-0 z-40 bg-[#0B0B0B]/85 backdrop-blur-md border-b border-[rgba(242,237,227,0.10)]">
      <div className="mx-auto max-w-[1400px] px-5 lg:px-10">
        <div className="flex items-center justify-between h-16">
          <Link href="/" className="flex items-baseline gap-3">
            <span className="km-display text-[26px] tracking-tight leading-none text-[#F2EDE3]">
              Kalk<span className="italic text-[#D8FF3D]">Mate</span>
            </span>
            <span className="km-mono-eyebrow text-[#F2EDE3]/40 hidden sm:inline">
              /panel
            </span>
          </Link>
          <div className="flex items-center gap-4">
            <span className="hidden md:inline-flex items-center gap-2 km-mono-eyebrow text-[#F2EDE3]/55">
              <span className="w-1.5 h-1.5 bg-[#D8FF3D] rounded-full km-blink" />
              {email}
            </span>
            <PanelLangSwitcher lang={lang} setLang={setLang} />
            <button
              onClick={() => signOut({ callbackUrl: "/" })}
              className="km-mono-eyebrow text-[#F2EDE3]/70 hover:text-[#FF4D2E] px-3 py-1.5 border border-[rgba(242,237,227,0.18)] hover:border-[#FF4D2E] transition-colors"
            >
              {t.logout}
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}

export function PanelHeading({ t, displayName }: { t: PanelDict; displayName: string }) {
  return (
    <div className="mb-6 md:mb-10 lg:mb-14 grid lg:grid-cols-12 gap-4 md:gap-8 items-end">
      <div className="lg:col-span-8">
        <p className="km-mono-eyebrow text-[#D8FF3D]">{t.yourPanel}</p>
        <h1 className="km-display text-[clamp(40px,7vw,96px)] mt-3">
          {t.greeting(<span key="name" className="italic text-[#D8FF3D]">{displayName}</span>)}
        </h1>
      </div>
      <div className="lg:col-span-4 km-mono-eyebrow text-[#F2EDE3]/45 lg:text-right">
        <p>PANEL{process.env.NEXT_PUBLIC_APP_VERSION ? ` · v${process.env.NEXT_PUBLIC_APP_VERSION}` : ""}</p>
        <p className="mt-1 text-[#F2EDE3]/30">{t.sessionActive}</p>
      </div>
    </div>
  );
}

export function PanelTabBar({
  t,
  activeTab,
  onSelect,
}: {
  t: PanelDict;
  activeTab: TabId;
  onSelect: (tab: TabId) => void;
}) {
  const tabs: { id: TabId; n: string; label: string }[] = [
    { id: "orders", n: "01", label: t.tabsOrders },
    { id: "chat", n: "02", label: t.tabsChat },
    { id: "ai", n: "03", label: t.tabsAi },
    { id: "calculator", n: "04", label: t.tabsCalculator },
    { id: "notes", n: "05", label: t.tabsNotes },
    { id: "tests", n: "06", label: t.tabsTests },
    { id: "affiliate", n: "07", label: t.tabsAffiliate },
    { id: "referral", n: "08", label: t.tabsReferral },
    { id: "settings", n: "09", label: t.tabsSettings },
  ];
  return (
    <div className="mb-6 md:mb-10 border-y border-[rgba(242,237,227,0.10)]">
      <nav className="flex overflow-x-auto km-no-scrollbar">
        {tabs.map((tab, i) => (
          // Prawdziwy link (środkowy klik / nowa karta / kopiuj adres działa);
          // zwykły klik przełącza zakładkę bez przeładowania (pushState w PanelApp).
          <a
            key={tab.id}
            href={tabPath(tab.id)}
            aria-current={activeTab === tab.id ? "page" : undefined}
            onClick={(e) => {
              if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              onSelect(tab.id);
            }}
            className={`relative group flex items-baseline gap-2.5 px-4 md:px-5 py-3 md:py-4 whitespace-nowrap transition-colors ${
              i > 0 ? "border-l border-[rgba(242,237,227,0.10)]" : ""
            } ${
              activeTab === tab.id
                ? "bg-[#0E0E0E] text-[#F2EDE3]"
                : "text-[#F2EDE3]/60 hover:text-[#F2EDE3] hover:bg-[#0E0E0E]/50"
            }`}
          >
            <span className={`km-mono-eyebrow ${activeTab === tab.id ? "text-[#D8FF3D]" : "text-[#F2EDE3]/35"}`}>
              {tab.n}
            </span>
            <span className="text-[14.5px]">{tab.label}</span>
            {activeTab === tab.id && (
              <span className="absolute left-0 right-0 -bottom-px h-px bg-[#D8FF3D]" />
            )}
          </a>
        ))}
      </nav>
    </div>
  );
}

type FwUpdate = { targetVersion: string | null; deadline: number | null };

// Wymagana aktualizacja firmware (kampania z /admin/aktualizacje). Błąd = brak banera.
export function FwUpdateBanner({ t, lang }: { t: PanelDict; lang: Locale }) {
  const [fwUpd, setFwUpd] = useState<FwUpdate | null>(null);
  useEffect(() => {
    const ac = new AbortController();
    void (async () => {
      const r = await fetchJson<{ needed?: boolean; targetVersion?: unknown; deadline?: unknown }>(
        "/api/user/fw-update-status", { cache: "no-store", signal: ac.signal }
      );
      if (r.aborted || !r.ok || r.data?.needed !== true) return;
      setFwUpd({
        targetVersion: typeof r.data.targetVersion === "string" ? r.data.targetVersion : null,
        deadline: typeof r.data.deadline === "number" ? r.data.deadline : null,
      });
    })();
    return () => ac.abort();
  }, []);

  if (!fwUpd) return null;
  return (
    <div role="alert" className="mb-6 flex flex-col sm:flex-row sm:items-center gap-3 border border-[#FFB800]/40 bg-[#FFB800]/[0.06] p-3 sm:p-4">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-[#FFB800]">
          {t.fwUpdTitle(
            fwUpd.deadline != null
              ? new Date(fwUpd.deadline).toLocaleDateString(DATE_LOCALE[lang], {
                  day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Warsaw",
                })
              : "—",
          )}
          {fwUpd.targetVersion && <span className="ml-2 km-mono-eyebrow text-[#FFB800]/70">→ v{fwUpd.targetVersion}</span>}
        </p>
        <p className="mt-1 text-sm text-[#F2EDE3]/70">{t.fwUpdBody}</p>
      </div>
      <Link
        href={`${localePath(lang, "/pomoc")}#ota`}
        className="km-mono-eyebrow shrink-0 self-start sm:self-center px-3 py-1.5 border border-[#FFB800]/50 text-[#FFB800] hover:bg-[#FFB800]/10 transition-colors"
      >
        {t.fwUpdLink} ↗
      </Link>
    </div>
  );
}

// Powrót z płatności (Stripe / Przelewy24)
export function ReturnNoticeBanner({ t, notice, onDismiss }: { t: PanelDict; notice: ReturnNotice; onDismiss: () => void }) {
  const ok = notice.endsWith("success");
  return (
    <div
      role="status"
      className={`mb-6 flex items-start justify-between gap-3 border p-3 ${
        ok ? "border-[#D8FF3D]/40 bg-[#D8FF3D]/[0.06]" : "border-[#FFB800]/40 bg-[#FFB800]/[0.06]"
      }`}
    >
      <p className={`text-sm ${ok ? "text-[#D8FF3D]" : "text-[#FFB800]"}`}>
        {notice === "tokens_success" ? t.returnTokensSuccess : t.returnTokensCancelled}
      </p>
      <button
        onClick={onDismiss}
        className="km-mono-eyebrow text-[#F2EDE3]/60 hover:text-[#F2EDE3] shrink-0"
      >
        {t.dismiss} ×
      </button>
    </div>
  );
}
