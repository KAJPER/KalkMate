"use client";

import { useState } from "react";
import type { Locale } from "@/lib/i18n";
import { stockNotifyCopy } from "@/lib/content/stockNotifyCopy";

// "Powiadom mnie, gdy bedzie dostepny" — pokazywany na karcie zamowienia,
// gdy stan magazynu = 0. POST /api/stock-notify; jeden mail serwisowy.
export default function StockNotifyForm({ lang, productKey }: { lang: Locale; productKey: string }) {
  const t = stockNotifyCopy(lang);
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState(""); // honeypot
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (state === "sending") return;
    const value = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) { setError(t.errEmail); return; }
    setError("");
    setState("sending");
    try {
      const r = await fetch("/api/stock-notify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: value, productKey, locale: lang, website }),
      });
      const d = await r.json().catch(() => null);
      if (r.ok && d?.ok) { setState("done"); return; }
      setError(
        d?.error === "invalid_email" ? t.errEmail
          : r.status === 429 ? t.errRate
            : d?.error === "available" ? t.errAvailable
              : t.errGeneric,
      );
    } catch {
      setError(t.errGeneric);
    }
    setState("idle");
  };

  return (
    <div className="mx-6 lg:mx-8 mb-6 border border-[#D8FF3D]/40 bg-[#D8FF3D]/[0.04] p-4">
      <p className="km-mono-eyebrow text-[#D8FF3D]">{t.title}</p>
      <p className="mt-2 text-[13.5px] leading-[1.55] text-[#F2EDE3]/65">{t.lead}</p>
      {state === "done" ? (
        <p className="mt-3 text-[13.5px] text-[#F2EDE3]" role="status">{t.done}</p>
      ) : (
        <form onSubmit={submit} className="mt-3" noValidate>
          {/* Honeypot — niewidoczne dla ludzi */}
          <input
            type="text" name="website" value={website} onChange={(e) => setWebsite(e.target.value)}
            tabIndex={-1} autoComplete="off" aria-hidden="true"
            className="absolute -left-[9999px] w-px h-px opacity-0"
          />
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
              placeholder={t.emailPlaceholder} autoComplete="email" maxLength={254}
              aria-label={t.emailPlaceholder}
              className="flex-1 min-w-0 bg-transparent border border-[rgba(242,237,227,0.20)] px-3 py-2.5 text-[14px] text-[#F2EDE3] placeholder:text-[#F2EDE3]/35 focus:border-[#D8FF3D] outline-none"
            />
            <button
              type="submit" disabled={state === "sending"}
              className="px-4 py-2.5 bg-[#D8FF3D] text-[#0B0B0B] km-mono-eyebrow text-[12px] hover:bg-[#F2EDE3] transition-colors disabled:opacity-60"
            >
              {state === "sending" ? t.sending : t.submit}
            </button>
          </div>
          {error && <p className="mt-2 text-[12.5px] text-[#FF6B6B]" role="alert">{error}</p>}
          <p className="mt-2 text-[11.5px] leading-[1.5] text-[#F2EDE3]/50">{t.info}</p>
        </form>
      )}
    </div>
  );
}
