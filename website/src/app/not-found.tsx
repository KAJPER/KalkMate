import type { Metadata } from "next";
import Link from "next/link";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";

// 404 dla calej witryny (notFound() i nieistniejace adresy).
// - Jeden <title> — wlasny komponent nie renderuje <title> (domyslny Next
//   dokladal drugi "404: This page could not be found." obok tytulu z layoutu).
// - robots: null usuwa odziedziczone z root layoutu "index, follow" (i googlebot),
//   zostaje tylko <meta name="robots" content="noindex"> wstrzykiwane przez Next
//   dla odpowiedzi 404.
export const metadata: Metadata = {
  title: "Nie znaleziono strony (404) | KalkMate",
  description: "Ta strona nie istniejealbo została przeniesiona. Wróć na stronę główną KalkMate lub do pomocy.",
  robots: null,
};

export default function NotFound() {
  return (
    <div className="min-h-screen bg-[#0B0B0B] text-[#F2EDE3] flex flex-col">
      <Navigation />
      {/* lang="pl": na /en/xyz <html lang> = "en" (wg sciezki), a tresc jest po polsku. */}
      <main lang="pl" className="flex-1 border-b border-[rgba(242,237,227,0.10)] pt-36 lg:pt-40">
        <div className="max-w-3xl mx-auto px-6 pb-20">
          <p className="km-mono-eyebrow text-[#D8FF3D]">[ błąd 404 ]</p>
          <h1 className="km-display text-[clamp(48px,7vw,96px)] mt-4 leading-[0.95]">
            Nie ma tu <span className="italic text-[#D8FF3D]">takiej</span> strony.
          </h1>
          <p className="mt-6 text-[16px] leading-[1.65] text-[#F2EDE3]/65">
            Adres jest nieprawidłowy albo strona została przeniesiona. Zacznij od strony głównej
            albo zajrzyj do pomocy i instrukcji obsługi.
          </p>
          <p lang="en" className="mt-3 text-[14px] leading-[1.65] text-[#F2EDE3]/45">
            Page not found. Go to the <Link href="/en" className="text-[#D8FF3D] hover:underline">English homepage</Link>.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/" className="bg-[#D8FF3D] text-[#0B0B0B] px-6 py-3.5 km-mono-eyebrow">
              Strona główna →
            </Link>
            <Link
              href="/pomoc"
              className="px-6 py-3.5 km-mono-eyebrow border border-[rgba(242,237,227,0.18)] hover:border-[#D8FF3D]"
            >
              Pomoc
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
