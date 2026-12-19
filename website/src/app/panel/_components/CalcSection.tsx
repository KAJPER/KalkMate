"use client";

import { useEffect, useEffectEvent } from "react";
import { usePanel, usePanelState } from "../_lib/panelStore";
import { CALC, CALC_FETCH, loadCalcData } from "../_lib/calcData";
import type { CalcInfo } from "../_lib/types";
import CalculatorTab from "./CalculatorTab";
import NotesTab from "./NotesTab";
import TestsTab from "./TestsTab";

// Zakładki Kalkulator / Notatki / Sprawdziany korzystają z tych samych danych.
// Ten komponent zostaje zamontowany przy przełączaniu między nimi, więc
// przejście Kalkulator → Notatki nie przerywa ani nie powtarza pobierania.
export default function CalcSection({ tab }: { tab: "calculator" | "notes" | "tests" }) {
  const { store, t } = usePanel();

  // Tylko przy wejściu w sekcję — zmiana języka nie pobiera danych ponownie
  // (komunikaty błędów biorą aktualny słownik z useEffectEvent).
  const load = useEffectEvent(() => void loadCalcData(store, t));
  useEffect(() => {
    load();
    return () => store.abort(CALC_FETCH);
  }, [store]);

  if (tab === "calculator") return <CalculatorTab key="calculator" />;
  if (tab === "notes") return <NotesTab key="notes" />;
  return <TestsTab key="tests" />;
}

/** "Ładowanie…" przy pierwszym wczytaniu + błąd z przyciskiem ponowienia. */
export function CalcStatus() {
  const { store, t } = usePanel();
  const [calcLoading] = usePanelState(CALC.loading, false);
  const [calcInfo] = usePanelState<CalcInfo | null>(CALC.info, null);
  const [calcLoadError] = usePanelState<string | null>(CALC.loadError, null);
  return (
    <>
      {calcLoading && !calcInfo && (
        <div className="text-[#F2EDE3]/60">{t.loading}</div>
      )}
      {calcLoadError && (
        <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 border border-[#FF4D2E]/40 bg-[#FF4D2E]/[0.06] p-3">
          <p className="text-sm text-[#FF4D2E]">{calcLoadError}</p>
          <button
            onClick={() => void loadCalcData(store, t, { force: true })}
            className="km-mono-eyebrow px-3 py-1 border border-[rgba(242,237,227,0.20)] text-[#F2EDE3]/80 hover:border-[#D8FF3D] hover:text-[#D8FF3D] transition-colors"
          >
            {t.retry}
          </button>
        </div>
      )}
    </>
  );
}

/** Notatki / sprawdziany: najpierw trzeba sparować kalkulator. */
export function CalcRequired() {
  const { t } = usePanel();
  return (
    <div className="bg-[#0E0E0E] p-6 border border-[rgba(242,237,227,0.10)]">
      <p className="km-mono-eyebrow text-[#D8FF3D]">{t.calcRequired}</p>
      <p className="text-sm text-[#F2EDE3]/70 mt-2">
        {t.pairFirst(<strong className="text-[#F2EDE3]">{t.tabsCalculator}</strong>)}
      </p>
    </div>
  );
}
