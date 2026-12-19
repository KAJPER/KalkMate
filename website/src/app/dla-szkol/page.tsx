import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import { siteUrlFromHost, ogLocale } from "@/lib/i18n";
import { ogImages } from "@/lib/seo";
import B2bForm from "./B2bForm";

// B2B: szkoly, korepetytorzy, szkoly jezykowe / centra nauki. Formularz →
// /api/b2b-inquiry (mail na kontakt@ z replyTo klienta + potwierdzenie).

const TITLE = "KalkMate dla szkół i korepetytorów — zakup lub wynajem kalkulatorów AI";
const DESCRIPTION =
  "Kalkulatory KalkMate dla szkół, korepetytorów i centrów nauki: zakup lub wynajem większej liczby sztuk, faktura VAT, wsparcie przy wdrożeniu. Zapytaj o ofertę.";

export async function generateMetadata(): Promise<Metadata> {
  const siteUrl = siteUrlFromHost((await headers()).get("host"));
  const url = `${siteUrl}/dla-szkol`;
  return {
    title: TITLE,
    description: DESCRIPTION,
    robots: { index: true, follow: true },
    alternates: { canonical: url },
    openGraph: { images: ogImages, title: TITLE, description: DESCRIPTION, type: "website", locale: ogLocale.pl, url, siteName: "KalkMate" },
    twitter: { images: ogImages, card: "summary_large_image", title: TITLE, description: DESCRIPTION },
  };
}

const USES: [string, string][] = [
  ["Szkoły", "Zestaw do pracowni lub biblioteki na zajęcia wyrównawcze i koła maturalne. Uczniowie widzą pełny tok rozwiązania, a nauczyciel może skupić się na tych, którzy potrzebują pomocy najbardziej."],
  ["Korepetytorzy", "Uczeń ćwiczy między lekcjami i przychodzi z konkretnymi pytaniami, a nie z listą zadań, w których utknął na pierwszym kroku."],
  ["Szkoły językowe i centra nauki", "Kursy maturalne z matematyki, fizyki, chemii i biologii — wynajem na czas trwania kursu, bez zamrażania budżetu."],
];

export default function DlaSzkolPage() {
  return (
    <div className="min-h-screen bg-[#0B0B0B] text-[#F2EDE3]">
      <Navigation />
      <section className="relative overflow-hidden border-b border-[rgba(242,237,227,0.10)] pt-28 lg:pt-32">
        <div className="pointer-events-none absolute -top-32 -left-20 w-[520px] h-[520px] rounded-full bg-[#D8FF3D] opacity-[0.06] blur-[140px]" />
        <div className="max-w-4xl mx-auto px-6 pb-14 lg:pb-16 relative">
          <p className="km-mono-eyebrow text-[#D8FF3D]">[ dla instytucji ] · zakup · wynajem · faktura VAT</p>
          <h1 className="km-display text-[clamp(44px,6.5vw,88px)] mt-4 leading-[0.95]">
            KalkMate dla<br />
            <span className="italic text-[#D8FF3D]">szkół i korepetytorów</span>.
          </h1>
          <p className="mt-6 text-[16px] leading-[1.65] text-[#F2EDE3]/65 max-w-2xl">
            Potrzebujesz kilku albo kilkudziesięciu kalkulatorów na zajęcia, kurs maturalny lub do wypożyczania uczniom?
            Napisz — przygotujemy ofertę na zakup lub wynajem, z fakturą VAT.
          </p>
        </div>
      </section>

      <main className="max-w-4xl mx-auto px-6 py-14 lg:py-20 space-y-16">
        <ul className="grid sm:grid-cols-3 gap-5">
          {USES.map(([h, p]) => (
            <li key={h} className="border-t-2 border-[#D8FF3D] pt-4">
              <p className="font-semibold text-[17px]">{h}</p>
              <p className="mt-2 text-[14px] text-[#F2EDE3]/60 leading-[1.6]">{p}</p>
            </li>
          ))}
        </ul>

        <section className="border-l-2 border-[#D8FF3D] bg-[#D8FF3D]/[0.04] px-6 py-5">
          <p className="km-mono-eyebrow text-[#D8FF3D] mb-2">/ zasady egzaminów</p>
          <p className="text-[14.5px] text-[#F2EDE3]/75 leading-[1.7]">
            KalkMate jest narzędziem do nauki. Na maturze i innych egzaminach dozwolony jest wyłącznie prosty kalkulator —
            KalkMate (z kamerą i łącznością z AI) nie może być używany podczas egzaminów, sprawdzianów ani kartkówek.
            Na co dzień, bez kodu AI, działa jak zwykły kalkulator.
          </p>
        </section>

        <section id="formularz">
          <p className="km-mono-eyebrow text-[#D8FF3D] mb-3">/ zapytanie ofertowe</p>
          <h2 className="km-display text-[clamp(30px,4vw,48px)] leading-[1.05] mb-8">Napisz do nas</h2>
          <div className="relative">
            <B2bForm />
          </div>
          <p className="mt-8 text-[13.5px] text-[#F2EDE3]/50">
            Wolisz bezpośrednio? <a href="mailto:kontakt@kalkmate.pl" className="underline hover:text-[#D8FF3D]">kontakt@kalkmate.pl</a> ·
            pojedyncze sztuki kupisz w <Link href="/#kup-teraz" className="underline hover:text-[#D8FF3D]">sklepie</Link>,
            a krótkoterminowo — <Link href="/wypozyczenie" className="underline hover:text-[#D8FF3D]">wypożyczysz</Link>.
          </p>
        </section>
      </main>
      <Footer />
    </div>
  );
}
