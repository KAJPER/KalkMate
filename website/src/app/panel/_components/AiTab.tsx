"use client";

import { deviceSwitchLockedText } from "@/lib/deviceSwitchText";
import { useEffect, useState } from "react";
import { TOKEN_PACKS } from "@/lib/tokenPacks";
import { sendJson } from "../_lib/fetchJson";
import { usePanel, usePanelState } from "../_lib/panelStore";
import { AI, AI_FETCH, loadAiSettings } from "../_lib/aiSettings";
import { CALC_FETCH } from "../_lib/calcData";
import { DATE_LOCALE, LICENSE_TOKENS, TOKEN_REFERENCE, formatTokens } from "../_lib/constants";
import { errText } from "../_lib/errors";
import type { AiMode, AiModel, Msg } from "../_lib/types";

// Zakładka "AI": saldo tokenów, kod z pudełka, zakup tokenów, model i tryb AI.

const EMPTY_MODELS: AiModel[] = [];

// Kolor plakietki mnożnika kosztu modelu (×1 tani … ×6+ drogi).
function costTone(m: number) {
  return m >= 6 ? "bg-red-500/10 text-red-400" : m >= 2 ? "bg-yellow-500/10 text-yellow-400" : "bg-emerald-500/10 text-emerald-400";
}

export default function AiTab() {
  const { store } = usePanel();

  // Wejście w zakładkę: dociągnij ustawienia + saldo, jeśli starsze niż FRESH_MS
  // (saldo zmienia się po każdym zadaniu). Wyjście przerywa żądanie w toku.
  useEffect(() => {
    if (store.isFresh(AI_FETCH)) return;
    const ac = store.begin(AI_FETCH);
    void loadAiSettings(store, ac);
    return () => ac.abort();
  }, [store]);

  return (
    <div className="km-panel-fade space-y-5 max-w-3xl">
      <TokenUsageCard />
      <LicenseRedeemCard />
      <BuyTokensCard />
      <AiModelCard />
      <AiModeCard />
    </div>
  );
}

// === LICZNIK TOKENÓW ===
function TokenUsageCard() {
  const { store, t, lang } = usePanel();
  const [tokenBalance] = usePanelState<number | null>(AI.tokenBalance, null);
  const [aiModels] = usePanelState<AiModel[]>(AI.models, EMPTY_MODELS);
  const [aiModel] = usePanelState(AI.model, "default");
  const [aiLoadError] = usePanelState(AI.loadError, false);

  // Serwer nie zwraca puli startowej (rejestracja daje 200 tys., kod z
  // pudełka 2 mln, zakupy dowolnie dużo), więc pokazujemy SALDO, a pasek
  // liczymy względem max(saldo, 200 tys.) — bez fikcyjnego "zużyto X%".
  const loaded = tokenBalance !== null;
  const balance = tokenBalance ?? 0;
  const base = Math.max(balance, TOKEN_REFERENCE);
  const pctLeft = base > 0 ? Math.min(100, (balance / base) * 100) : 0;
  const currentModel = aiModels.find((m) => m.id === aiModel);
  const multiplier = currentModel?.costMultiplier ?? 4;
  // Szacowana liczba zadań maturalnych (typowe zadanie: ~800 realnych tokenów wejście+wyjście)
  const avgRealTokensPerTask = 800;
  const avgEffectiveTokensPerTask = Math.ceil(avgRealTokensPerTask * multiplier);
  const tasksLeft = Math.floor(balance / avgEffectiveTokensPerTask);
  const tasksTotal = Math.floor(LICENSE_TOKENS / avgEffectiveTokensPerTask);
  const barColor =
    balance < TOKEN_REFERENCE * 0.1 ? "#FF4D2E" : balance < TOKEN_REFERENCE * 0.3 ? "#FFB800" : "#D8FF3D";

  return (
    <div className="bg-[#0E0E0E] p-4 sm:p-6 border border-[rgba(242,237,227,0.10)]">
      <div className="km-mono-eyebrow text-[#D8FF3D] mb-3">{t.tokenUsage}</div>

      {aiLoadError && (
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <p className="text-sm text-[#FF4D2E]">{t.aiLoadFailed}</p>
          <button
            onClick={() => void loadAiSettings(store)}
            className="km-mono-eyebrow px-3 py-1 border border-[rgba(242,237,227,0.20)] text-[#F2EDE3]/80 hover:border-[#D8FF3D] hover:text-[#D8FF3D] transition-colors"
          >
            {t.retry}
          </button>
        </div>
      )}

      {/* Saldo + pasek */}
      <div className="mb-4">
        <div className="flex items-end justify-between mb-1.5">
          <div>
            <span className="text-2xl font-bold" style={{ color: loaded ? barColor : undefined }}>
              {loaded ? formatTokens(balance) : "…"}
            </span>
            <span className="text-sm text-[#F2EDE3]/40 ml-1.5">{t.effectiveTokens}</span>
          </div>
        </div>
        <div className="w-full bg-[#1a1a1a] h-2 border border-[rgba(242,237,227,0.08)]">
          <div
            className="h-full transition-all duration-700"
            style={{ width: `${loaded ? pctLeft : 0}%`, backgroundColor: barColor }}
          />
        </div>
        <div className="flex justify-between mt-1">
          <span className="km-mono-eyebrow text-[#F2EDE3]/30">{t.remaining}</span>
        </div>
      </div>

      {/* Szacunkowa liczba zadań */}
      <div className="grid grid-cols-2 gap-3 mb-4">
        <div className="bg-[#141414] border border-[rgba(242,237,227,0.08)] p-3">
          <div className="km-mono-eyebrow text-[#F2EDE3]/40 mb-0.5">{t.tasksLeftLabel}</div>
          <div className="text-xl font-bold text-[#D8FF3D]">
            {loaded ? `~${tasksLeft.toLocaleString(DATE_LOCALE[lang])}` : "…"}
          </div>
          <div className="text-xs text-[#F2EDE3]/40 mt-0.5">{t.maturaTasks}</div>
        </div>
        <div className="bg-[#141414] border border-[rgba(242,237,227,0.08)] p-3">
          <div className="km-mono-eyebrow text-[#F2EDE3]/40 mb-0.5">{t.perLicenseLabel}</div>
          <div className="text-xl font-bold text-[#F2EDE3]">
            ~{tasksTotal.toLocaleString(DATE_LOCALE[lang])}
          </div>
          <div className="text-xs text-[#F2EDE3]/40 mt-0.5">{t.forModel(currentModel?.label ?? t.defaultModel)}</div>
        </div>
      </div>

      {/* Tabelka kosztów modeli */}
      <div className="border border-[rgba(242,237,227,0.08)] mb-3">
        <div className="flex items-center gap-2 px-3 py-2 border-b border-[rgba(242,237,227,0.08)] bg-[#141414]">
          <span className="km-mono-eyebrow text-[#F2EDE3]/40 text-[10px]">{t.modelPerformance}</span>
        </div>
        <div className="divide-y divide-[rgba(242,237,227,0.05)]">
          {aiModels.map((m) => {
            const eff = Math.ceil(avgRealTokensPerTask * m.costMultiplier);
            const tasks = Math.floor(LICENSE_TOKENS / eff);
            const isCurrent = m.id === aiModel;
            return (
              <div
                key={m.id}
                className={`flex items-center justify-between px-3 py-2 ${isCurrent ? "bg-[#D8FF3D]/5" : ""}`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {isCurrent && <span className="w-1.5 h-1.5 bg-[#D8FF3D] rounded-full flex-shrink-0" />}
                  <span className={`text-xs truncate ${isCurrent ? "text-[#D8FF3D] font-medium" : "text-[#F2EDE3]/60"}`}>
                    {m.label}
                  </span>
                </div>
                <div className="flex items-center gap-3 flex-shrink-0">
                  <span className={`km-mono-eyebrow text-[10px] px-1.5 py-0.5 ${costTone(m.costMultiplier)}`}>
                    ×{m.costMultiplier}
                  </span>
                  <span className={`text-xs font-bold w-24 text-right ${isCurrent ? "text-[#D8FF3D]" : "text-[#F2EDE3]/50"}`}>
                    ~{tasks.toLocaleString(DATE_LOCALE[lang])} {t.tasksAbbr}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <p className="text-xs text-[#F2EDE3]/30">
        {t.tokenEstimateNote}
      </p>
    </div>
  );
}

// === KOD Z PUDEŁKA: +2 MLN TOKENÓW ===
function LicenseRedeemCard() {
  const { store, t, lang } = usePanel();
  const [licenseCode, setLicenseCode] = usePanelState("ai.licenseCode", "");
  const [redeemingLicense, setRedeemingLicense] = usePanelState("ai.redeeming", false);
  const [redeemResult, setRedeemResult] = usePanelState<Msg | null>("ai.redeemResult", null);

  const handleRedeemLicense = async () => {
    if (!licenseCode.trim()) {
      setRedeemResult({ ok: false, text: t.enterLicenseCode });
      return;
    }
    if (store.get<boolean>("ai.redeeming")) return;
    setRedeemingLicense(true);
    setRedeemResult(null);
    try {
      // { ok, tokensGranted, tokenBalance, message } — ponowna aktywacja: tokensGranted 0 + message.
      const r = await sendJson<{ tokensGranted?: unknown; tokenBalance?: unknown; message?: unknown; deviceSwitchLockedUntil?: string }>(
        "/api/user/license/claim", "POST", { code: licenseCode.trim() }
      );
      if (!r.ok) {
        setRedeemResult({
          ok: false,
          text: r.status === 0 || (r.notJson && r.status !== 401) ? t.licenseRedeemError : errText(t, r, t.licenseRedeemFailed),
        });
        return;
      }
      const granted = typeof r.data?.tokensGranted === "number" ? r.data.tokensGranted : 0;
      const balance = typeof r.data?.tokenBalance === "number" ? r.data.tokenBalance : null;
      const message = typeof r.data?.message === "string" && r.data.message ? r.data.message : null;
      if (balance !== null) store.set(AI.tokenBalance, balance);
      const redeemed =
        granted > 0
          ? t.licenseTokensAdded(granted.toLocaleString(DATE_LOCALE[lang]), formatTokens(balance ?? granted))
          : message ?? t.licenseRedeemed;
      const lockedUntil = r.data?.deviceSwitchLockedUntil;
      setRedeemResult({
        ok: true,
        text: lockedUntil ? `${redeemed} ${deviceSwitchLockedText(lang, lockedUntil)}` : redeemed,
      });
      setLicenseCode("");
      if (balance === null) void loadAiSettings(store);
      // Kod przypisuje się do konta — dane zakładki Kalkulator odśwież przy następnym wejściu.
      store.invalidate(CALC_FETCH);
    } finally {
      setRedeemingLicense(false);
    }
  };

  return (
    <div className="bg-[#0E0E0E] p-6 border border-[rgba(242,237,227,0.10)]">
      <div className="km-mono-eyebrow text-[#D8FF3D] mb-1">/ {t.redeemHeading}</div>
      <p className="text-sm text-[#F2EDE3]/55 mb-4">{t.redeemDesc}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleRedeemLicense();
        }}
        className="flex flex-col sm:flex-row gap-3"
      >
        <input
          type="text"
          value={licenseCode}
          onChange={(e) => setLicenseCode(e.target.value)}
          placeholder={t.licenseCodePlaceholder}
          autoComplete="off"
          className="flex-1 px-4 py-3 bg-[#0B0B0B] border border-[rgba(242,237,227,0.18)] focus:outline-none focus:border-[#D8FF3D] text-sm font-mono text-[#F2EDE3] placeholder:text-[#F2EDE3]/25 transition-colors"
          disabled={redeemingLicense}
        />
        <button
          type="submit"
          disabled={!licenseCode.trim() || redeemingLicense}
          className="px-6 py-3 km-mono-eyebrow bg-[#D8FF3D] hover:bg-[#F2EDE3] text-[#0B0B0B] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {redeemingLicense ? t.redeeming : t.redeem}
        </button>
      </form>
      {redeemResult && (
        <p
          role="status"
          className={`mt-3 text-sm ${redeemResult.ok ? "text-[#D8FF3D]" : "text-[#FF4D2E]"}`}
        >
          {redeemResult.text}
        </p>
      )}
    </div>
  );
}

// === SKLEP: KUP TOKENY ===
function BuyTokensCard() {
  const { t, lang } = usePanel();
  // Lokalny stan: blokada przycisków do czasu przekierowania na bramkę.
  const [buyingPack, setBuyingPack] = useState<string | null>(null);
  const [buyCurrency, setBuyCurrency] = usePanelState<"pln" | "eur">("ai.buyCurrency", "pln");

  // Powrót przyciskiem "wstecz" z bramki płatności (bfcache) — odblokuj przyciski.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) setBuyingPack(null);
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  const buyTokens = async (packId: string) => {
    if (buyingPack) return;
    setBuyingPack(packId);
    const r = await sendJson<{ url?: unknown }>("/api/tokens/checkout", "POST", { packId, currency: buyCurrency });
    const url = r.ok && typeof r.data?.url === "string" ? r.data.url : null;
    if (url) {
      // Bez resetu stanu — przycisk zostaje zablokowany aż do przekierowania.
      window.location.assign(url);
      return;
    }
    alert(errText(t, r, t.alertPaymentStart));
    setBuyingPack(null);
  };

  return (
    <div className="bg-[#0E0E0E] p-6 border border-[rgba(242,237,227,0.10)]">
      <div className="flex items-center justify-between gap-3 mb-1">
        <div className="km-mono-eyebrow text-[#D8FF3D]">{t.buyTokens}</div>
        <div className="inline-flex items-center border border-[rgba(242,237,227,0.18)] shrink-0">
          {(["pln", "eur"] as const).map((c) => (
            <button
              key={c}
              onClick={() => setBuyCurrency(c)}
              className={`km-mono-eyebrow text-[11px] px-2.5 py-1 transition-colors ${
                buyCurrency === c ? "bg-[#D8FF3D] text-[#0B0B0B]" : "text-[#F2EDE3]/55 hover:text-[#F2EDE3]"
              }`}
            >
              {c.toUpperCase()}
            </button>
          ))}
        </div>
      </div>
      <p className="text-sm text-[#F2EDE3]/55 mb-4">
        {t.buyTokensDesc}
      </p>
      <div className="grid sm:grid-cols-3 gap-3">
        {TOKEN_PACKS.map((p) => (
          <div
            key={p.id}
            className={`relative border p-4 flex flex-col ${
              p.popular ? "border-[#D8FF3D]" : "border-[rgba(242,237,227,0.18)]"
            }`}
          >
            {p.popular && (
              <span className="absolute -top-2 left-3 km-mono-eyebrow text-[10px] bg-[#D8FF3D] text-[#0B0B0B] px-1.5 py-0.5">
                {t.popular}
              </span>
            )}
            <div className="text-lg font-bold text-[#F2EDE3]">{t.packLabel(p.tokens)}</div>
            <div className="text-3xl font-bold text-[#D8FF3D] mt-1">
              {buyCurrency === "pln"
                ? <>{(p.priceGrosze / 100).toFixed(0)}<span className="text-base text-[#F2EDE3]/50"> zł</span></>
                : <>{(p.priceEurCents / 100).toFixed(0)}<span className="text-base text-[#F2EDE3]/50"> EUR</span></>}
            </div>
            <div className="text-xs text-[#F2EDE3]/40 mt-1 mb-3">
              ~{Math.floor(p.tokens / 3200).toLocaleString(DATE_LOCALE[lang])} {t.maturaTasksApprox}
            </div>
            <button
              onClick={() => void buyTokens(p.id)}
              disabled={buyingPack !== null}
              className="mt-auto px-4 py-2 km-mono-eyebrow bg-[#D8FF3D] hover:bg-[#F2EDE3] text-[#0B0B0B] disabled:opacity-50 transition-colors"
            >
              {buyingPack === p.id ? t.redirecting : t.buy}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

// Zapis modelu / trybu (PATCH). Wspólny dla kart "Model AI" i "Tryb AI".
function useSaveAiSettings() {
  const { store, t } = usePanel();
  return async (patch: { aiModel?: string; aiMode?: AiMode }) => {
    if (store.get<boolean>(AI.saving)) return;
    store.set(AI.saving, true);
    try {
      const r = await sendJson("/api/user/ai-settings", "PATCH", patch);
      if (!r.ok) {
        alert(errText(t, r, t.alertSaveFailed));
        return;
      }
      if (patch.aiModel !== undefined) store.set(AI.model, patch.aiModel);
      if (patch.aiMode !== undefined) {
        store.set(AI.mode, patch.aiMode);
        store.set(AI.promptOpen, false);
      }
    } finally {
      store.set(AI.saving, false);
    }
  };
}

// === MODEL AI ===
function AiModelCard() {
  const { t } = usePanel();
  const [aiModels] = usePanelState<AiModel[]>(AI.models, EMPTY_MODELS);
  const [aiModel] = usePanelState(AI.model, "default");
  const [aiSaving] = usePanelState(AI.saving, false);
  const saveAiSettings = useSaveAiSettings();

  return (
    <div className="bg-[#0E0E0E] p-6 border border-[rgba(242,237,227,0.10)]">
      <div className="km-mono-eyebrow text-[#D8FF3D] mb-1">{t.aiModelHeading}</div>
      <p className="text-sm text-[#F2EDE3]/55 mb-4">
        {t.aiModelDesc}
      </p>
      <div className="grid sm:grid-cols-2 gap-2">
        {aiModels.map((m) => (
          <button
            key={m.id}
            onClick={() => void saveAiSettings({ aiModel: m.id })}
            disabled={aiSaving}
            className={`text-left px-4 py-3 border transition-colors disabled:opacity-50 ${
              aiModel === m.id
                ? "border-[#D8FF3D] bg-[#D8FF3D]/10"
                : "border-[rgba(242,237,227,0.18)] hover:border-[rgba(242,237,227,0.40)]"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className={`font-medium text-sm ${aiModel === m.id ? "text-[#D8FF3D]" : "text-[#F2EDE3]"}`}>{m.label}</span>
              <div className="flex items-center gap-1.5 flex-shrink-0">
                <span className={`km-mono-eyebrow text-[10px] px-1.5 py-0.5 ${costTone(m.costMultiplier)}`}>
                  ×{m.costMultiplier}
                </span>
                <span className="km-mono-eyebrow text-[#F2EDE3]/40 text-[10px]">{m.provider}</span>
              </div>
            </div>
            {m.note && <div className="text-xs text-[#F2EDE3]/45 mt-1">{m.note}</div>}
          </button>
        ))}
      </div>
    </div>
  );
}

const MODE_ON = "border-[#D8FF3D] bg-[#D8FF3D]/10 text-[#D8FF3D]";
const MODE_OFF = "border-[rgba(242,237,227,0.20)] text-[#F2EDE3]/60 hover:text-[#F2EDE3] hover:border-[rgba(242,237,227,0.40)]";

// === TRYB AI (Egzamin / Czysty / Własny prompt) ===
function AiModeCard() {
  const { store, t } = usePanel();
  const [aiMode] = usePanelState<AiMode>(AI.mode, "matura");
  const [aiCustomPrompt] = usePanelState(AI.customPrompt, "");
  const [aiPromptDraft, setAiPromptDraft] = usePanelState(AI.promptDraft, "");
  const [aiPromptMax] = usePanelState(AI.promptMax, 4000);
  // aiPromptOpen = edytor widoczny (po kliknięciu "Własny" zanim prompt zapisany).
  const [aiPromptOpen, setAiPromptOpen] = usePanelState(AI.promptOpen, false);
  const [aiPromptMsg, setAiPromptMsg] = usePanelState<Msg | null>(AI.promptMsg, null);
  const [aiSaving] = usePanelState(AI.saving, false);
  const saveAiSettings = useSaveAiSettings();

  // Zapis własnego promptu = od razu włącza tryb "custom" (pusty prompt -> serwer
  // wraca do trybu Egzamin).
  const saveCustomPrompt = async () => {
    if (store.get<boolean>(AI.saving)) return;
    const prompt = aiPromptDraft.trim();
    setAiPromptMsg(null);
    store.set(AI.saving, true);
    try {
      const r = await sendJson("/api/user/ai-settings", "PATCH",
        prompt ? { aiCustomPrompt: prompt, aiMode: "custom" } : { aiCustomPrompt: "" });
      if (!r.ok) {
        setAiPromptMsg({ ok: false, text: errText(t, r, t.alertSaveFailed) });
        return;
      }
      store.set(AI.customPrompt, prompt);
      setAiPromptDraft(prompt);
      // Aktualny tryb ze store (nie z domknięcia sprzed zapisu).
      store.set<AiMode>(AI.mode, (cur) => (prompt ? "custom" : cur === "custom" ? "matura" : cur));
      setAiPromptOpen(false);
      setAiPromptMsg({ ok: true, text: t.customPromptSaved });
    } finally {
      store.set(AI.saving, false);
    }
  };

  const customActive = aiMode === "custom" || aiPromptOpen;

  return (
    <div className="bg-[#0E0E0E] p-6 border border-[rgba(242,237,227,0.10)]">
      <div className="km-mono-eyebrow text-[#D8FF3D] mb-3">{t.aiModeHeading}</div>
      <div className="flex flex-wrap gap-2 mb-2">
        <button
          onClick={() => void saveAiSettings({ aiMode: "matura" })}
          disabled={aiSaving}
          className={`km-mono-eyebrow px-4 py-2 border transition-colors disabled:opacity-50 ${aiMode === "matura" ? MODE_ON : MODE_OFF}`}
          title={t.maturaCkeTitle}
        >
          {t.maturaCke}
        </button>
        <button
          onClick={() => void saveAiSettings({ aiMode: "raw" })}
          disabled={aiSaving}
          className={`km-mono-eyebrow px-4 py-2 border transition-colors disabled:opacity-50 ${aiMode === "raw" ? MODE_ON : MODE_OFF}`}
          title={t.rawAiTitle}
        >
          {t.rawAi}
        </button>
        <button
          onClick={() => {
            setAiPromptMsg(null);
            if (aiCustomPrompt) void saveAiSettings({ aiMode: "custom" });
            else setAiPromptOpen(true);
          }}
          disabled={aiSaving}
          className={`km-mono-eyebrow px-4 py-2 border transition-colors disabled:opacity-50 ${customActive ? MODE_ON : MODE_OFF}`}
          title={t.customAiTitle}
        >
          {t.customAi}
        </button>
      </div>
      <div className="text-xs text-[#F2EDE3]/45">
        {customActive ? t.customModeDesc : aiMode === "raw" ? t.rawModeDesc : t.maturaModeDesc}
      </div>
      {customActive && (
        <div className="mt-4">
          <textarea
            value={aiPromptDraft}
            onChange={(e) => { setAiPromptDraft(e.target.value); setAiPromptMsg(null); }}
            placeholder={t.customPromptPlaceholder}
            maxLength={aiPromptMax}
            rows={8}
            className="w-full px-3 py-2.5 bg-[#0B0B0B] border border-[rgba(242,237,227,0.15)] focus:outline-none focus:border-[#D8FF3D] text-sm font-mono text-[#F2EDE3] placeholder:text-[#F2EDE3]/30 transition-colors resize-y"
          />
          <p className="text-xs text-[#F2EDE3]/45 mt-2">{t.customPromptHint}</p>
          <div className="flex justify-between items-center gap-3 mt-3">
            <div className="text-xs text-[#F2EDE3]/60">
              {aiPromptDraft.length}/{aiPromptMax}
              {aiPromptMsg && (
                <span className={`ml-3 ${aiPromptMsg.ok ? "text-emerald-400" : "text-[#FF4D2E]"}`}>{aiPromptMsg.text}</span>
              )}
            </div>
            <button
              onClick={() => {
                if (!aiPromptDraft.trim() && !aiCustomPrompt) {
                  setAiPromptMsg({ ok: false, text: t.customPromptNeedText });
                  return;
                }
                void saveCustomPrompt();
              }}
              disabled={aiSaving || (aiPromptDraft.trim() === aiCustomPrompt && aiMode === "custom")}
              className="px-4 py-2 km-mono-eyebrow bg-[#D8FF3D] hover:bg-[#F2EDE3] text-[#0B0B0B] disabled:opacity-50 transition-colors"
            >
              {t.customPromptSave}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
