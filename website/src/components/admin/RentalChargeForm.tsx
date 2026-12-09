"use client";

// "Obciaz najemce" w /admin/rentals: pozycje z cennika (lib/content/rentalCharges.ts,
// ten sam co w regulaminie) + wlasne, opis i zdjecia -> PATCH /api/admin/rentals/[id]
// { action: "charge" } -> mail do klienta z rozpiska, zdjeciami i linkiem P24.

import { useMemo, useState } from "react";
import {
  RENTAL_CHARGE_ITEMS,
  RENTAL_CHARGES_SINCE,
  RENTAL_CHARGES_CAP_GROSZE,
  formatChargePln,
} from "@/lib/content/rentalCharges";

// Pozycje, ktorych NIE bylo w regulaminie przed RENTAL_CHARGES_SINCE — dla
// starszych najmow wylaczone (zmiana regulaminu nie dziala wstecz).
const NEW_TERMS_ONLY = new Set(["box", "manual", "cleaning"]);

const input = "px-2 py-1 rounded-lg border border-[#3F4147] bg-[#2B2D31] text-[#E0E0E0] text-sm focus:outline-none focus:ring-2 focus:ring-[#3B82F6]";
const btn = "px-3 py-1.5 rounded-lg text-sm font-medium disabled:opacity-50";

interface CustomLine { label: string; zl: string; qty: string }

// Zdjecie z telefonu (kilka MB) -> JPEG max 1600 px, ~200-400 KB.
async function shrinkPhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Nie da się odczytać zdjęcia ${file.name}`));
      el.src = url;
    });
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.8);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function RentalChargeForm({
  rentalId,
  rentalNumber,
  rentalCreatedAt,
  customerEmail,
  onDone,
  onCancel,
}: {
  rentalId: string;
  rentalNumber: string;
  rentalCreatedAt: string;
  customerEmail: string;
  onDone: (text: string) => void;
  onCancel: () => void;
}) {
  const oldTerms = rentalCreatedAt.slice(0, 10) < RENTAL_CHARGES_SINCE;
  const [qty, setQty] = useState<Record<string, number>>({});
  const [custom, setCustom] = useState<CustomLine[]>([]);
  const [note, setNote] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const lines = useMemo(() => {
    const out: { itemId?: string; label: string; qty: number; unitGrosze: number }[] = [];
    for (const it of RENTAL_CHARGE_ITEMS) {
      const q = qty[it.id] ?? 0;
      if (q > 0) out.push({ itemId: it.id, label: it.label, qty: it.unit ? q : 1, unitGrosze: it.grosze });
    }
    for (const c of custom) {
      const g = Math.round(Number(c.zl.replace(",", ".")) * 100);
      const q = Math.max(1, Math.floor(Number(c.qty) || 1));
      if (c.label.trim() && g > 0) out.push({ label: c.label.trim(), qty: q, unitGrosze: g });
    }
    return out;
  }, [qty, custom]);
  const total = lines.reduce((s, l) => s + l.qty * l.unitGrosze, 0);

  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    setErr("");
    try {
      const shrunk = await Promise.all(Array.from(files).slice(0, 8 - photos.length).map(shrinkPhoto));
      setPhotos((p) => [...p, ...shrunk].slice(0, 8));
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const submit = async () => {
    if (!lines.length) { setErr("Zaznacz co najmniej jedną pozycję."); return; }
    if (!confirm(`Wysłać do ${customerEmail} rozliczenie na ${formatChargePln(total)} z linkiem do zapłaty?${photos.length ? `\n\nZałączniki: ${photos.length} zdjęć.` : "\n\nBez zdjęć — regulamin wymaga udokumentowania, lepiej dodać zdjęcia."}`)) return;
    setBusy(true);
    setErr("");
    try {
      const res = await fetch(`/api/admin/rentals/${rentalId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "charge", lines, note, photos: photos.map((dataUrl) => ({ dataUrl })) }),
      });
      const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
      if (!data.ok) throw new Error(data.error || "Błąd");
      onDone(data.mailOk
        ? `obciążenie ${formatChargePln(total)} wysłane do ${customerEmail}.`
        : `obciążenie zapisane, ale mail NIE wyszedł (${data.mailError || "błąd"}). Link do zapłaty: ${data.payUrl}`);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-lg border border-amber-500/30 bg-[#2B2D31] p-3 space-y-3 text-sm text-[#E0E0E0]/90">
      <div className="flex flex-wrap items-baseline gap-2">
        <p className="font-semibold text-[#E0E0E0]">Obciąż najemcę · {rentalNumber}</p>
        <p className="text-xs text-[#E0E0E0]/50">cennik z regulaminu · limit za braki i uszkodzenia {formatChargePln(RENTAL_CHARGES_CAP_GROSZE)}</p>
      </div>
      {oldTerms && (
        <p className="text-xs rounded bg-amber-500/10 border border-amber-500/30 text-amber-200 p-2">
          Najem zawarty przed {RENTAL_CHARGES_SINCE.split("-").reverse().join(".")} — obowiązuje regulamin z dnia zawarcia: zwrot
          „kompletny, z kablem”, 10 zł/dzień opóźnienia od 8. dnia i <b>udokumentowany koszt naprawy</b> uszkodzeń z winy najemcy.
          Pudełka, instrukcji i czyszczenia nie można doliczyć (wyłączone).
        </p>
      )}

      <div className="grid sm:grid-cols-2 gap-x-4 gap-y-1">
        {RENTAL_CHARGE_ITEMS.map((it) => {
          const disabled = oldTerms && NEW_TERMS_ONLY.has(it.id);
          const q = qty[it.id] ?? 0;
          return (
            <label key={it.id} className={`flex items-center gap-2 py-0.5 ${disabled ? "opacity-40" : ""}`}>
              <input type="checkbox" disabled={disabled} checked={q > 0}
                onChange={(e) => setQty((m) => ({ ...m, [it.id]: e.target.checked ? 1 : 0 }))} />
              <span className="flex-1">{it.label}</span>
              {it.unit && q > 0 && (
                <input type="number" min={1} max={365} value={q} className={`${input} w-16`}
                  onChange={(e) => setQty((m) => ({ ...m, [it.id]: Math.max(1, Math.floor(Number(e.target.value) || 1)) }))} />
              )}
              <span className="text-xs text-[#E0E0E0]/60 whitespace-nowrap">
                {formatChargePln(it.grosze)}{it.unit ? ` / ${it.unit}` : ""}
              </span>
            </label>
          );
        })}
      </div>

      <div className="space-y-1">
        {custom.map((c, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <input className={`${input} flex-1 min-w-[200px]`} placeholder="Inna pozycja (np. udokumentowana naprawa)" value={c.label}
              onChange={(e) => setCustom((l) => l.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
            <input className={`${input} w-16`} placeholder="szt." value={c.qty}
              onChange={(e) => setCustom((l) => l.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))} />
            <input className={`${input} w-24`} placeholder="zł" value={c.zl}
              onChange={(e) => setCustom((l) => l.map((x, j) => (j === i ? { ...x, zl: e.target.value } : x)))} />
            <button type="button" className="text-xs text-red-300" onClick={() => setCustom((l) => l.filter((_, j) => j !== i))}>usuń</button>
          </div>
        ))}
        <button type="button" className="text-xs text-[#3B82F6] hover:underline" onClick={() => setCustom((l) => [...l, { label: "", zl: "", qty: "1" }])}>
          + własna pozycja
        </button>
      </div>

      <textarea className={`${input} w-full`} rows={3} maxLength={1500} value={note} onChange={(e) => setNote(e.target.value)}
        placeholder="Opis dla klienta (trafia do maila): np. kalkulator wrócił bez pudełka, kabla i instrukcji, brak 2 śrubek tylnej obudowy, głębokie rysy na froncie…" />

      <div className="flex flex-wrap items-center gap-2">
        <label className={`${btn} bg-[#3F4147] text-[#E0E0E0] cursor-pointer`}>
          Dodaj zdjęcia
          <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { void addPhotos(e.target.files); e.target.value = ""; }} />
        </label>
        {photos.map((p, i) => (
          <span key={i} className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element -- podglad data: URL */}
            <img src={p} alt="" className="h-12 w-12 object-cover rounded" />
            <button type="button" className="absolute -top-1 -right-1 bg-black/80 text-white text-[10px] rounded-full w-4 h-4 leading-4"
              onClick={() => setPhotos((l) => l.filter((_, j) => j !== i))}>×</button>
          </span>
        ))}
        <span className="text-xs text-[#E0E0E0]/50">{photos.length}/8 — idą do maila jako załączniki</span>
      </div>

      {err && <p className="text-xs text-red-400">{err}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">Razem: {formatChargePln(total)}</span>
        <button type="button" disabled={busy || !lines.length} onClick={submit} className={`${btn} bg-amber-500 text-black ml-auto`}>
          {busy ? "Wysyłam…" : "Wyślij rozliczenie z linkiem do zapłaty"}
        </button>
        <button type="button" disabled={busy} onClick={onCancel} className={`${btn} bg-[#3F4147] text-[#E0E0E0]`}>Zamknij</button>
      </div>
    </div>
  );
}
