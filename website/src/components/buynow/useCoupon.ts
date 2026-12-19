"use client";

import { useEffect, useState } from "react";
import type { Locale } from "@/lib/i18n";
import type { ShopCurrency } from "@/lib/content/shop";
import type { BuyNowCopy } from "@/lib/content/buyNowCopy";
import { trackFunnel } from "@/lib/funnelClient";
import { forgetRefCode, type AppliedCoupon } from "./shared";

// Jedno sprawdzenie kuponu. Nowy obiekt = nowe zapytanie; poprzednie jest
// porzucane (cleanup efektu), wiec spozniona odpowiedz (stara ilosc/waluta,
// kupon juz usuniety) nie ustawi rabatu.
type CouponQuery = {
  code: string;
  quantity: number;
  currency: ShopCurrency;
  /** Kraj w chwili zapytania — do zdarzenia lejka coupon_result. */
  country: string;
  /** Kod partnera z linku polecajacego (?ref=): blad bez komunikatu. */
  fromRef: boolean;
  /** E-mail zamowienia w chwili zapytania (kody osobiste przypiete do adresu). */
  email: string;
};

// Kod osobisty przypiety do adresu e-mail (reason "email" z serwera).
const EMAIL_LOCK_MSG: Partial<Record<Locale, { need: string; other: string }>> & { en: { need: string; other: string } } = {
  pl: { need: "Ten kod jest przypisany do adresu e-mail — wpisz go najpierw.", other: "Ten kod jest przypisany do innego adresu e-mail." },
  en: { need: "This code is linked to an email address — please enter your email first.", other: "This code is linked to a different email address." },
  de: { need: "Dieser Code ist an eine E-Mail-Adresse gebunden — bitte gib zuerst deine E-Mail ein.", other: "Dieser Code ist an eine andere E-Mail-Adresse gebunden." },
};
const looksLikeEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());

export interface CouponState {
  input: string;
  setInput: (v: string) => void;
  open: boolean;
  setOpen: (v: boolean) => void;
  applied: AppliedCoupon | null;
  msg: string;
  loading: boolean;
  /** Kod sprawdzany w tej chwili (null = brak zapytania). */
  pendingCode: string | null;
  pendingFromRef: boolean;
  validate: (code: string, quantity: number, currency: ShopCurrency, country: string, opts?: { fromRef?: boolean }) => void;
  /** Zmiana waluty/kraju: kupon i trwajaca walidacja przestaja obowiazywac. */
  invalidate: () => void;
  remove: () => void;
  /** K1: serwer odrzucil kupon przy tworzeniu platnosci (409) — zwraca komunikat. */
  rejected: (data: { error?: string; reason?: string } | null | undefined, country: string) => string;
}

// Kupon rabatowy. Walidacja dla danej ilosci (rabat procentowy liczony od
// subtotalu) — wynik zapamietany razem z waluta i iloscia, dla ktorych go sprawdzono.
// email = e-mail zamowienia (konto albo formularz) — wysylany przy walidacji;
// kod odrzucony z powodu e-maila jest sprawdzany ponownie po jego wpisaniu.
export function useCoupon(lang: Locale, t: BuyNowCopy, email = ""): CouponState {
  const [input, setInput] = useState("");
  // Pole kuponu rozwiniete (domyslnie zwiniete za linkiem "Masz kod rabatowy?").
  const [open, setOpen] = useState(false);
  const [applied, setApplied] = useState<AppliedCoupon | null>(null);
  const [msg, setMsg] = useState("");
  const [query, setQuery] = useState<CouponQuery | null>(null);
  // Ostatnie zapytanie odrzucone przez reason "email" (do ponownej walidacji).
  const [emailBlocked, setEmailBlocked] = useState<CouponQuery | null>(null);

  useEffect(() => {
    if (!query) return;
    let ignore = false;
    (async () => {
      try {
        const r = await fetch("/api/coupons/validate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            code: query.code, currency: query.currency, quantity: query.quantity,
            ...(query.email ? { email: query.email } : {}),
          }),
        });
        const d = await r.json().catch(() => ({}));
        if (ignore) return; // nieaktualna odpowiedz
        if (d.ok && typeof d.discountCents === "number") {
          setApplied({ code: d.code, discountCents: d.discountCents, currency: query.currency, quantity: query.quantity });
          setMsg("");
          setEmailBlocked(null);
          if (!query.fromRef) trackFunnel("coupon_result", { lang, country: query.country, detail: "ok" });
        } else if (query.fromRef) {
          // Kod partnera nieprawidlowy (np. wlasny kod partnera albo wylaczony):
          // czyscimy pole i zapominamy kod, bez komunikatu.
          setApplied(null);
          setInput("");
          forgetRefCode();
        } else {
          setApplied(null);
          if (d.reason === "email") {
            const lock = EMAIL_LOCK_MSG[lang] ?? EMAIL_LOCK_MSG.en;
            setMsg(query.email ? lock.other : lock.need);
            setEmailBlocked(query);
          } else {
            setEmailBlocked(null);
            // Serwer odpowiada po polsku — w EN/DE pokazujemy ogolny komunikat.
            setMsg(lang === "pl" && d.error ? d.error : t.couponInvalid);
          }
          trackFunnel("coupon_result", { lang, country: query.country, detail: "invalid" });
        }
      } catch {
        if (ignore) return;
        setApplied(null);
        setMsg(t.connectionError);
        trackFunnel("coupon_result", { lang, country: query.country, detail: "error" });
      }
      if (!ignore) setQuery(null);
    })();
    return () => { ignore = true; };
  }, [query, lang, t]);

  const validate: CouponState["validate"] = (code, quantity, currency, country, opts = {}) => {
    if (!code) return;
    setMsg("");
    const e = email.trim();
    setQuery({ code, quantity, currency, country, fromRef: !!opts.fromRef, email: looksLikeEmail(e) ? e : "" });
  };

  // Kod przypiety do adresu: po wpisaniu/zmianie e-maila sprawdz ponownie
  // (z opoznieniem — nie przy kazdym znaku).
  useEffect(() => {
    if (!emailBlocked) return;
    const e = email.trim();
    if (!looksLikeEmail(e) || e.toLowerCase() === emailBlocked.email.toLowerCase()) return;
    const id = setTimeout(() => {
      setEmailBlocked(null);
      setMsg("");
      setQuery({ ...emailBlocked, email: e });
    }, 700);
    return () => clearTimeout(id);
  }, [email, emailBlocked]);

  const invalidate = () => {
    setQuery(null);
    setEmailBlocked(null);
    setApplied(null);
    setMsg("");
  };

  const remove = () => {
    invalidate();
    setInput("");
  };

  const rejected: CouponState["rejected"] = (data, country) => {
    setQuery(null);
    setApplied(null);
    setInput("");
    trackFunnel("coupon_result", { lang, country, detail: "rejected" });
    const m = t.couponRejected(lang === "pl" ? data?.reason || data?.error : undefined);
    setMsg(m);
    return m;
  };

  return {
    input, setInput, open, setOpen, applied, msg,
    loading: query !== null,
    pendingCode: query?.code ?? null,
    pendingFromRef: query?.fromRef ?? false,
    validate, invalidate, remove, rejected,
  };
}
