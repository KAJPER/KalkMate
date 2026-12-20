"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import type { Locale } from "@/lib/i18n";
import type { BuyNowCopy } from "@/lib/content/buyNowCopy";
import { trackFunnel, trackPaymentReturn } from "@/lib/funnelClient";
import type { Stage } from "./shared";

// Query string strony jako zewnetrzny "store". useSyncExternalStore po
// zatwierdzeniu renderu sprawdza snapshot jeszcze raz — przy nawigacji
// klienckiej (np. /koszyk -> /?checkout=true) BuyNow moze wyrenderowac sie,
// zanim router podmieni adres; wtedy dostaje drugi render z nowym query.
const noopSubscribe = () => () => {};
export function useLocationSearch(): string {
  return useSyncExternalStore(noopSubscribe, () => window.location.search, () => "");
}

// Powrot ze Stripe (redirect_status + payment_intent_client_secret) lub P24
// (p24_return + p24_session).
export type PaymentReturn =
  | { kind: "stripe"; redirectStatus: string; piSecret: string | null }
  | { kind: "p24"; p24Session: string | null };

// Wejscie z ?checkout=true (powrot z logowania / z koszyka) — otwarcie formularza.
export type CheckoutRequest = { qty: string | null };

export function readPaymentReturn(search: string): PaymentReturn | null {
  const params = new URLSearchParams(search);
  const redirectStatus = params.get("redirect_status");
  if (redirectStatus) return { kind: "stripe", redirectStatus, piSecret: params.get("payment_intent_client_secret") };
  if (params.get("p24_return") === "true") return { kind: "p24", p24Session: params.get("p24_session") };
  return null;
}

// ?checkout=true — ale NIGDY przy powrocie z platnosci (nadpisalby ekran
// sukcesu -> podwojna platnosc).
export function readCheckoutRequest(search: string): CheckoutRequest | null {
  const params = new URLSearchParams(search);
  if (params.get("checkout") !== "true" || params.get("redirect_status") || params.get("p24_return")) return null;
  return { qty: params.get("qty") };
}

/** Pierwszy ekran po powrocie z bramki (zanim API potwierdzi status). */
export function returnStage(ret: PaymentReturn): Stage {
  if (ret.kind === "stripe") {
    if (ret.redirectStatus === "failed") return "form";
    return ret.piSecret ? "processing" : "pending";
  }
  return ret.p24Session ? "processing" : "pending";
}

// Weryfikacja platnosci po powrocie — status z API (Stripe / nasze /api/p24/status),
// nie z samego query (redirect_status da sie wpisac recznie).
export function usePaymentVerification(
  ret: PaymentReturn | null,
  lang: Locale,
  t: BuyNowCopy,
  on: {
    setStage: (s: Stage) => void;
    setErrorMessage: (m: string) => void;
    setConfirmedOrderId: (id: string) => void;
  },
) {
  // Setery stanu Reacta sa stabilne — trzymamy je w refie, zeby efekt zalezal
  // tylko od samego powrotu (raz na wejscie z bramki).
  const onRef = useRef(on);
  useEffect(() => { onRef.current = on; });

  useEffect(() => {
    if (!ret) return;
    let cancelled = false;

    if (ret.kind === "stripe") {
      if (ret.redirectStatus === "failed") {
        trackFunnel("checkout_error", { lang, detail: "payment_failed" });
        trackPaymentReturn("stripe", "failed", { lang });
        return;
      }
      const piSecret = ret.piSecret;
      if (!piSecret) return;
      (async () => {
        try {
          const { default: getStripe } = await import("@/lib/getStripe");
          const stripe = await getStripe();
          const res = stripe ? await stripe.retrievePaymentIntent(piSecret) : null;
          if (cancelled) return;
          const pi = res?.paymentIntent;
          if (pi?.status === "succeeded") {
            trackPaymentReturn("stripe", "paid", { lang });
            onRef.current.setConfirmedOrderId(pi.id);
            onRef.current.setStage("success");
          } else if (pi && (pi.status === "requires_payment_method" || pi.status === "canceled")) {
            trackPaymentReturn("stripe", "failed", { lang });
            onRef.current.setStage("form");
            onRef.current.setErrorMessage(t.paymentFailed);
          } else {
            trackPaymentReturn("stripe", "pending", { lang });
            onRef.current.setStage("pending");
          }
        } catch {
          if (!cancelled) onRef.current.setStage("pending");
        }
      })();
      return () => { cancelled = true; };
    }

    const p24Session = ret.p24Session;
    if (!p24Session) return;
    let attempts = 0;
    const poll = setInterval(async () => {
      attempts++;
      try {
        const r = await fetch(`/api/p24/status?sessionId=${encodeURIComponent(p24Session)}`);
        const d = await r.json();
        if (cancelled) return;
        if (d.status === "paid") {
          clearInterval(poll);
          trackPaymentReturn("p24", "paid", { lang });
          onRef.current.setConfirmedOrderId(typeof d.orderNumber === "string" && d.orderNumber ? d.orderNumber : p24Session);
          onRef.current.setStage("success");
          return;
        }
      } catch { /* kolejna proba */ }
      if (attempts >= 12) {
        clearInterval(poll);
        if (!cancelled) {
          trackPaymentReturn("p24", "pending", { lang });
          onRef.current.setStage("pending");
        }
      }
    }, 2500);
    return () => { cancelled = true; clearInterval(poll); };
  }, [ret, lang, t]);
}
