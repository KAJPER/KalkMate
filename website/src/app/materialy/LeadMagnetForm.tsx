"use client";

import { useState } from "react";
import type React from "react";

// Zapis na newsletter z lead magnetem. Kontrakt endpointu (robi go agent
// newslettera): POST /api/newsletter-signup {email, source:"lead-magnet", locale}
// → {ok:true} | {error}. PDF jest publiczny — link pokazujemy po zapisie,
// ale nie blokujemy go nikomu (zgoda musi byc dobrowolna, art. 7 ust. 4 RODO).

export default function LeadMagnetForm({ consentText, pdfUrl }: { consentText: string; pdfUrl: string }) {
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Tresc zgody bez prefiksu wersji ("v1: ...").
  const label = consentText.replace(/^v\d+:\s*/, "");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!consent) {
      setError("Zaznacz zgodę, żeby zapisać się na newsletter.");
      return;
    }
    setBusy(true);
    try {
      const r = await fetch("/api/newsletter-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), source: "lead-magnet", locale: "pl", consent: true }),
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.ok) setDone(true);
      else setError(j.error || "Nie udało się zapisać. Spróbuj ponownie.");
    } catch {
      setError("Błąd sieci — spróbuj ponownie.");
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div className="border border-[#D8FF3D]/40 bg-[#D8FF3D]/[0.06] p-6">
        <p className="km-mono-eyebrow text-[#D8FF3D] mb-2">/ GOTOWE</p>
        <p className="text-[15px] text-[#F2EDE3]/80 leading-[1.6]">
          Dziękujemy! Sprawdź skrzynkę (także folder „Oferty” / spam). PDF możesz pobrać od razu:
        </p>
        <a href={pdfUrl} download className="inline-block mt-4 px-6 py-4 km-mono-eyebrow bg-[#D8FF3D] text-[#0B0B0B] hover:bg-[#F2EDE3] transition-colors">
          Pobierz PDF →
        </a>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="km-mono-eyebrow text-[#F2EDE3]/55 block" htmlFor="lm-email">Twój e-mail</label>
      <div className="flex flex-col sm:flex-row gap-3">
        <input id="lm-email" type="email" required maxLength={254} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)}
          className="flex-1 bg-transparent border border-[rgba(242,237,227,0.18)] text-[#F2EDE3] placeholder-[#F2EDE3]/30 px-4 py-3.5 focus:outline-none focus:border-[#D8FF3D] text-[14px]"
          placeholder="imie@example.com" />
        <button type="submit" disabled={busy}
          className={`px-6 py-3.5 km-mono-eyebrow transition-colors ${busy ? "bg-[#D8FF3D]/30 text-[#0B0B0B]/50" : "bg-[#D8FF3D] text-[#0B0B0B] hover:bg-[#F2EDE3]"}`}>
          {busy ? "Zapisuję…" : "Wyślij mi PDF →"}
        </button>
      </div>
      <label className="flex items-start gap-3 text-[13px] text-[#F2EDE3]/70 cursor-pointer">
        <input type="checkbox" className="mt-1 accent-[#D8FF3D]" checked={consent} onChange={(e) => setConsent(e.target.checked)} required />
        <span>{label} Szczegóły w <a href="/polityka-prywatnosci" className="underline hover:text-[#D8FF3D]">polityce prywatności</a>.</span>
      </label>
      {error && <p className="text-sm text-[#FF4D2E]">{error}</p>}
      <p className="text-[12.5px] text-[#F2EDE3]/45">
        Nie chcesz newslettera? <a href={pdfUrl} download className="underline hover:text-[#D8FF3D]">Pobierz PDF bez zapisu</a>.
      </p>
    </form>
  );
}
