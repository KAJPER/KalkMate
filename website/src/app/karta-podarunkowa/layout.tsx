import type { Metadata } from "next";
import { headers } from "next/headers";
import { siteUrlFromHost, ogLocale } from "@/lib/i18n";
import { ogImages } from "@/lib/seo";

const TITLE = "Karta podarunkowa KalkMate — od 50 zł | KalkMate";
const DESCRIPTION =
  "Podaruj KalkMate — kalkulator AI do nauki do matury. Karta podarunkowa od 50 do 2000 zł, mail z kodem i Twoją dedykacją w wybranym dniu. BLIK, przelew lub karta.";

export async function generateMetadata(): Promise<Metadata> {
  const siteUrl = siteUrlFromHost((await headers()).get("host"));
  const url = `${siteUrl}/karta-podarunkowa`;
  return {
    title: TITLE,
    description: DESCRIPTION,
    robots: { index: true, follow: true },
    alternates: { canonical: url },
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

export default function KartaPodarunkowaLayout({ children }: { children: React.ReactNode }) {
  return children;
}
