import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import {
  locales,
  localeHomeUrl,
  localePath,
  siteUrlFromHost,
  languageAlternates,
  languagePathAlternates,
} from "@/lib/i18n";
import { BLACK_FRIDAY } from "@/lib/content/promo";
import { allPublished } from "@/lib/blog";

// Zastepuje dawny staly public/sitemap.xml. Next.js generuje ten plik pod
// /sitemap.xml z tej konwencji (public/sitemap.xml musial zostac usuniety,
// koliduje z ta trasa).
//
// lastModified = data ostatniej ZMIANY TRESCI danej strony — wpisywana recznie.
// Nie czas startu serwera ani mtime plikow: deploy (~/kalkmate-webhook/deploy.sh)
// buduje z czystej kopii repo/tarballa, wiec mtime kazdego pliku = chwila
// deployu, a "zmienione przy kazdym deployu" Google szybko przestaje brac pod uwage.
// PRZY ZMIANIE TRESCI STRONY (tekst, cena, FAQ, regulamin) podbij jej date tutaj.
const LAST_MODIFIED = {
  home: "2026-12-01",        // strony glowne 11 jezykow (Hero, HowItWorks, Specs, FAQ, BuyNow, JSON-LD)
  pomoc: "2026-12-01",       // PomocContent + /xx/pomoc
  regulamin: "2026-11-18",   // src/content/legal/regulamin
  polityka: "2026-12-02",    // src/content/legal/polityka
  wypozyczenie: "2026-11-18",
  reklamacja: "2026-10-17",
  blackFriday: "2026-11-15",
} as const;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = siteUrlFromHost((await headers()).get("host"));
  // hreflang miedzy wersjami jezykowymi (lista jezykow z lib/i18n.ts) + x-default
  // (wersja polska bez prefiksu) — tak samo jak w <link rel="alternate"> stron.
  const homeAlt = { languages: languageAlternates(siteUrl) };
  const pathAlt = (path: string) => ({ languages: languagePathAlternates(path, siteUrl) });

  const homes: MetadataRoute.Sitemap = locales.map((l) => ({
    url: localeHomeUrl(l, siteUrl),
    lastModified: LAST_MODIFIED.home,
    changeFrequency: "weekly",
    priority: l === "pl" ? 1.0 : 0.9,
    alternates: homeAlt,
  }));
  const pomocAlt = pathAlt("/pomoc");
  const pomoc: MetadataRoute.Sitemap = locales.map((l) => ({
    url: `${siteUrl}${localePath(l, "/pomoc")}`,
    lastModified: LAST_MODIFIED.pomoc,
    changeFrequency: "weekly",
    priority: l === "pl" ? 0.6 : 0.5,
    alternates: pomocAlt,
  }));

  // Regulamin i polityka prywatnosci — wersja polska + tlumaczenia.
  const legal: MetadataRoute.Sitemap = (
    [
      ["/regulamin", LAST_MODIFIED.regulamin],
      ["/polityka-prywatnosci", LAST_MODIFIED.polityka],
    ] as const
  ).flatMap(([path, lastModified]) => {
    const legalAlt = pathAlt(path);
    return locales.map((l) => ({
      url: `${siteUrl}${localePath(l, path)}`,
      lastModified,
      changeFrequency: "monthly" as const,
      priority: l === "pl" ? 0.3 : 0.2,
      alternates: legalAlt,
    }));
  });

  // Strony tylko po polsku — bez alternates (brak odpowiednikow jezykowych).
  const plOnly: MetadataRoute.Sitemap = [
    {
      url: `${siteUrl}/wypozyczenie`,
      lastModified: LAST_MODIFIED.wypozyczenie,
      changeFrequency: "monthly",
      priority: 0.6,
    },
    {
      url: `${siteUrl}/reklamacja`,
      lastModified: LAST_MODIFIED.reklamacja,
      changeFrequency: "yearly",
      priority: 0.2,
    },
  ];
  // /black-friday tylko do konca promocji (po niej strona ma noindex —
  // black-friday/layout.tsx, ten sam warunek). Nowe daty w promo.ts = wraca.
  if (Date.now() < BLACK_FRIDAY.endsAt) {
    plOnly.push({
      url: `${siteUrl}/black-friday`,
      lastModified: LAST_MODIFIED.blackFriday,
      changeFrequency: "daily",
      priority: 0.5,
    });
  }

  // Blog: lista + kazdy opublikowany wpis (lastModified = updatedAt wpisu —
  // zmienia sie tylko przy edycji z aplikacji admina). Blad bazy nie moze
  // wywrocic calej mapy strony.
  const blog: MetadataRoute.Sitemap = [];
  try {
    const posts = await allPublished();
    if (posts.length > 0) {
      blog.push({
        url: `${siteUrl}/blog`,
        lastModified: posts.reduce((m, p) => (p.updatedAt > m ? p.updatedAt : m), posts[0].updatedAt),
        changeFrequency: "weekly",
        priority: 0.7,
      });
      for (const p of posts) {
        blog.push({
          url: `${siteUrl}/blog/${p.slug}`,
          lastModified: p.updatedAt,
          changeFrequency: "monthly",
          priority: 0.6,
        });
      }
    }
  } catch (e) {
    console.error("[sitemap] blog", e);
  }

  return [...homes, ...pomoc, ...legal, ...plOnly, ...blog];
}
