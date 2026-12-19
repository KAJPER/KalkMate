import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import { siteUrlFromHost, ogLocale } from "@/lib/i18n";
import { ogImages } from "@/lib/seo";
import { DEFAULT_PRODUCT_CENTS, getPublicShopPrice, priceLabelPln } from "@/lib/shopPrice";

// Landing dla rodzicow maturzystow (PL). Argumenty: koszt vs korepetycje,
// brak rozpraszaczy jak w telefonie, bezpieczenstwo — i uczciwie: KalkMate
// NIE jest dozwolony na maturze, sluzy do nauki w domu.

const TITLE = "KalkMate dla rodziców — wsparcie w nauce do matury taniej niż korepetycje";
const DESCRIPTION =
  "Kalkulator z kamerą i AI, który pokazuje rozwiązania zadań maturalnych krok po kroku. Jednorazowy koszt zamiast cotygodniowych korepetycji, bez telefonu i rozpraszaczy. Uczciwie: służy do nauki, nie na egzamin.";

export async function generateMetadata(): Promise<Metadata> {
  const siteUrl = siteUrlFromHost((await headers()).get("host"));
  const url = `${siteUrl}/dla-rodzicow`;
  return {
    title: TITLE,
    description: DESCRIPTION,
    robots: { index: true, follow: true },
    alternates: { canonical: url },
    openGraph: { images: ogImages, title: TITLE, description: DESCRIPTION, type: "website", locale: ogLocale.pl, url, siteName: "KalkMate" },
    twitter: { images: ogImages, card: "summary_large_image", title: TITLE, description: DESCRIPTION },
  };
}

// Orientacyjna stawka korepetycji (zl/h) do kalkulacji — celowo ostrozna.
const TUTOR_RATE = 100;

const FAQ: { q: string; a: string }[] = [
  {
    q: "Czy KalkMate można używać na maturze?",
    a: "Nie. Na maturze wolno korzystać wyłącznie z prostego kalkulatora (tam, gdzie CKE go dopuszcza). KalkMate ma kamerę i łączność z AI, więc na egzamin nie wolno go wnosić. To narzędzie do nauki w domu — pomaga zrozumieć zadania, zanim dziecko usiądzie do arkusza.",
  },
  {
    q: "Czy dziecko nie będzie po prostu przepisywać wyników?",
    a: "KalkMate pokazuje pełny tok rozwiązania krok po kroku, a nie sam wynik — tak jak dobre rozwiązania w zbiorach zadań. Najlepiej działa, gdy uczeń najpierw próbuje sam, a potem porównuje swój sposób z rozwiązaniem. Warto o tym porozmawiać na starcie.",
  },
  {
    q: "Co z dostępem do internetu i treściami?",
    a: "Kalkulator łączy się z WiFi tylko po to, żeby wysłać zdjęcie zadania i odebrać rozwiązanie. Nie ma przeglądarki, mediów społecznościowych, gier ani powiadomień. Bez WiFi działa jak zwykły kalkulator, a do tego ma notatki i sprawdziany wgrane z panelu.",
  },
  {
    q: "Jakie przedmioty obsługuje?",
    a: "Przygotowany jest pod zadania maturalne z matematyki, fizyki, chemii i biologii (poziom podstawowy i rozszerzony), w oparciu o standardy oceniania CKE.",
  },
  {
    q: "Czy można najpierw wypożyczyć?",
    a: "Tak — KalkMate można wypożyczyć na określony czas, np. na ostatnie miesiące przed maturą. Szczegóły na stronie wypożyczenia.",
  },
];

export default async function DlaRodzicowPage() {
  const siteUrl = siteUrlFromHost((await headers()).get("host"));
  const cents = await getPublicShopPrice().then((p) => p.cents.pln).catch(() => DEFAULT_PRODUCT_CENTS.pln);
  const price = priceLabelPln(cents);
  const hoursEquivalent = Math.max(1, Math.round(cents / 100 / TUTOR_RATE));
  // 2 lekcje tygodniowo przez ~30 tygodni roku szkolnego
  const yearOfTutoring = 2 * 30 * TUTOR_RATE;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    url: `${siteUrl}/dla-rodzicow`,
  };

  return (
    <div className="min-h-screen bg-[#0B0B0B] text-[#F2EDE3]">
      <Navigation />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />

      <section className="relative overflow-hidden border-b border-[rgba(242,237,227,0.10)] pt-28 lg:pt-32">
        <div className="pointer-events-none absolute -top-32 -left-20 w-[520px] h-[520px] rounded-full bg-[#D8FF3D] opacity-[0.06] blur-[140px]" />
        <div className="max-w-4xl mx-auto px-6 pb-14 lg:pb-16 relative">
          <p className="km-mono-eyebrow text-[#D8FF3D]">[ dla rodziców ] · matura bez fortuny</p>
          <h1 className="km-display text-[clamp(44px,6.5vw,88px)] mt-4 leading-[0.95]">
            Pomoc w nauce,<br />
            <span className="italic text-[#D8FF3D]">kiedy jej potrzeba</span>.
          </h1>
          <p className="mt-6 text-[16px] leading-[1.65] text-[#F2EDE3]/65 max-w-2xl">
            KalkMate to kalkulator z kamerą: dziecko robi zdjęcie zadania z matematyki, fizyki, chemii lub biologii,
            a na ekranie pojawia się rozwiązanie krok po kroku. O 22:00 w niedzielę też — wtedy, gdy korepetytor
            nie odbiera, a zadanie domowe nie chce wyjść.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/#kup-teraz" data-cta="parents_buy" className="px-6 py-4 km-mono-eyebrow bg-[#D8FF3D] text-[#0B0B0B] hover:bg-[#F2EDE3] transition-colors">
              Zobacz KalkMate · {price} →
            </Link>
            <Link href="/wypozyczenie" className="px-6 py-4 km-mono-eyebrow border border-[rgba(242,237,227,0.25)] hover:border-[#D8FF3D] transition-colors">
              Albo wypożycz na czas nauki
            </Link>
          </div>
        </div>
      </section>

      <main className="max-w-4xl mx-auto px-6 py-14 lg:py-20 space-y-16">
        <section>
          <p className="km-mono-eyebrow text-[#D8FF3D] mb-3">/ 01 · koszty</p>
          <h2 className="km-display text-[clamp(30px,4vw,48px)] leading-[1.05]">Jednorazowo zamiast co tydzień</h2>
          <div className="mt-8 grid sm:grid-cols-2 gap-5">
            <div className="border border-[rgba(242,237,227,0.14)] p-6">
              <p className="km-mono-eyebrow text-[#F2EDE3]/55">Korepetycje (orientacyjnie)</p>
              <p className="km-display text-[40px] mt-3 leading-none">~{yearOfTutoring.toLocaleString("pl-PL")} zł</p>
              <p className="mt-3 text-[14px] text-[#F2EDE3]/65 leading-[1.6]">
                2 lekcje w tygodniu × ok. 30 tygodni roku szkolnego × ok. {TUTOR_RATE} zł/h. Stawki w dużych miastach bywają wyższe.
              </p>
            </div>
            <div className="border border-[#D8FF3D]/40 bg-[#D8FF3D]/[0.05] p-6">
              <p className="km-mono-eyebrow text-[#D8FF3D]">KalkMate</p>
              <p className="km-display text-[40px] mt-3 leading-none">{price}</p>
              <p className="mt-3 text-[14px] text-[#F2EDE3]/65 leading-[1.6]">
                Jednorazowo — mniej więcej tyle, co {hoursEquivalent} {hoursEquivalent === 1 ? "godzina" : hoursEquivalent < 5 ? "godziny" : "godzin"} korepetycji.
                W zestawie pakiet tokenów AI na start; kolejne można dokupić w panelu, gdy się skończą.
              </p>
            </div>
          </div>
          <p className="mt-6 text-[14.5px] text-[#F2EDE3]/60 leading-[1.7] max-w-3xl">
            Uczciwie: KalkMate nie zastąpi dobrego nauczyciela, który zna Twoje dziecko. Świetnie za to wypełnia czas między
            lekcjami i pozwala skupić płatne godziny na tym, co naprawdę trudne — zamiast na zadaniach, które wystarczy raz
            zobaczyć rozwiązane krok po kroku.
          </p>
        </section>

        <section>
          <p className="km-mono-eyebrow text-[#D8FF3D] mb-3">/ 02 · skupienie</p>
          <h2 className="km-display text-[clamp(30px,4vw,48px)] leading-[1.05]">Kalkulator, nie telefon</h2>
          <ul className="mt-8 grid sm:grid-cols-3 gap-5">
            {[
              ["Bez aplikacji", "Nie ma przeglądarki, mediów społecznościowych, gier ani powiadomień. Nauka nie kończy się po 3 minutach przewijania."],
              ["Na co dzień zwykły kalkulator", "Tryb AI otwiera się kodem. Bez kodu urządzenie działa jak zwykły kalkulator."],
              ["Notatki i sprawdziany", "Materiały wgrywa się przez panel na kalkmate.pl — na urządzeniu tylko do czytania."],
            ].map(([h, p]) => (
              <li key={h} className="border-t-2 border-[#D8FF3D] pt-4">
                <p className="font-semibold text-[16px]">{h}</p>
                <p className="mt-2 text-[14px] text-[#F2EDE3]/60 leading-[1.6]">{p}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="border-l-2 border-[#D8FF3D] bg-[#D8FF3D]/[0.04] px-6 py-6">
          <p className="km-mono-eyebrow text-[#D8FF3D] mb-2">/ 03 · zasady egzaminu</p>
          <h2 className="font-semibold text-[22px]">Na maturę — nie. Do nauki — tak.</h2>
          <p className="mt-3 text-[15px] text-[#F2EDE3]/75 leading-[1.7]">
            Na maturze wolno mieć tylko prosty kalkulator (tam, gdzie CKE go dopuszcza). KalkMate ma kamerę i łączność z AI,
            więc <strong>nie wolno go wnosić na egzamin</strong> — tak samo jak telefonu czy smartwatcha. Wniesienie
            niedozwolonego urządzenia może skończyć się unieważnieniem egzaminu. KalkMate służy do nauki w domu: żeby w maju
            dziecko umiało rozwiązać zadanie samo.
          </p>
        </section>

        <section>
          <p className="km-mono-eyebrow text-[#D8FF3D] mb-3">/ 04 · bezpieczeństwo</p>
          <h2 className="km-display text-[clamp(30px,4vw,48px)] leading-[1.05]">Spokojna głowa</h2>
          <ul className="mt-6 space-y-3 text-[15px] text-[#F2EDE3]/70 leading-[1.65] list-disc pl-5">
            <li>Kalkulator łączy się wyłącznie z serwerem KalkMate (zadanie → rozwiązanie) — bez kontaktu z innymi użytkownikami i bez reklam.</li>
            <li>24 miesiące gwarancji, polski producent, kontakt bezpośrednio z nami: kontakt@kalkmate.pl.</li>
            <li>Tryb AI zabezpieczony kodem, który ustawiacie sami — bez niego urządzenie jest zwykłym kalkulatorem.</li>
          </ul>
        </section>

        <section>
          <p className="km-mono-eyebrow text-[#D8FF3D] mb-3">/ 05 · pytania</p>
          <h2 className="km-display text-[clamp(30px,4vw,48px)] leading-[1.05]">Najczęstsze pytania rodziców</h2>
          <div className="mt-8 divide-y divide-[rgba(242,237,227,0.10)] border-y border-[rgba(242,237,227,0.10)]">
            {FAQ.map((f) => (
              <details key={f.q} className="group py-5">
                <summary className="cursor-pointer list-none flex justify-between gap-4 font-semibold text-[16px]">
                  {f.q}
                  <span className="text-[#D8FF3D] group-open:rotate-45 transition-transform">+</span>
                </summary>
                <p className="mt-3 text-[14.5px] text-[#F2EDE3]/65 leading-[1.7]">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="grid sm:grid-cols-2 gap-5">
          <Link href="/materialy" className="block border border-[rgba(242,237,227,0.14)] p-6 hover:border-[#D8FF3D] transition-colors">
            <p className="km-mono-eyebrow text-[#D8FF3D]">Darmowy PDF</p>
            <p className="mt-2 font-semibold text-[18px]">30 zadań maturalnych z rozwiązaniami →</p>
            <p className="mt-2 text-[14px] text-[#F2EDE3]/60">Matematyka, fizyka, chemia — w stylu arkuszy CKE.</p>
          </Link>
          <Link href="/#kup-teraz" data-cta="parents_buy_bottom" className="block border border-[#D8FF3D]/40 bg-[#D8FF3D]/[0.05] p-6 hover:bg-[#D8FF3D]/[0.1] transition-colors">
            <p className="km-mono-eyebrow text-[#D8FF3D]">Sklep</p>
            <p className="mt-2 font-semibold text-[18px]">Zamów KalkMate · {price} →</p>
            <p className="mt-2 text-[14px] text-[#F2EDE3]/60">Personalizowany pod zamówienie, 24 miesiące gwarancji.</p>
          </Link>
        </section>
      </main>

      <Footer />
    </div>
  );
}
