import type { Metadata } from "next";
import { headers } from "next/headers";
import { siteUrlFromHost, ogLocale } from "@/lib/i18n";
import { ogImages } from "@/lib/seo";

const TITLE = "Formularz reklamacyjny — KalkMate";
const DESCRIPTION =
  "Zgłoś reklamację lub usterkę kalkulatora KalkMate online. Wypełnij formularz, a zgłoszenie trafi bezpośrednio do naszego zespołu.";

export async function generateMetadata(): Promise<Metadata> {
  const siteUrl = siteUrlFromHost((await headers()).get("host"));
  const url = `${siteUrl}/reklamacja`;
  return {
    title: TITLE,
    description: DESCRIPTION,
    robots: { index: true, follow: true },
    alternates: { canonical: url },
    // Wlasne OG/Twitter — bez tego dziedziczyl og:url/og:title strony glownej.
    // images jawnie: nadpisanie openGraph gubi obrazek z root layoutu.
    openGraph: {
      images: ogImages,
      title: TITLE,
      description: DESCRIPTION,
      type: "website",
      locale: ogLocale.pl,
      url,
      siteName: "KalkMate",
    },
    twitter: {
      images: ogImages,
      card: "summary_large_image",
      title: TITLE,
      description: DESCRIPTION,
    },
  };
}

export default function ReklamacjaLayout({ children }: { children: React.ReactNode }) {
  return children;
}
