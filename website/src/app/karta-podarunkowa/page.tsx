"use client";

// Karta podarunkowa KalkMate (tylko PLN): kwota -> dane kupujacego i
// obdarowanego -> dedykacja + data wysylki -> Przelewy24 (BLIK / przelew)
// albo karta (Stripe). Backend: /api/giftcard/create, lib/giftCards.ts.
// Kod karty powstaje po oplaceniu (webhook) i idzie mailem: kupujacemu od razu,
// obdarowanemu w wybranym dniu (flow gift-card-delivery).

import { useEffect, useState } from "react";
import Link from "next/link";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import StripeProvider from "@/components/StripeProvider";
import CheckoutForm from "@/components/CheckoutForm";

// Kopia stalych z lib/giftCards.ts (modul serwerowy — nie importowac w kliencie).
const PRESETS = [100, 200, 300, 400];
const MIN_ZL = 50;
const MAX_ZL = 2000;
const MESSAGE_MAX = 300;
const MAX_DAYS = 365;

const inputClass =
  "w-full bg-transparent border border-[rgba(242,237,227,0.18)] text-[#F2EDE3] placeholder-[#F2EDE3]/30 px-4 py-3.5 focus:outline-none focus:border-[#D8FF3D] transition-colors text-[14px]";
const label = "km-mono-eyebrow text-[#F2EDE3]/55 block mb-2";

function localDate(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function fmtDate(date: string): string {
  const d = new Date(`${date}T12:00:00`);
  return isNaN(d.getTime()) ? date : d.toLocaleDateString("pl-PL", { day: "numeric", month: "long", year: "numeric" });
}

type View =
  | { kind: "form" }
  | { kind: "stripe"; clientSecret: string; ref: string; amount: number }
  | { kind: "checking" }
  | { kind: "paid"; amount: number; sendDate: string }
  | { kind: "pending" };

export default function KartaPodarunkowaPage() {
  const [preset, setPreset] = useState<number | "custom">(200);
  const [custom, setCustom] = useState("");
  const [form, setForm] = useState({
    buyerName: "", buyerEmail: "", recipientName: "", recipientEmail: "",
    message: "", sendDate: "", locale: "pl" as "pl" | "en" | "de", terms: false,
  });
  const [busy, setBusy] = useState<"" | "p24" | "stripe">("");
  const [error, setError] = useState("");
  const [view, setView] = useState<View>({ kind: "form" });
  const [today, setToday] = useState("");

  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const amountZl = preset === "custom" ? Number(custom.replace(",", ".")) : preset;
  const amountOk = Number.isInteger(amountZl) && amountZl >= MIN_ZL && amountZl <= MAX_ZL;
  const msgLen = [...form.message].length;

  // Status platnosci po powrocie (P24: ?p24_session, Stripe redirect: ?payment_intent)
  // albo po potwierdzeniu karty na stronie — webhook moze przyjsc chwile pozniej.
  const poll = (ref: string) => {
    let tries = 0;
    setView({ kind: "checking" });
    const check = async () => {
      try {
        const r = await fetch(`/api/giftcard/status?ref=${encodeURIComponent(ref)}`, { cache: "no-store" });
        const d = await r.json();
        if (d.ok && d.paid) { setView({ kind: "paid", amount: d.amountCents / 100, sendDate: d.sendDate }); return; }
      } catch { /* sprobujemy znowu */ }
      if (++tries < 10) setTimeout(check, 3000);
      else setView({ kind: "pending" });
    };
    void check();
  };

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const ref = q.get("p24_session") || q.get("payment_intent");
    // Asynchronicznie (nie w ciele efektu) — jak na /wypozyczenie.
    void Promise.resolve().then(() => {
      setToday(localDate());
      if (ref) poll(ref);
    });
  }, []);

  async function start(provider: "p24" | "stripe") {
    setError("");
    if (!amountOk) { setError(`Kwota karty: od ${MIN_ZL} do ${MAX_ZL} zł (pełne złote).`); return; }
    if (!form.terms) { setError("Zaakceptuj regulamin."); return; }
    setBusy(provider);
    try {
      const r = await fetch("/api/giftcard/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, sendDate: form.sendDate || today, amount: amountZl, provider }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) { setError(d.error || "Nie udało się rozpocząć płatności."); setBusy(""); return; }
      if (provider === "p24") { window.location.href = d.redirectUrl; return; }
      setView({ kind: "stripe", clientSecret: d.clientSecret, ref: d.ref, amount: d.amount });
      setBusy("");
    } catch {
      setError("Brak połączenia. Spróbuj ponownie.");
      setBusy("");
    }
  }

  const onSubmit = (e: React.FormEvent) => { e.preventDefault(); void start("p24"); };

  return (
    <div className="min-h-screen bg-[#0B0B0B] text-[#F2EDE3]">
      <Navigation />

      <section className="relative overflow-hidden border-b border-[rgba(242,237,227,0.10)] pt-28 lg:pt-32">
        <div className="pointer-events-none absolute -top-32 -right-20 w-[520px] h-[520px] rounded-full bg-[#D8FF3D] opacity-[0.06] blur-[140px]" />
        <div className="max-w-4xl mx-auto px-6 pb-14 lg:pb-16 relative">
          <p className="km-mono-eyebrow text-[#D8FF3D]">[ karta podarunkowa ] · od {MIN_ZL} zł</p>
          <h1 className="km-display text-[clamp(48px,7vw,96px)] mt-4 leading-[0.95] text-[#F2EDE3]">
            Podaruj<br />
            <span className="italic text-[#D8FF3D]">KalkMate</span>.
          </h1>
          <p className="mt-6 text-[16px] leading-[1.65] text-[#F2EDE3]/65 max-w-xl">
            Prezent na urodziny, święta albo na start przygotowań do matury. Wybierasz kwotę i dzień —
            tego dnia obdarowany dostaje od nas maila z kodem karty i Twoją dedykacją.
          </p>
          <p className="mt-3 text-[13px] leading-[1.6] text-[#F2EDE3]/50 max-w-xl">
            Karta jest jednorazowa, ważna 12 miesięcy od dnia doręczenia i działa dla zamówień w złotówkach (dostawa w Polsce).
            Obniża cenę zamówienia o swoją wartość — jeśli jest wyższa niż cena, do zapłaty zostaje 2 zł, a nadwyżka nie jest wypłacana.
          </p>
        </div>
      </section>

      <div className="max-w-4xl mx-auto px-6 py-12 lg:py-16">
        {view.kind === "checking" && <p className="km-mono-eyebrow text-[#F2EDE3]/60">Sprawdzam płatność…</p>}

        {view.kind === "paid" && (
          <div className="border border-[#D8FF3D]/40 bg-[#D8FF3D]/[0.06] p-8">
            <p className="km-mono-eyebrow text-[#D8FF3D] mb-2">/ OPŁACONE · KARTA {view.amount} ZŁ</p>
            <p className="text-[15px] text-[#F2EDE3]/80 leading-[1.6]">
              Dziękujemy! Potwierdzenie z kodem karty wysłaliśmy na Twój e-mail.
              Obdarowany dostanie maila z kartą {fmtDate(view.sendDate)} (rano).
            </p>
          </div>
        )}

        {view.kind === "pending" && (
          <div className="border border-[rgba(242,237,227,0.18)] p-8 mb-10">
            <p className="text-[15px] text-[#F2EDE3]/80 leading-[1.6]">
              Nie widzimy jeszcze płatności. Jeśli zapłaciłeś, potwierdzenie z kodem przyjdzie mailem w ciągu kilku minut.
              Jeśli nie — możesz spróbować ponownie poniżej.
            </p>
          </div>
        )}

        {view.kind === "stripe" && (
          <div className="space-y-6">
            <p className="km-mono-eyebrow text-[#D8FF3D]">/ PŁATNOŚĆ KARTĄ · {view.amount / 100} ZŁ</p>
            <StripeProvider clientSecret={view.clientSecret} lang="pl">
              <CheckoutForm
                lang="pl"
                amountCents={view.amount}
                currency="pln"
                billingDetails={{ name: form.buyerName, email: form.buyerEmail }}
                onSuccess={() => poll(view.ref)}
                onError={(m) => setError(m)}
              />
            </StripeProvider>
            {error && <p className="text-[14px] text-red-400">{error}</p>}
            <button type="button" onClick={() => { setError(""); setView({ kind: "form" }); }} className="km-mono-eyebrow text-[#F2EDE3]/55 hover:text-[#F2EDE3]">
              ← Wróć do formularza
            </button>
          </div>
        )}

        {(view.kind === "form" || view.kind === "pending") && (
          <form onSubmit={onSubmit} className="space-y-10">
            <div>
              <p className="km-mono-eyebrow text-[#D8FF3D] mb-4">/ 01 · WARTOŚĆ KARTY</p>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                {PRESETS.map((zl) => (
                  <button key={zl} type="button" onClick={() => setPreset(zl)}
                    className={`text-left p-5 border transition-colors ${preset === zl ? "border-[#D8FF3D] bg-[#D8FF3D]/[0.06]" : "border-[rgba(242,237,227,0.18)] hover:border-[#F2EDE3]/40"}`}>
                    <p className="km-display text-[40px] leading-none">{zl}<span className="text-[18px] text-[#F2EDE3]/60"> zł</span></p>
                  </button>
                ))}
                <button type="button" onClick={() => setPreset("custom")}
                  className={`text-left p-5 border transition-colors col-span-2 sm:col-span-1 ${preset === "custom" ? "border-[#D8FF3D] bg-[#D8FF3D]/[0.06]" : "border-[rgba(242,237,227,0.18)] hover:border-[#F2EDE3]/40"}`}>
                  <p className="km-mono-eyebrow text-[#F2EDE3]/55">Inna kwota</p>
                  <p className="text-[13px] text-[#F2EDE3]/60 mt-2">{MIN_ZL}–{MAX_ZL} zł</p>
                </button>
              </div>
              {preset === "custom" && (
                <div className="mt-4 max-w-xs">
                  <label className={label} htmlFor="gc-amount">Kwota (zł)</label>
                  <input id="gc-amount" className={inputClass} inputMode="numeric" value={custom}
                    onChange={(e) => setCustom(e.target.value.replace(/[^\d]/g, "").slice(0, 4))} placeholder={`${MIN_ZL}–${MAX_ZL}`} />
                </div>
              )}
            </div>

            <div>
              <p className="km-mono-eyebrow text-[#D8FF3D] mb-4">/ 02 · OD KOGO</p>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className={label} htmlFor="gc-bn">Twoje imię (zobaczy je obdarowany)</label>
                  <input id="gc-bn" className={inputClass} value={form.buyerName} maxLength={80} onChange={(e) => set("buyerName", e.target.value)} autoComplete="given-name" required />
                </div>
                <div>
                  <label className={label} htmlFor="gc-be">Twój e-mail (potwierdzenie i kod)</label>
                  <input id="gc-be" className={inputClass} type="email" value={form.buyerEmail} maxLength={200} onChange={(e) => set("buyerEmail", e.target.value)} autoComplete="email" required />
                </div>
              </div>
            </div>

            <div>
              <p className="km-mono-eyebrow text-[#D8FF3D] mb-4">/ 03 · DLA KOGO</p>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className={label} htmlFor="gc-rn">Imię obdarowanego</label>
                  <input id="gc-rn" className={inputClass} value={form.recipientName} maxLength={80} onChange={(e) => set("recipientName", e.target.value)} required />
                </div>
                <div>
                  <label className={label} htmlFor="gc-re">E-mail obdarowanego</label>
                  <input id="gc-re" className={inputClass} type="email" value={form.recipientEmail} maxLength={200} onChange={(e) => set("recipientEmail", e.target.value)} required />
                </div>
                <div className="sm:col-span-2">
                  <label className={label} htmlFor="gc-msg">Dedykacja (opcjonalnie)</label>
                  <textarea id="gc-msg" className={`${inputClass} min-h-[110px] resize-y`} value={form.message}
                    onChange={(e) => set("message", [...e.target.value].slice(0, MESSAGE_MAX).join(""))}
                    placeholder="Powodzenia na maturze!" />
                  <p className="text-[12px] text-[#F2EDE3]/45 mt-1 text-right">{msgLen}/{MESSAGE_MAX}</p>
                </div>
                <div>
                  <label className={label} htmlFor="gc-date">Dzień wysyłki maila</label>
                  <input id="gc-date" className={inputClass} type="date" value={form.sendDate || today}
                    min={today || undefined} max={today ? localDate(MAX_DAYS) : undefined}
                    onChange={(e) => set("sendDate", e.target.value)} required />
                  <p className="text-[12px] text-[#F2EDE3]/45 mt-1">Wysyłamy ok. 9:00. Dziś = zaraz po płatności.</p>
                </div>
                <div>
                  <label className={label} htmlFor="gc-lang">Język maila do obdarowanego</label>
                  <select id="gc-lang" className={`${inputClass} bg-[#0B0B0B]`} value={form.locale} onChange={(e) => set("locale", e.target.value as "pl" | "en" | "de")}>
                    <option value="pl">Polski</option>
                    <option value="en">English</option>
                    <option value="de">Deutsch</option>
                  </select>
                </div>
              </div>
            </div>

            <label className="flex items-start gap-3 text-[14px] text-[#F2EDE3]/75">
              <input type="checkbox" className="mt-1 accent-[#D8FF3D]" checked={form.terms} onChange={(e) => set("terms", e.target.checked)} required />
              <span>
                Akceptuję <Link href="/regulamin" target="_blank" className="text-[#D8FF3D] hover:underline">regulamin</Link> (w tym zasady
                kart podarunkowych: jednorazowe użycie, ważność 12 miesięcy, brak wymiany na gotówkę) i <Link href="/polityka-prywatnosci" target="_blank" className="text-[#D8FF3D] hover:underline">politykę prywatności</Link>.
                Mam zgodę obdarowanego na podanie jego adresu e-mail w celu doręczenia karty.
              </span>
            </label>

            {error && <p className="text-[14px] text-red-400">{error}</p>}

            <div className="border-t border-[rgba(242,237,227,0.10)] pt-6 flex flex-wrap items-center gap-4">
              <div>
                <p className="km-mono-eyebrow text-[#F2EDE3]/55">Do zapłaty</p>
                <p className="km-display text-[40px] leading-none">{amountOk ? amountZl : "—"} zł</p>
              </div>
              <div className="ml-auto flex flex-wrap gap-3">
                <button type="button" disabled={!!busy} onClick={() => void start("stripe")}
                  className="px-6 py-4 border border-[rgba(242,237,227,0.3)] km-mono-eyebrow text-[13px] text-[#F2EDE3] hover:border-[#D8FF3D] disabled:opacity-50">
                  {busy === "stripe" ? "Chwila…" : "Kartą płatniczą"}
                </button>
                <button type="submit" disabled={!!busy} className="px-8 py-4 bg-[#D8FF3D] text-black km-mono-eyebrow text-[13px] disabled:opacity-50">
                  {busy === "p24" ? "Przekierowuję…" : "Kupuję i płacę BLIK / przelewem →"}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>

      <Footer />
    </div>
  );
}
