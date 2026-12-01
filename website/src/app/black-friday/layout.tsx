import type { Metadata } from "next";
import { headers } from "next/headers";
import { siteUrlFromHost, ogLocale } from "@/lib/i18n";
import { ogImages } from "@/lib/seo";
import { BLACK_FRIDAY } from "@/lib/content/promo";

const TITLE = "Black Friday 2026 — regulamin promocji | KalkMate";
const DESCRIPTION =
  "Zasady promocji Black Friday w KalkMate: kalkulator za 549 zł / 129 € (limit 50 sztuk) i wypożyczenie na miesiąc za 99 zł, 27–30 listopada 2026.";

// Promocja jest ograniczona datami (lib/content/promo.ts). Po jej koncu strona
// zostaje (regulamin dla zamowien z tego okresu, wlasciciel moze ja wykorzystac
// ponownie), ale bez indeksowania — i znika z sitemap.ts (ten sam warunek).
// Przy kolejnej edycji wystarczy zmienic daty w promo.ts.
export async function generateMetadata(): Promise<Metadata> {
  const siteUrl = siteUrlFromHost((await headers()).get("host"));
  const url = `${siteUrl}/black-friday`;
  const ended = Date.now() >= BLACK_FRIDAY.endsAt;
  return {
    title: TITLE,
    description: DESCRIPTION,
    robots: ended ? { index: false, follow: true } : { index: true, follow: true },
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

export default function BlackFridayLayout({ children }: { children: React.ReactNode }) {
  return children;
}
