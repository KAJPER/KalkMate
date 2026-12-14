"use client";

import { useEffect, useState } from "react";
import type { PublicBanner } from "@/lib/siteBanners";
import { BANNER_DISMISS_PREFIX } from "@/lib/content/banners";

// Jeden pasek promocyjny (dane z serwera — components/SiteBanners.tsx).
// Tekst jako zwykly tekst (React escapuje), kolory z palety serwera.
// Odrzucenie: localStorage "km-banner:<id>:<wersja>" (bez cookies) — skrypt
// w SiteBanners chowa odrzucony pasek jeszcze przed pierwszym malowaniem.

type Ui = { close: string; copy: string; copied: string; code: string; more: string; region: string };
const UI: Record<"pl" | "en" | "de", Ui> = {
  pl: { close: "Zamknij komunikat", copy: "Kopiuj", copied: "Skopiowano", code: "Kod", more: "Zobacz", region: "Promocja" },
  en: { close: "Dismiss announcement", copy: "Copy", copied: "Copied", code: "Code", more: "Learn more", region: "Promotion" },
  de: { close: "Hinweis schließen", copy: "Kopieren", copied: "Kopiert", code: "Code", more: "Mehr", region: "Aktion" },
};

export default function SiteBannerBar({ banner, lang }: { banner: PublicBanner; lang: string }) {
  const ui = UI[lang === "pl" || lang === "de" ? lang : "en"];
  const storageKey = BANNER_DISMISS_PREFIX + banner.key;
  const [hidden, setHidden] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!banner.dismissible) return;
    let dismissed = false;
    try { dismissed = localStorage.getItem(storageKey) === "1"; } catch { /* prywatne okno */ }
    // Odczyt localStorage tylko w przegladarce — po hydratacji (pasek i tak juz ukryty CSS-em).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (dismissed) setHidden(true);
  }, [banner.dismissible, storageKey]);

  if (hidden) return null;

  const dismiss = () => {
    try { localStorage.setItem(storageKey, "1"); } catch { /* bez pamieci — tylko do odswiezenia */ }
    setHidden(true);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(banner.couponCode);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = banner.couponCode;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch { /* nic */ }
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const linkProps = banner.external ? { target: "_blank", rel: "noopener noreferrer" } : {};
  const label = banner.linkLabel || ui.more;

  return (
    <aside
      data-km-banner={banner.key}
      aria-label={ui.region}
      className="relative z-50"
      style={{ backgroundColor: banner.bg, color: banner.fg }}
    >
      <div className={`mx-auto max-w-[1400px] min-h-9 px-4 lg:px-10 py-1.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[13px] sm:text-[14px] leading-snug text-center ${banner.dismissible ? "pr-11 lg:pr-14" : ""}`}>
        {banner.linkUrl && !banner.linkLabel ? (
          <a href={banner.linkUrl} {...linkProps} className="font-semibold underline-offset-2 hover:underline">
            {banner.text}
          </a>
        ) : (
          <span className="font-semibold">{banner.text}</span>
        )}
        {banner.couponCode && (
          <span className="inline-flex items-center gap-1.5">
            <span className="opacity-80">{ui.code}:</span>
            <code className="font-mono font-bold tracking-wider px-1.5 py-0.5 border border-current/40 rounded-sm">{banner.couponCode}</code>
            <button
              type="button"
              onClick={copy}
              className="underline underline-offset-2 hover:no-underline min-h-6 px-1"
              aria-live="polite"
            >
              {copied ? ui.copied : ui.copy}
            </button>
          </span>
        )}
        {banner.linkUrl && banner.linkLabel && (
          <a href={banner.linkUrl} {...linkProps} className="underline underline-offset-2 hover:no-underline font-medium">
            {label} →
          </a>
        )}
      </div>
      {banner.dismissible && (
        <button
          type="button"
          onClick={dismiss}
          aria-label={ui.close}
          className="absolute right-1 lg:right-4 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center text-lg leading-none opacity-75 hover:opacity-100"
        >
          <span aria-hidden>×</span>
        </button>
      )}
    </aside>
  );
}
