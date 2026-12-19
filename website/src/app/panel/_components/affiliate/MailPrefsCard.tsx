"use client";

// Powiadomienia e-mail partnera: przelacznik tygodniowych/miesiecznych
// podsumowan (GET/POST /api/affiliate-mail-prefs). Maile serwisowe (pierwsza
// prowizja, awans, saldo do wyplaty) ida zawsze. Tlumaczenia lokalnie —
// PL/EN/DE, reszta jezykow po angielsku.

import { useEffect, useState } from "react";
import type { Locale } from "@/lib/i18n";
import { fetchJson } from "../../_lib/fetchJson";
import { CARD, EYEBROW } from "./ui";

const T = {
  pl: {
    title: "Powiadomienia e-mail",
    label: "Wysyłaj mi tygodniowe podsumowania",
    hint: "Co poniedziałek (i na początku miesiąca) — zamówienia, prowizja i saldo. Tylko gdy coś się działo.",
    error: "Nie udało się zapisać. Spróbuj ponownie.",
  },
  en: {
    title: "Email notifications",
    label: "Send me weekly summaries",
    hint: "Every Monday (and at the start of each month) — orders, commission and balance. Only when something happened.",
    error: "Couldn't save. Please try again.",
  },
  de: {
    title: "E-Mail-Benachrichtigungen",
    label: "Wöchentliche Zusammenfassungen senden",
    hint: "Jeden Montag (und am Monatsanfang) — Bestellungen, Provision und Guthaben. Nur wenn etwas passiert ist.",
    error: "Speichern fehlgeschlagen. Bitte erneut versuchen.",
  },
};

export function MailPrefsCard({ lang }: { lang: Locale }) {
  const t = lang === "pl" || lang === "de" ? T[lang] : T.en;
  const [on, setOn] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    const ac = new AbortController();
    void fetchJson<{ prefs?: { summaries?: boolean } }>("/api/affiliate-mail-prefs", { signal: ac.signal, cache: "no-store" })
      .then((r) => {
        if (r.aborted) return;
        setOn(r.ok ? r.data?.prefs?.summaries !== false : true);
      });
    return () => ac.abort();
  }, []);

  async function toggle() {
    if (on === null || saving) return;
    const next = !on;
    setSaving(true);
    setError(false);
    setOn(next);
    const r = await fetchJson("/api/affiliate-mail-prefs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ summaries: next }),
    });
    if (!r.ok) {
      setOn(!next);
      setError(true);
    }
    setSaving(false);
  }

  return (
    <div className={CARD}>
      <div className={`${EYEBROW} mb-3`}>{t.title}</div>
      <label className="flex items-start gap-3 cursor-pointer select-none">
        <input
          type="checkbox"
          className="mt-1 accent-[#D8FF3D]"
          checked={on ?? false}
          disabled={on === null || saving}
          onChange={toggle}
        />
        <span>
          <span className="block text-sm text-[#F2EDE3]">{t.label}</span>
          <span className="block text-[12px] text-[#F2EDE3]/50 mt-1">{t.hint}</span>
        </span>
      </label>
      {error && <p className="text-[12px] text-[#FF4D2E] mt-2">{t.error}</p>}
    </div>
  );
}
