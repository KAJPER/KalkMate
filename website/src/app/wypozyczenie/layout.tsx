import type { Metadata } from "next";
import { headers } from "next/headers";
import { siteUrlFromHost, ogLocale } from "@/lib/i18n";
import { ogImages } from "@/lib/seo";

const TITLE = "Wypożycz kalkulator KalkMate — od 79 zł | KalkMate";
const DESCRIPTION =
  "Wypożycz KalkMate na tydzień, miesiąc albo 2 miesiące. Dostawa do Paczkomatu, płatność BLIK lub przelewem, zwrotna kaucja 300 zł.";

export async function generateMetadata(): Promise<Metadata> {
  const siteUrl = siteUrlFromHost((await headers()).get("host"));
  const url = `${siteUrl}/wypozyczenie`;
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

export default function WypozyczenieLayout({ children }: { children: React.ReactNode }) {
  return children;
}
