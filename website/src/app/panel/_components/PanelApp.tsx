"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { usePanelLang } from "@/lib/usePanelLang";
import { PANEL_DICT, type PanelDict } from "../_lib/panelDict";
import { PanelProvider, PanelStore, type PanelContextValue } from "../_lib/panelStore";
import { AI_FETCH, loadAiSettings } from "../_lib/aiSettings";
import { canonicalPanelUrl, readLegacyParams, tabFromPath, tabPath, type LegacyUrlState } from "../_lib/constants";
import type { ReturnNotice, TabId } from "../_lib/types";
import { FwUpdateBanner, PanelHeader, PanelHeading, PanelTabBar, ReturnNoticeBanner } from "./PanelChrome";
import OrdersTab from "./OrdersTab";
import ChatTab from "./ChatTab";
import AiTab from "./AiTab";
import CalcSection from "./CalcSection";
import SettingsTab from "./SettingsTab";

// Panel klienta (/panel i /panel/[tab]) — cienka powłoka: sesja, język, pasek zakładek, banery.
// Każda zakładka (_components/*Tab.tsx) ma własny stan i sama pobiera dane,
// gdy jest widoczna; stan przeżywający przełączanie zakładek trzyma PanelStore
// (_lib/panelStore.tsx), razem z cache "świeżości" danych (FRESH_MS).

// Zakladka programu partnerskiego (z wlasnymi tlumaczeniami) — dopiero po wejsciu.
const AffiliateTab = dynamic(() => import("./AffiliateTab"), {
  ssr: false,
  loading: () => <div className="h-4 w-24 bg-[#F2EDE3]/10 animate-pulse" />,
});

// Zakladka "Polec znajomemu" (lib/affiliates.ts, sekcja referral) — dopiero po wejsciu.
const ReferralTab = dynamic(() => import("./ReferralTab"), {
  ssr: false,
  loading: () => <div className="h-4 w-24 bg-[#F2EDE3]/10 animate-pulse" />,
});

// Adres → zakładka. Ścieżka (/panel/czat) jest źródłem prawdy; stare
// parametry (?tab=…, powrót z płatności ?tokens=…) mają pierwszeństwo
// i są potem zamieniane na adres ścieżkowy (replaceState).
function readInitialState(fallback: TabId): LegacyUrlState & { tab: TabId } {
  if (typeof window === "undefined") return { tab: fallback, notice: null, hasParams: false };
  const legacy = readLegacyParams(window.location.search);
  return { ...legacy, tab: legacy.tab ?? tabFromPath(window.location.pathname) ?? fallback };
}

// Tytuł karty: "Zamówienia · Twój panel — KalkMate" (w języku panelu).
function tabTitle(t: PanelDict, tab: TabId): string {
  const labels: Record<TabId, string> = {
    orders: t.tabsOrders,
    chat: t.tabsChat,
    ai: t.tabsAi,
    calculator: t.tabsCalculator,
    notes: t.tabsNotes,
    tests: t.tabsTests,
    affiliate: t.tabsAffiliate,
    referral: t.tabsReferral,
    settings: t.tabsSettings,
  };
  const panel = t.yourPanel.replace(/^\[[^\]]*\]\s*·\s*/, "");
  return `${labels[tab]} · ${panel.charAt(0).toUpperCase()}${panel.slice(1)} — KalkMate`;
}

export default function PanelApp({ initialTab }: { initialTab: TabId }) {
  const { lang, setLang } = usePanelLang();
  const t = PANEL_DICT[lang];
  const { data: session, status } = useSession();
  // Efekty zależą od tej wartości (a nie od obiektu session, który next-auth
  // podmienia np. przy powrocie do karty) — inaczej każdy focus = refetch wszystkiego.
  const authed = status === "authenticated";
  const router = useRouter();

  // Adres czytamy raz, przy pierwszym renderze klienta. Podczas hydracji panel
  // i tak pokazuje ekran ładowania (sesja jeszcze nieznana), więc stan
  // początkowy nie wpływa na HTML z serwera.
  const [urlState] = useState(() => readInitialState(initialTab));
  const [activeTab, setActiveTab] = useState<TabId>(urlState.tab);
  const [returnNotice, setReturnNotice] = useState<ReturnNotice | null>(urlState.notice);

  // Stan panelu przeżywający przełączanie zakładek; żyje tyle co ta strona.
  const [store] = useState(() => new PanelStore());
  useEffect(() => () => store.dispose(), [store]);

  // Przełączenie zakładki = nowy wpis w historii (pushState, NIE router.push:
  // przejście /panel ↔ /panel/[tab] przez router zremontowałoby stronę i zgubiło
  // PanelStore). Next przechwytuje pushState i tylko podmienia URL w routerze.
  const selectTab = useCallback((tab: TabId) => {
    setActiveTab(tab);
    const path = tabPath(tab);
    if (window.location.pathname !== path || window.location.search) {
      window.history.pushState({ kmPanelTab: tab }, "", path + window.location.hash);
    }
  }, []);

  const ctx = useMemo<PanelContextValue>(() => ({ store, lang, t, navigate: selectTab }), [store, lang, t, selectTab]);

  // Wstecz / dalej → zakładka z adresu (spoza panelu — zostawiamy routerowi).
  useEffect(() => {
    const onPop = () => {
      const tab = tabFromPath(window.location.pathname);
      if (tab) setActiveTab(tab);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Stare parametry obsłużone — adres ścieżkowy zakładki zamiast ?tab=… itd.
  // setTimeout: efekty dzieci biegną przed efektem AppRoutera, który dopiero
  // podpina się pod history.replaceState — bez opóźnienia router Next nie
  // dowiedziałby się o nowym adresie (i przy kolejnej aktualizacji przywróciłby stary).
  useEffect(() => {
    if (!urlState.hasParams) return;
    const timer = setTimeout(() => {
      window.history.replaceState(
        { kmPanelTab: urlState.tab },
        "",
        canonicalPanelUrl(urlState.tab, window.location.search, window.location.hash)
      );
    }, 0);
    return () => clearTimeout(timer);
  }, [urlState]);

  useEffect(() => {
    document.title = tabTitle(t, activeTab);
  }, [t, activeTab]);

  // Redirect if not authenticated
  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/auth/signin");
    }
  }, [status, router]);

  // Ustawienia AI + saldo: raz po zalogowaniu (zakładka AI pilnuje świeżości sama).
  // Na zakładce AI pobiera ją AiTab — bez podwójnego żądania; wyjście z niej przed
  // odpowiedzią przerywa żądanie, więc wtedy pobieramy ponownie tutaj.
  const isAiTab = activeTab === "ai";
  useEffect(() => {
    if (!authed || isAiTab || store.wasFetched(AI_FETCH)) return;
    const ac = store.begin(AI_FETCH);
    void loadAiSettings(store, ac);
    return () => ac.abort();
  }, [authed, isAiTab, store]);

  // Webhook płatności dochodzi zwykle kilka sekund po powrocie — dociągnij
  // saldo jeszcze raz.
  useEffect(() => {
    if (!authed || returnNotice !== "tokens_success") return;
    const timers = [3000, 10000].map((ms) => setTimeout(() => void loadAiSettings(store), ms));
    return () => timers.forEach(clearTimeout);
  }, [authed, returnNotice, store]);

  if (status === "loading") {
    return (
      <div className="min-h-screen bg-[#0B0B0B] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-[#D8FF3D] border-t-transparent rounded-full animate-spin" />
          <p className="km-mono-eyebrow text-[#F2EDE3]/55">{t.loading}</p>
        </div>
      </div>
    );
  }

  if (!session) {
    return null;
  }

  const email = session.user?.email;
  const displayName = (session.user?.name || email?.split("@")[0] || "user").toString();

  return (
    // data-clarity-mask: nawet gdyby Clarity załadował się na /panel, nie nagrywa treści.
    <div className="min-h-screen bg-[#0B0B0B] text-[#F2EDE3]" data-clarity-mask="true">
      {/* Lekka animacja wejścia zakładki w CSS (zamiast framer-motion/AnimatePresence). */}
      <style>{`@keyframes kmPanelFade{from{opacity:0}to{opacity:1}}.km-panel-fade{animation:kmPanelFade .15s ease-out}@media (prefers-reduced-motion: reduce){.km-panel-fade{animation:none}}`}</style>
      <PanelHeader t={t} lang={lang} setLang={setLang} email={email} />

      <div className="mx-auto max-w-[1400px] px-4 sm:px-5 lg:px-10 py-6 md:py-10 lg:py-14">
        <PanelHeading t={t} displayName={displayName} />
        <PanelTabBar t={t} activeTab={activeTab} onSelect={selectTab} />
        <FwUpdateBanner t={t} lang={lang} />
        {returnNotice && <ReturnNoticeBanner t={t} notice={returnNotice} onDismiss={() => setReturnNotice(null)} />}

        {/* Tab Content */}
        <PanelProvider value={ctx}>
          {activeTab === "orders" && <OrdersTab key="orders" />}
          {activeTab === "chat" && <ChatTab key="chat" />}
          {activeTab === "ai" && <AiTab key="ai" />}
          {(activeTab === "calculator" || activeTab === "notes" || activeTab === "tests") && (
            <CalcSection tab={activeTab} />
          )}
          {activeTab === "affiliate" && (
            <div key="affiliate" className="km-panel-fade">
              <AffiliateTab lang={lang} />
            </div>
          )}
          {activeTab === "referral" && (
            <div key="referral" className="km-panel-fade">
              <ReferralTab lang={lang} />
            </div>
          )}
          {activeTab === "settings" && <SettingsTab key="settings" email={email} />}
        </PanelProvider>
      </div>
    </div>
  );
}
