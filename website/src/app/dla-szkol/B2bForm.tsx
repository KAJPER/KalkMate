"use client";

import { useState } from "react";
import type React from "react";
import { B2B_KINDS, B2B_MODES, type B2bMode, validNip } from "@/lib/b2bInquiry";

const inputClass =
  "w-full bg-transparent border border-[rgba(242,237,227,0.18)] text-[#F2EDE3] placeholder-[#F2EDE3]/30 px-4 py-3.5 focus:outline-none focus:border-[#D8FF3D] transition-colors text-[14px]";
const labelClass = "km-mono-eyebrow text-[#F2EDE3]/55 block mb-2";

export default function B2bForm() {
  const [f, setF] = useState({
    institution: "", kind: B2B_KINDS[0] as string, nip: "", name: "", email: "", phone: "",
    quantity: "10", mode: "purchase" as B2bMode, message: "", website: "",
  });
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (f.nip.trim() && !validNip(f.nip)) {
      setError("Niepoprawny NIP — sprawdź cyfry albo zostaw pole puste.");
      return;
    }
    setBusy(true);
    try {
      const r = await fetch("/api/b2b-inquiry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...f, quantity: Number(f.quantity) }),
      });
      const j = await r.json().catch(() => ({}));
      if (j.ok) setSent(true);
      else setError(j.error || "Nie udało się wysłać zapytania.");
    } catch {
      setError("Błąd sieci — spróbuj ponownie.");
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <div className="border border-[#D8FF3D]/40 bg-[#D8FF3D]/[0.06] p-8">
        <p className="km-mono-eyebrow text-[#D8FF3D] mb-2">/ ZAPYTANIE WYSŁANE</p>
        <p className="text-[15px] text-[#F2EDE3]/80 leading-[1.6]">
          Dziękujemy! Potwierdzenie wysłaliśmy na podany adres e-mail. Odpowiemy zwykle w ciągu 2 dni roboczych.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-6" noValidate={false}>
      {/* Honeypot — niewidoczne dla ludzi i czytnikow ekranu */}
      <div aria-hidden="true" className="absolute -left-[10000px] w-px h-px overflow-hidden">
        <label>
          Strona www
          <input tabIndex={-1} autoComplete="off" value={f.website} onChange={(e) => set("website", e.target.value)} />
        </label>
      </div>

      <div className="grid sm:grid-cols-2 gap-5">
        <div className="sm:col-span-2">
          <label className={labelClass} htmlFor="b2b-inst">Nazwa instytucji *</label>
          <input id="b2b-inst" className={inputClass} required maxLength={200} value={f.institution} onChange={(e) => set("institution", e.target.value)} placeholder="np. XIV Liceum Ogólnokształcące w …" />
        </div>
        <div>
          <label className={labelClass} htmlFor="b2b-kind">Rodzaj</label>
          <select id="b2b-kind" className={inputClass + " bg-[#0B0B0B]"} value={f.kind} onChange={(e) => set("kind", e.target.value)}>
            {B2B_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="b2b-nip">NIP (opcjonalnie)</label>
          <input id="b2b-nip" className={inputClass} inputMode="numeric" maxLength={20} value={f.nip} onChange={(e) => set("nip", e.target.value)} placeholder="10 cyfr" />
        </div>
        <div>
          <label className={labelClass} htmlFor="b2b-name">Osoba kontaktowa *</label>
          <input id="b2b-name" className={inputClass} required maxLength={120} autoComplete="name" value={f.name} onChange={(e) => set("name", e.target.value)} />
        </div>
        <div>
          <label className={labelClass} htmlFor="b2b-email">E-mail *</label>
          <input id="b2b-email" type="email" className={inputClass} required maxLength={254} autoComplete="email" value={f.email} onChange={(e) => set("email", e.target.value)} />
        </div>
        <div>
          <label className={labelClass} htmlFor="b2b-phone">Telefon *</label>
          <input id="b2b-phone" type="tel" className={inputClass} required maxLength={20} autoComplete="tel" value={f.phone} onChange={(e) => set("phone", e.target.value)} />
        </div>
        <div>
          <label className={labelClass} htmlFor="b2b-qty">Liczba sztuk *</label>
          <input id="b2b-qty" type="number" min={1} max={10000} className={inputClass} required value={f.quantity} onChange={(e) => set("quantity", e.target.value)} />
        </div>
      </div>

      <fieldset>
        <legend className={labelClass}>Forma *</legend>
        <div className="flex flex-wrap gap-3">
          {(Object.keys(B2B_MODES) as B2bMode[]).map((m) => (
            <label key={m} className={`flex items-center gap-2 border px-4 py-3 cursor-pointer text-[14px] transition-colors ${f.mode === m ? "border-[#D8FF3D] bg-[#D8FF3D]/[0.06]" : "border-[rgba(242,237,227,0.18)] hover:border-[#F2EDE3]/40"}`}>
              <input type="radio" name="mode" className="accent-[#D8FF3D]" checked={f.mode === m} onChange={() => set("mode", m)} />
              {B2B_MODES[m]}
            </label>
          ))}
        </div>
      </fieldset>

      <div>
        <label className={labelClass} htmlFor="b2b-msg">Wiadomość</label>
        <textarea id="b2b-msg" rows={5} maxLength={4000} className={inputClass + " resize-y"} value={f.message} onChange={(e) => set("message", e.target.value)}
          placeholder="Np. ile klas / uczniów, na jaki okres wynajem, termin, potrzeba faktury, pytania o materiały dla nauczycieli…" />
      </div>

      <p className="text-[12.5px] text-[#F2EDE3]/45 leading-[1.6]">
        Administratorem danych jest KAJPA Kacper Popko (KalkMate). Dane z formularza przetwarzamy wyłącznie, aby odpowiedzieć na
        zapytanie i przygotować ofertę (art. 6 ust. 1 lit. b i f RODO). Szczegóły: <a href="/polityka-prywatnosci" className="underline hover:text-[#D8FF3D]">polityka prywatności</a>.
      </p>

      {error && (
        <div className="border border-[#FF4D2E]/40 bg-[#FF4D2E]/[0.06] p-3">
          <p className="text-sm text-[#FF4D2E]">{error}</p>
        </div>
      )}

      <button type="submit" disabled={busy}
        className={`px-6 py-4 km-mono-eyebrow flex items-center gap-4 transition-colors ${busy ? "bg-[#D8FF3D]/30 text-[#0B0B0B]/50 cursor-not-allowed" : "bg-[#D8FF3D] text-[#0B0B0B] hover:bg-[#F2EDE3]"}`}>
        <span>{busy ? "Wysyłam…" : "Wyślij zapytanie"}</span><span>→</span>
      </button>
    </form>
  );
}
