"use client";

import { useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { usePanelLang } from "@/lib/usePanelLang";
import { PANEL_DICT } from "./_lib/panelDict";
import { PanelProvider, PanelStore, type PanelContextValue } from "./_lib/panelStore";
import { AI_FETCH, loadAiSettings } from "./_lib/aiSettings";
import { TAB_IDS } from "./_lib/constants";
import type { ReturnNotice, TabId } from "./_lib/types";
import { FwUpdateBanner, PanelHeader, PanelHeading, PanelTabBar, ReturnNoticeBanner } from "./_components/PanelChrome";
import OrdersTab from "./_components/OrdersTab";
import ChatTab from "./_components/ChatTab";
import AiTab from "./_components/AiTab";
import CalcSection from "./_components/CalcSection";
import SettingsTab from "./_components/SettingsTab";

// Panel klienta — cienka powłoka: sesja, język, pasek zakładek, banery.
// Każda zakładka (_components/*Tab.tsx) ma własny stan i sama pobiera dane,
// gdy jest widoczna; stan przeżywający przełączanie zakładek trzyma PanelStore
// (_lib/panelStore.tsx), razem z cache "świeżości" danych (FRESH_MS).

// Zakladka programu partnerskiego (z wlasnymi tlumaczeniami) — dopiero po wejsciu.
const AffiliateTab = dynamic(() => import("./_components/AffiliateTab"), {
  ssr: false,
  loading: () => <div className="h-4 w-24 bg-[#F2EDE3]/10 animate-pulse" />,
});

// Zakladka "Polec znajomemu" (lib/affiliates.ts, sekcja referral) — dopiero po wejsciu.
const ReferralTab = dynamic(() => import("./_components/ReferralTab"), {
  ssr: false,
  loading: () => <div className="h-4 w-24 bg-[#F2EDE3]/10 animate-pulse" />,
});

type UrlState = { tab: TabId | null; notice: ReturnNotice | null; hasParams: boolean };

// ?tab=<id> oraz powrót z płatności (?tokens=success…) → właściwa zakładka
// + potwierdzenie. Subskrypcje wycofane: stare linki (?subscription=…,
// ?tab=subscription) kierują na zakładkę AI/tokenów.
function readUrlState(): UrlState {
  const none: UrlState = { tab: null, notice: null, hasParams: false };
  if (typeof window === "undefined") return none;
  let sp: URLSearchParams;
  try {
    sp = new URLSearchParams(window.location.search);
  } catch {
    return none;
  }
  const tok = sp.get("tokens");
  const sub = sp.get("subscription");
  const tabParam = sp.get("tab");
  let tab: TabId | null = null;
  let notice: ReturnNotice | null = null;
  if (tok === "success") { tab = "ai"; notice = "tokens_success"; }
  else if (tok === "cancelled") { tab = "ai"; notice = "tokens_cancelled"; }
  else if (sub !== null || tabParam === "subscription") tab = "ai";
  else if (tabParam && (TAB_IDS as readonly string[]).includes(tabParam)) tab = tabParam as TabId;
  return { tab, notice, hasParams: tok !== null || sub !== null || tabParam !== null };
}

export default function PanelPage() {
  const { lang, setLang } = usePanelLang();
  const t = PANEL_DICT[lang];
  const { data: session, status } = useSession();
  // Efekty zależą od tej wartości (a nie od obiektu session, który next-auth
  // podmienia np. przy powrocie do karty) — inaczej każdy focus = refetch wszystkiego.
  const authed = status === "authenticated";
  const router = useRouter();

  // Parametry adresu czytamy raz, przy pierwszym renderze klienta. Podczas
  // hydracji panel i tak pokazuje ekran ładowania (sesja jeszcze nieznana),
  // więc stan początkowy nie wpływa na HTML z serwera.
  const [urlState] = useState(readUrlState);
  const [activeTab, setActiveTab] = useState<TabId>(() => urlState.tab ?? "orders");
  const [returnNotice, setReturnNotice] = useState<ReturnNotice | null>(urlState.notice);

  // Stan panelu przeżywający przełączanie zakładek; żyje tyle co ta strona.
  const [store] = useState(() => new PanelStore());
  useEffect(() => () => store.dispose(), [store]);

  const ctx = useMemo<PanelContextValue>(() => ({ store, lang, t, navigate: setActiveTab }), [store, lang, t]);

  // Parametry obsłużone — usuwamy je z paska adresu.
  useEffect(() => {
    if (!urlState.hasParams) return;
    const sp = new URLSearchParams(window.location.search);
    sp.delete("tokens");
    sp.delete("subscription");
    sp.delete("tab");
    const qs = sp.toString();
    window.history.replaceState(
      window.history.state,
      "",
      window.location.pathname + (qs ? `?${qs}` : "") + window.location.hash
    );
  }, [urlState]);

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
        <PanelTabBar t={t} activeTab={activeTab} onSelect={setActiveTab} />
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
