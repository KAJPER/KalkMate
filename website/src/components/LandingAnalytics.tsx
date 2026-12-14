"use client";

// Anonimowa analityka landingu (lib/funnel.ts) — BEZ cookies, localStorage i
// identyfikatorow, wiec dziala bez zgody (jak reszta lejka). Zdarzenia
// lecace do /api/funnel, kazde raz na zaladowanie strony:
//   landing_view  — wejscie na landing (mianownik konwersji)
//   scroll_depth  — 25/50/75/100% przewiniecia strony
//   section_view  — sekcja w widoku (>= 35% jej powierzchni)
//   cta_click     — klik w element z data-cta (Hero, nawigacja, stopka...)
//   faq_open      — otwarcie pytania FAQ (button z data-faq)
// Nic nie renderuje. Montowane raz na landingu w ClientBuyNow.

import { useEffect } from "react";
import type { Locale } from "@/lib/i18n";
import { captureFunnelSource, trackFunnel, trackFunnelOnce } from "@/lib/funnelClient";

const SECTIONS = ["jak-dziala", "przedmioty", "hardware", "galeria", "opinie", "wypozyczenie", "faq"];
const MILESTONES = [25, 50, 75, 100];

export default function LandingAnalytics({ lang = "pl" }: { lang?: Locale }) {
  useEffect(() => {
    captureFunnelSource(); // zrodlo z adresu/referrera zanim cokolwiek go zmieni
    trackFunnelOnce("landing_view", { lang });

    // Glebokosc przewiniecia: % calej wysokosci dokumentu u dolu okna.
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const doc = document.documentElement;
        const total = doc.scrollHeight;
        if (total <= 0) return;
        const pct = ((window.scrollY + window.innerHeight) / total) * 100;
        for (const m of MILESTONES) {
          if (pct >= m - 1) trackFunnelOnce("scroll_depth", { lang, detail: String(m) });
        }
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });

    // Sekcje w widoku. Sekcje ladowane dynamicznie (next/dynamic) pojawiaja
    // sie z opoznieniem — dlatego prosty polling zamiast jednorazowego querySelector.
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        trackFunnelOnce("section_view", { lang, detail: (e.target as HTMLElement).id });
        io.unobserve(e.target);
      }
    }, { threshold: 0.35 });
    const observed = new Set<string>();
    const attach = () => {
      for (const id of SECTIONS) {
        if (observed.has(id)) continue;
        const el = document.getElementById(id);
        if (el) { io.observe(el); observed.add(id); }
      }
      return observed.size === SECTIONS.length;
    };
    let tries = 0;
    const poll = window.setInterval(() => { if (attach() || ++tries > 20) window.clearInterval(poll); }, 1000);
    attach();

    // Klikniecia: delegacja (Hero/FAQ to komponenty serwerowe).
    const onClick = (ev: MouseEvent) => {
      const t = ev.target as Element | null;
      const faq = t?.closest?.("[data-faq]");
      if (faq) {
        // Klik otwiera, gdy panel jest jeszcze zamkniety (stan zmieni sie po handlerze).
        if (faq.getAttribute("aria-expanded") === "false") {
          trackFunnelOnce("faq_open", { lang, detail: faq.getAttribute("data-faq") || "" });
        }
        return;
      }
      const cta = t?.closest?.("[data-cta]");
      if (cta) trackFunnel("cta_click", { lang, detail: cta.getAttribute("data-cta") || "" });
    };
    document.addEventListener("click", onClick);

    return () => {
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("click", onClick);
      window.clearInterval(poll);
      io.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [lang]);

  return null;
}
