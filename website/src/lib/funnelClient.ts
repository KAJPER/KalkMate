// Klient lejka zakupowego (/api/funnel, lib/funnel.ts). Anonimowo, bez
// cookies i bez localStorage/sessionStorage — dziala bez zgody na analityke.
// Nic nie jest zapisywane w urzadzeniu; zrodlo wejscia (kanal + kampania)
// liczymy z adresu i referrera strony (pierwsze zaladowanie karty) i trzymamy tylko w pamieci karty.
// Bledy sa ignorowane.

import type { Locale } from "@/lib/i18n";

export type ClientFunnelEvent =
  | "landing_view" | "view_buy" | "sticky_click" | "form_open" | "form_submit"
  | "scroll_depth" | "section_view" | "cta_click" | "faq_open" | "plan_interact"
  | "coupon_result" | "checkout_error" | "checkout_close";

// Zdarzenia, do ktorych automatycznie dopinamy przedzial czasu od zaladowania strony.
const TIMED: ClientFunnelEvent[] = ["view_buy", "form_open", "form_submit"];

// Ta sama regula co deviceFromUserAgent na serwerze (spojne kroki lejka).
function device(): "mobile" | "desktop" {
  try {
    return /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ? "mobile" : "desktop";
  } catch {
    return "desktop";
  }
}

// Przedzialy czasu od zaladowania strony (te same co TIME_BUCKETS w lib/funnel.ts).
export function timeBucket(ms: number): string {
  const s = ms / 1000;
  if (s < 10) return "lt10s";
  if (s < 30) return "10-30s";
  if (s < 60) return "30-60s";
  if (s < 180) return "1-3m";
  if (s < 600) return "3-10m";
  return "gt10m";
}

const AD_IDS = ["gclid", "gbraid", "wbraid", "msclkid", "ttclid", "fbclid"];

// Zrodlo odslony: tylko utm_* (wartosci) + flagi obecnosci identyfikatorow
// reklam (bez ich wartosci) + SAMA NAZWA HOSTA referrera (bez sciezki/query).
let src: { q: string; rf: string } | null = null;
function source(): { q: string; rf: string } {
  if (src) return src;
  let q = "";
  let rf = "";
  try {
    const p = new URLSearchParams(window.location.search);
    const out = new URLSearchParams();
    for (const k of ["utm_source", "utm_medium", "utm_campaign"]) {
      const v = p.get(k);
      if (v) out.set(k, v.slice(0, 60));
    }
    for (const k of AD_IDS) if (p.has(k)) out.set(k, "1");
    q = out.toString();
    if (document.referrer) rf = new URL(document.referrer).hostname.slice(0, 100);
  } catch { /* ignore */ }
  src = { q, rf };
  return src;
}
// Wywolywane przy ladowaniu landingu, zanim nawigacja zmieni adres.
export function captureFunnelSource(): void { source(); }

/** Zrodlo dla serwerowych zdarzen lejka (payment_start) — pole body.funnelSource; serwer klasyfikuje i waliduje. */
export function funnelSourceFields(): { q: string; rf: string } {
  return source();
}

export interface FunnelCtx { lang?: Locale; country?: string | null; detail?: string }

export function trackFunnel(event: ClientFunnelEvent, ctx: FunnelCtx = {}): void {
  if (typeof window === "undefined") return;
  try {
    let detail = ctx.detail ?? null;
    if (!detail && TIMED.includes(event)) detail = timeBucket(performance.now());
    const s = source();
    const body = JSON.stringify({
      event, lang: ctx.lang ?? null, country: ctx.country ?? null, device: device(),
      detail, q: s.q || undefined, rf: s.rf || undefined,
    });
    const blob = new Blob([body], { type: "application/json" });
    if (navigator.sendBeacon?.("/api/funnel", blob)) return;
    fetch("/api/funnel", { method: "POST", body, keepalive: true, headers: { "Content-Type": "application/json" } }).catch(() => {});
  } catch {
    /* ignore */
  }
}

// Raz na zaladowanie strony (per sciezka — nawigacja miedzy jezykami to inna strona).
const sent = new Set<string>();
export function trackFunnelOnce(event: ClientFunnelEvent, ctx: FunnelCtx = {}): void {
  if (typeof window === "undefined") return;
  const key = `${event}:${ctx.detail ?? ""}:${window.location.pathname}`;
  if (sent.has(key)) return;
  sent.add(key);
  trackFunnel(event, ctx);
}

// Powrot z bramki platnosci (P24/Stripe) z wynikiem znanym na stronie —
// max raz na odslone i bramke (StrictMode / ponowny render nie dubluje).
let returnSent = false;
export function trackPaymentReturn(provider: "p24" | "stripe", result: "paid" | "pending" | "failed", ctx: FunnelCtx = {}): void {
  if (typeof window === "undefined" || returnSent) return;
  returnSent = true;
  try {
    const s = source();
    const body = JSON.stringify({
      event: "payment_return", provider, detail: result, lang: ctx.lang ?? null, country: ctx.country ?? null,
      device: device(), q: s.q || undefined, rf: s.rf || undefined,
    });
    const blob = new Blob([body], { type: "application/json" });
    if (navigator.sendBeacon?.("/api/funnel", blob)) return;
    fetch("/api/funnel", { method: "POST", body, keepalive: true, headers: { "Content-Type": "application/json" } }).catch(() => {});
  } catch {
    /* ignore */
  }
}
