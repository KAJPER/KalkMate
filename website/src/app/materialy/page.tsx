import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import { siteUrlFromHost, ogLocale } from "@/lib/i18n";
import { ogImages } from "@/lib/seo";
import { CONSENT_TEXT } from "@/lib/newsletter";
import LeadMagnetForm from "./LeadMagnetForm";

// Lead magnet: PDF "30 zadań maturalnych" (public/materialy, generowany przez
// scripts/generate-lead-magnet.py) + zapis na newsletter za zgoda.

const PDF_URL = "/materialy/30-zadan-maturalnych.pdf";
const TITLE = "30 zadań maturalnych z rozwiązaniami — darmowy PDF | KalkMate";
const DESCRIPTION =
  "Darmowy PDF: 30 zadań w stylu matury CKE — 12 z matematyki, 9 z fizyki i 9 z chemii — z pełnymi rozwiązaniami krok po kroku i odpowiedziami.";

export async function generateMetadata(): Promise<Metadata> {
  const siteUrl = siteUrlFromHost((await headers()).get("host"));
  const url = `${siteUrl}/materialy`;
  return {
    title: TITLE,
    description: DESCRIPTION,
    robots: { index: true, follow: true },
    alternates: { canonical: url },
    openGraph: { images: ogImages, title: TITLE, description: DESCRIPTION, type: "website", locale: ogLocale.pl, url, siteName: "KalkMate" },
    twitter: { images: ogImages, card: "summary_large_image", title: TITLE, description: DESCRIPTION },
  };
}

const SECTIONS: [string, string, string[]][] = [
  ["MAT", "12 zadań z matematyki", ["nierówności i ciągi", "logarytmy, trygonometria, geometria analityczna", "planimetria, stereometria, prawdopodobieństwo", "pochodna i optymalizacja (rozszerzenie)"]],
  ["FIZ", "9 zadań z fizyki", ["kinematyka i rzut poziomy", "dynamika, energia, prąd stały", "grawitacja, ciepło, optyka, zjawisko fotoelektryczne"]],
  ["CHE", "9 zadań z chemii", ["stężenia procentowe i molowe", "stechiometria, pH, wydajność", "redoks, wzór rzeczywisty, stała równowagi"]],
];

export default function MaterialyPage() {
  return (
    <div className="min-h-screen bg-[#0B0B0B] text-[#F2EDE3]">
      <Navigation />
      <section className="relative overflow-hidden border-b border-[rgba(242,237,227,0.10)] pt-28 lg:pt-32">
        <div className="pointer-events-none absolute -top-32 -left-20 w-[520px] h-[520px] rounded-full bg-[#D8FF3D] opacity-[0.06] blur-[140px]" />
        <div className="max-w-4xl mx-auto px-6 pb-14 lg:pb-16 relative">
          <p className="km-mono-eyebrow text-[#D8FF3D]">[ materiały ] · darmowy PDF</p>
          <h1 className="km-display text-[clamp(44px,6.5vw,88px)] mt-4 leading-[0.95]">
            30 zadań<br />
            <span className="italic text-[#D8FF3D]">maturalnych</span>.
          </h1>
          <p className="mt-6 text-[16px] leading-[1.65] text-[#F2EDE3]/65 max-w-2xl">
            Zadania w stylu arkuszy CKE z matematyki, fizyki i chemii — każde z pełnym rozwiązaniem krok po kroku
            i odpowiedzią. Rozwiąż sam, potem porównaj tok rozumowania.
          </p>
        </div>
      </section>

      <main className="max-w-4xl mx-auto px-6 py-14 lg:py-20 space-y-16">
        <ul className="grid sm:grid-cols-3 gap-5">
          {SECTIONS.map(([code, h, items]) => (
            <li key={code} className="border border-[rgba(242,237,227,0.14)] p-5">
              <p className="km-mono-eyebrow text-[#D8FF3D]">{code}</p>
              <p className="mt-2 font-semibold text-[17px]">{h}</p>
              <ul className="mt-3 space-y-1.5 text-[13.5px] text-[#F2EDE3]/60 list-disc pl-4">
                {items.map((i) => <li key={i}>{i}</li>)}
              </ul>
            </li>
          ))}
        </ul>

        <section className="border border-[#D8FF3D]/30 bg-[#D8FF3D]/[0.04] p-6 lg:p-8">
          <p className="km-mono-eyebrow text-[#D8FF3D] mb-3">/ pobierz</p>
          <h2 className="font-semibold text-[24px] mb-2">Wyślemy Ci PDF i nowe materiały przed maturą</h2>
          <p className="text-[14.5px] text-[#F2EDE3]/65 leading-[1.65] mb-6">
            Zapisz się na newsletter KalkMate — kilka maili w roku szkolnym: plan nauki, nowe zadania, przypomnienia przed
            maturą. Wypisujesz się jednym kliknięciem.
          </p>
          <LeadMagnetForm consentText={CONSENT_TEXT} pdfUrl={PDF_URL} />
        </section>

        <section className="text-[14.5px] text-[#F2EDE3]/60 leading-[1.7]">
          <p>
            Utknąłeś w zadaniu z innego zbioru? <Link href="/" className="underline hover:text-[#D8FF3D]">KalkMate</Link> robi
            zdjęcie zadania i pokazuje rozwiązanie krok po kroku. To narzędzie do nauki w domu — na maturze dozwolony jest
            wyłącznie prosty kalkulator.
          </p>
        </section>
      </main>
      <Footer />
    </div>
  );
}
