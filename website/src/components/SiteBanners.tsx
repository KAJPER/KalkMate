import { headers } from "next/headers";
import SiteBannerBar from "@/components/SiteBannerBar";
import { BANNER_DISMISS_PREFIX } from "@/lib/content/banners";
import { getLiveBanners } from "@/lib/siteBanners";
import { isLocale, locales } from "@/lib/i18n";

// Banery promocyjne nad naglowkiem (lib/siteBanners.ts) — render na serwerze
// w root layoucie. Tylko strony publiczne: middleware ustawia x-kalkmate-lang
// wylacznie dla nich (nie dla /admin, /api/admin, /panel). Strona glowna
// (opcja "tylko strona glowna"): /, /en, /de, ...
//
// Pasek jest w HTML od pierwszego bajtu (bez przeskoku tresci po zaladowaniu
// JS). Odrzucony wczesniej pasek chowa inline skrypt zaraz po nim — dodaje
// regule CSS do <head> zanim przegladarka cokolwiek namaluje (bez zmiany
// atrybutow elementow, wiec bez ostrzezen hydratacji).

const HOME_PATHS = new Set(["/", ...locales.filter((l) => l !== "pl").map((l) => `/${l}`)]);

export default async function SiteBanners() {
  const h = await headers();
  const lang = h.get("x-kalkmate-lang");
  if (!isLocale(lang)) return null; // /admin, /panel itp.
  const path = (h.get("x-kalkmate-path") || "").replace(/\/+$/, "") || "/";
  if (path.startsWith("/admin") || path.startsWith("/panel")) return null;
  const banners = await getLiveBanners({ lang, isHome: HOME_PATHS.has(path) });
  if (!banners.length) return null;

  const keys = banners.filter((b) => b.dismissible).map((b) => b.key);
  // Klucze to uuid:liczba z serwera; JSON + escapowanie "<" i tak dla pewnosci.
  const script = keys.length
    ? `(function(){try{var k=${JSON.stringify(keys).replace(/</g, "\\u003c")},p=${JSON.stringify(BANNER_DISMISS_PREFIX)},c="";` +
      `for(var i=0;i<k.length;i++){if(localStorage.getItem(p+k[i])==="1")c+='[data-km-banner="'+k[i]+'"]{display:none!important}';}` +
      `if(c){var s=document.createElement("style");s.textContent=c;document.head.appendChild(s);}}catch(e){}})();`
    : "";

  return (
    <div id="km-site-banners">
      {banners.map((b) => (
        <SiteBannerBar key={b.key} banner={b} lang={lang} />
      ))}
      {script && <script dangerouslySetInnerHTML={{ __html: script }} />}
    </div>
  );
}
