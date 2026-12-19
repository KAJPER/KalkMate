"use client";

// Formularz utworzenia kodu (POST /api/user/affiliate).

import { useRef, useState } from "react";
import { sendJson } from "../../_lib/fetchJson";
import type { Dict } from "./dict";
import { apiErrorText } from "./apiError";
import { BTN_PRIMARY, CARD, EYEBROW, INPUT } from "./ui";

const CODE_RE = /^[A-Z0-9]{4,16}$/;

export function CreateCodeCard({ t, reload }: { t: Dict; reload: () => Promise<boolean> }) {
  const [codeInput, setCodeInput] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Blokada podwojnego wyslania: stan `creating` aktualizuje sie dopiero po
  // renderze, a Enter + klik w tym samym ticku przeszedlby oba.
  const inFlight = useRef(false);

  async function createCode() {
    if (inFlight.current) return;
    const code = codeInput.trim().toUpperCase();
    if (!CODE_RE.test(code)) {
      setError(t.err.format);
      return;
    }
    inFlight.current = true;
    setCreating(true);
    setError(null);
    try {
      const r = await sendJson("/api/user/affiliate", "POST", { code });
      // "exists" = kod zostal juz utworzony (np. w drugiej karcie) — wystarczy
      // wczytac dane, zamiast zostawiac uzytkownika z bledem bez wyjscia.
      if (r.ok || r.data?.reason === "exists") {
        const loaded = await reload();
        if (!loaded) setError(t.loadError);
      } else {
        setError(apiErrorText(t, r));
      }
    } finally {
      inFlight.current = false;
      setCreating(false);
    }
  }

  return (
    <div className={CARD}>
      <div className={`${EYEBROW} mb-3`}>{t.chooseCode}</div>
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={codeInput}
          onChange={(e) => {
            setCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16));
            setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") void createCode();
          }}
          placeholder={t.codePlaceholder}
          maxLength={16}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-label={t.chooseCode}
          className={`${INPUT} font-mono tracking-[0.12em] uppercase sm:flex-1`}
        />
        <button onClick={() => void createCode()} disabled={creating || codeInput.length < 4} className={`${BTN_PRIMARY} py-2.5 shrink-0`}>
          {creating ? t.creating : t.createBtn}
        </button>
      </div>
      <p className="text-xs text-[#F2EDE3]/40 mt-2">{t.codeHint}</p>
      {error && <div role="alert" className="text-xs mt-2 text-[#FF4D2E]">{error}</div>}
    </div>
  );
}
