import dynamic from "next/dynamic";
import { headers } from "next/headers";
import Navigation from "@/components/Navigation";
import Hero from "@/components/Hero";
import Footer from "@/components/Footer";
import { homeJsonLd, ogImages } from "@/lib/seo";
import { getVerifiedAggregateRating } from "@/lib/reviews";
import type { Metadata } from "next";
import { languageAlternates, locales, ogLocale, siteUrlFromHost } from "@/lib/i18n";
import { ClientBuyNow, ClientStickyBuyBar, ClientVideoScroll } from "@/components/ClientShell";
import { diditConfigured } from "@/lib/didit";
import { getProductCents, withCurrentPrice } from "@/lib/shopPrice";

const HowItWorks   = dynamic(() => import("@/components/HowItWorks"));
const ExamBenefits = dynamic(() => import("@/components/ExamBenefits"));
const Specs        = dynamic(() => import("@/components/Specs"));
const Gallery      = dynamic(() => import("@/components/Gallery"));
const Reviews      = dynamic(() => import("@/components/Reviews"));
const FAQ          = dynamic(() => import("@/components/FAQ"));
const RentalPromo  = dynamic(() => import("@/components/RentalPromo"));

const lang = "pl" as const;

// Canonical + hreflang dla polskiej strony głównej (przeniesione z root layout,
// żeby nie wyciekały na podstrony). Dynamiczne (nie staly obiekt) — kalkmate.eu
// serwuje ten sam kod, ale ma miec WLASNY canonical (siteUrlFromHost), inaczej
// Google widzialby na .eu wszedzie canonical do kalkmate.pl i nigdy by go nie
// zaindeksowal osobno. To celowo jedyne strony w tej witrynie, ktore przez to
// tracaj prerenderowanie statyczne — pozostale (panel, koszyk, auth...) nie sa
// tu ruszane.
export async function generateMetadata(): Promise<Metadata> {
  const siteUrl = siteUrlFromHost((await headers()).get("host"));
  return withCurrentPrice({
    // Tylko strona glowna PL (layout.tsx ma ogolny tytul dla podstron). Fraza
    // "nauka / matura" + "kamera" w tytule; opis ~152 zn. z "rozwiazanie krok po
    // kroku" i "alternatywa dla korepetycji" (pozycjonowanie: pomoc w nauce).
    // GSC 2026-10: "inteligentny kalkulator" / "kalkulator z aparatem" ~poz. 7 — frazy zostaja
    title: "Inteligentny kalkulator AI z aparatem do matury | KalkMate",
    description:
      "Zrób zdjęcie zadania z matematyki, fizyki, chemii lub biologii, a KalkMate pokaże rozwiązanie krok po kroku. Tańsza alternatywa dla korepetycji. 699 zł.",
    alternates: {
      canonical: `${siteUrl}/`,
      languages: languageAlternates(siteUrl),
    },
    // openGraph w Next.js NIE jest mergowany z layoutem (podany tu obiekt zastepuje
    // caly openGraph z src/app/layout.tsx), wiec powtarzamy tresc z layoutu + url
    // per-host i alternateLocale. Obrazek OG idzie z pliku opengraph-image (nie ustawiac images).
    openGraph: {
      images: ogImages,
      title: "KalkMate — kalkulator AI z kamerą do nauki do matury",
      description:
        "Zrób zdjęcie zadania i zobacz rozwiązanie krok po kroku. Matematyka, fizyka, chemia, biologia — tańsza alternatywa dla korepetycji.",
      type: "website",
      locale: "pl_PL",
      alternateLocale: locales.filter((l) => l !== lang).map((l) => ogLocale[l]),
      url: `${siteUrl}/`,
      siteName: "KalkMate",
    },
  });
}

export default async function Home() {
  const siteUrl = siteUrlFromHost((await headers()).get("host"));
  // Aktualna cena z panelu (lib/shopPrice.ts): Hero i dane dla Google.
  const price = await getProductCents();
  return (
    <>
      {homeJsonLd(
        lang, siteUrl, await getVerifiedAggregateRating().catch(() => null),
        price,
      ).map((json, i) => (
        <script
          key={i}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: json }}
        />
      ))}
      <Navigation lang={lang} />
      <main className="relative overflow-x-clip">
        <Hero lang={lang} price={price} />
        <ClientVideoScroll lang={lang} />
        <HowItWorks lang={lang} />
        <ExamBenefits lang={lang} />
        <Specs lang={lang} />
        <Gallery lang={lang} />
        <Reviews lang={lang} />
        {/* Wypozyczenie — tylko PL (najem z dostawa w Polsce, lib/rentals.ts). */}
        <RentalPromo identityAvailable={diditConfigured()} />
        <FAQ lang={lang} />
        <ClientBuyNow lang={lang} />
        <ClientStickyBuyBar lang={lang} />
      </main>
      <Footer lang={lang} />
    </>
  );
}
