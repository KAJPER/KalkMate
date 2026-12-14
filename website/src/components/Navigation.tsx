"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCart } from "@/components/CartContext";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import { localeHome, localeLabel, type Locale } from "@/lib/i18n";
import { RENTAL_FROM_PLN } from "@/lib/content/rentalPlans";

const links = [
  { href: "#jak-dziala", n: "01" },
  { href: "#przedmioty", n: "02" },
  { href: "#hardware", n: "03" },
  { href: "#galeria", n: "04" },
  { href: "#faq", n: "05" },
];

const content: Record<Locale, {
  navLabels: string[];
  panel: string;
  cart: string;
  cartAria: string;
  menu: string;
  panelLogin: string;
  cartMobile: string;
}> = {
  pl: {
    navLabels: ["Jak działa", "Przedmioty", "Hardware", "Galeria", "FAQ"],
    panel: "Panel ↗",
    cart: "Koszyk",
    cartAria: "Koszyk",
    menu: "Menu",
    panelLogin: "Panel · Logowanie ↗",
    cartMobile: "Koszyk",
  },
  en: {
    navLabels: ["How it works", "Subjects", "Hardware", "Gallery", "FAQ"],
    panel: "Panel ↗",
    cart: "Cart",
    cartAria: "Cart",
    menu: "Menu",
    panelLogin: "Panel · Sign in ↗",
    cartMobile: "Cart",
  },
  de: {
    navLabels: ["So funktioniert's", "Fächer", "Hardware", "Galerie", "FAQ"],
    panel: "Panel ↗",
    cart: "Warenkorb",
    cartAria: "Warenkorb",
    menu: "Menü",
    panelLogin: "Panel · Anmelden ↗",
    cartMobile: "Warenkorb",
  },
  cs: {
    navLabels: ["Jak to funguje", "Předměty", "Hardware", "Galerie", "FAQ"],
    panel: "Panel ↗",
    cart: "Košík",
    cartAria: "Košík",
    menu: "Menu",
    panelLogin: "Panel · Přihlášení ↗",
    cartMobile: "Košík",
  },
  sk: {
    navLabels: ["Ako to funguje", "Predmety", "Hardvér", "Galéria", "FAQ"],
    panel: "Panel ↗",
    cart: "Košík",
    cartAria: "Košík",
    menu: "Menu",
    panelLogin: "Panel · Prihlásenie ↗",
    cartMobile: "Košík",
  },
  lt: {
    navLabels: ["Kaip veikia", "Dalykai", "Įranga", "Galerija", "DUK"],
    panel: "Skydelis ↗",
    cart: "Krepšelis",
    cartAria: "Krepšelis",
    menu: "Meniu",
    panelLogin: "Skydelis · Prisijungti ↗",
    cartMobile: "Krepšelis",
  },
  be: {
    navLabels: ["Як працуе", "Прадметы", "Абсталяванне", "Галерэя", "FAQ"],
    panel: "Панэль ↗",
    cart: "Кошык",
    cartAria: "Кошык",
    menu: "Меню",
    panelLogin: "Панэль · Уваход ↗",
    cartMobile: "Кошык",
  },
  es: {
    navLabels: ["Cómo funciona", "Asignaturas", "Hardware", "Galería", "FAQ"],
    panel: "Panel ↗",
    cart: "Carrito",
    cartAria: "Carrito",
    menu: "Menú",
    panelLogin: "Panel · Iniciar sesión ↗",
    cartMobile: "Carrito",
  },
  pt: {
    navLabels: ["Como funciona", "Disciplinas", "Hardware", "Galeria", "FAQ"],
    panel: "Painel ↗",
    cart: "Carrinho",
    cartAria: "Carrinho",
    menu: "Menu",
    panelLogin: "Painel · Iniciar sessão ↗",
    cartMobile: "Carrinho",
  },
  fr: {
    navLabels: ["Fonctionnement", "Matières", "Matériel", "Galerie", "FAQ"],
    panel: "Espace client ↗",
    cart: "Panier",
    cartAria: "Panier",
    menu: "Menu",
    panelLogin: "Espace client · Connexion ↗",
    cartMobile: "Panier",
  },
  it: {
    navLabels: ["Come funziona", "Materie", "Hardware", "Galleria", "FAQ"],
    panel: "Pannello ↗",
    cart: "Carrello",
    cartAria: "Carrello",
    menu: "Menu",
    panelLogin: "Pannello · Accedi ↗",
    cartMobile: "Carrello",
  },
};

// switchPath: podstrona obecna we wszystkich jezykach (np. "/regulamin") —
// przelacznik jezyka prowadzi wtedy do niej zamiast na strone glowna.
export default function Navigation({ lang = "pl", switchPath }: { lang?: Locale; switchPath?: string }) {
  const t = content[lang];
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [clock, setClock] = useState("");
  const { totalItems, openDrawer } = useCart();
  // Kotwice sekcji (#jak-dziala...) istnieja tylko na stronie glownej — na
  // podstronach (blog, regulamin...) prowadza z powrotem na strone glowna.
  const pathname = usePathname();
  const homePath = localeHome(lang);
  const onHome = pathname === homePath;
  const anchor = (h: string) => (onHome ? h : `${homePath}${h}`);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const tick = () => {
      const d = new Date();
      const pad = (n: number) => n.toString().padStart(2, "0");
      setClock(`${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`);
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);

  return (
    <header
      // sticky (nie fixed): baner promocyjny z root layoutu (SiteBanners) stoi NAD
      // naglowkiem w normalnym przeplywie i odsuwa go w dol, a po przewinieciu
      // naglowek przykleja sie do gory jak dawniej. Ujemny margines = naglowek
      // nie zajmuje miejsca w przeplywie (tresc pod nim jak przy fixed).
      className={`sticky top-0 -mb-[65px] z-40 transition-colors duration-300 ${
        scrolled
          ? "bg-[#0B0B0B]/85 backdrop-blur-md border-b border-[rgba(242,237,227,0.10)]"
          : "bg-transparent border-b border-transparent"
      }`}
    >
      <div className="mx-auto max-w-[1400px] px-5 lg:px-10">
        <div className="flex items-center justify-between h-16">
          <a href={onHome ? "#top" : homePath} className="flex items-baseline gap-2 group">
            <span className="km-display text-[26px] tracking-tight leading-none text-[#F2EDE3]">
              Kalk<span className="italic text-[#D8FF3D]">Mate</span>
            </span>
            <span className="km-mono-eyebrow text-[#F2EDE3]/55 hidden sm:inline">
              /v2.1.8
            </span>
          </a>

          <nav className="hidden lg:flex items-center gap-5 xl:gap-8 whitespace-nowrap">
            {links.map((l, i) => (
              <a
                key={l.href}
                href={anchor(l.href)}
                className="group flex items-baseline gap-1.5 text-[13.5px] text-[#F2EDE3]/70 hover:text-[#F2EDE3] transition-colors"
              >
                <span className="km-mono-eyebrow text-[#F2EDE3]/55 group-hover:text-[#D8FF3D] transition-colors">
                  {l.n}
                </span>
                <span>{t.navLabels[i]}</span>
              </a>
            ))}
            {lang === "pl" && (
              <Link
                href="/#wypozyczenie"
                data-cta="nav_rent"
                className="text-[13.5px] text-[#0B0B0B] bg-[#D8FF3D] px-2.5 py-1 hover:bg-[#F2EDE3] transition-colors"
              >
                Wypożycz
              </Link>
            )}
            {lang === "pl" && (
              <Link href="/blog" className="text-[13.5px] text-[#F2EDE3]/70 hover:text-[#F2EDE3] transition-colors">
                Blog
              </Link>
            )}
          </nav>

          <div className="hidden lg:flex items-center gap-4 xl:gap-5 whitespace-nowrap">
            <span className="km-mono-eyebrow text-[#F2EDE3]/55 tabular-nums hidden 2xl:inline">
              {`${localeLabel[lang]} · ${clock}`}
            </span>
            <LanguageSwitcher current={lang} path={switchPath} />
            <a
              href="/auth/signin"
              className="inline-flex items-center gap-2 px-4 py-2 km-mono-eyebrow text-[#F2EDE3]/80 border border-[rgba(242,237,227,0.20)] hover:border-[#D8FF3D] hover:text-[#F2EDE3] transition-colors"
            >
              {t.panel}
            </a>
            {/* Cart button */}
            <button
              onClick={openDrawer}
              className="relative inline-flex items-center gap-2 px-4 py-2 bg-[#D8FF3D] text-[#0B0B0B] km-mono-eyebrow hover:bg-[#F2EDE3] transition-colors"
              aria-label={t.cartAria}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z" />
                <line x1="3" y1="6" x2="21" y2="6" />
                <path d="M16 10a4 4 0 01-8 0" />
              </svg>
              {t.cart}
              {totalItems > 0 && (
                <span className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-[#0B0B0B] text-[#D8FF3D] rounded-full flex items-center justify-center text-[10px] font-bold border border-[#D8FF3D]">
                  {totalItems}
                </span>
              )}
            </button>
          </div>

          {/* Mobile: cart icon + menu */}
          <div className="lg:hidden flex items-center gap-3">
            <button
              onClick={openDrawer}
              className="relative p-2 text-[#F2EDE3]"
              aria-label={t.cartAria}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z" />
                <line x1="3" y1="6" x2="21" y2="6" />
                <path d="M16 10a4 4 0 01-8 0" />
              </svg>
              {totalItems > 0 && (
                <span className="absolute -top-0.5 -right-0.5 w-4.5 h-4.5 bg-[#D8FF3D] text-[#0B0B0B] rounded-full flex items-center justify-center text-[9px] font-bold min-w-[18px] min-h-[18px]">
                  {totalItems}
                </span>
              )}
            </button>
            <button
              onClick={() => setMenuOpen((v) => !v)}
              className="km-mono-eyebrow text-[#F2EDE3] px-3 py-1.5 border border-[rgba(242,237,227,0.20)]"
              aria-label={t.menu}
            >
              {menuOpen ? "✕" : t.menu}
            </button>
          </div>
        </div>
      </div>

      {menuOpen && (
        <div className="lg:hidden absolute inset-x-0 top-full border-t border-[rgba(242,237,227,0.10)] bg-[#0B0B0B]">
          <div className="px-5 py-6 flex flex-col gap-4">
            {links.map((l, i) => (
              <a
                key={l.href}
                href={anchor(l.href)}
                onClick={() => setMenuOpen(false)}
                className="flex items-baseline gap-2 text-lg text-[#F2EDE3]"
              >
                <span className="km-mono-eyebrow text-[#D8FF3D]">{l.n}</span>
                <span className="km-display text-2xl">{t.navLabels[i]}</span>
              </a>
            ))}
            {lang === "pl" && (
              <Link
                href="/#wypozyczenie"
                onClick={() => setMenuOpen(false)}
                className="flex items-baseline gap-2 text-lg text-[#D8FF3D]"
              >
                <span className="km-mono-eyebrow">★</span>
                <span className="km-display text-2xl">Wypożycz od {RENTAL_FROM_PLN} zł</span>
              </Link>
            )}
            {lang === "pl" && (
              <Link
                href="/blog"
                onClick={() => setMenuOpen(false)}
                className="flex items-baseline gap-2 text-lg text-[#F2EDE3]"
              >
                <span className="km-mono-eyebrow text-[#D8FF3D]">06</span>
                <span className="km-display text-2xl">Blog</span>
              </Link>
            )}
            <a
              href="/auth/signin"
              onClick={() => setMenuOpen(false)}
              className="mt-2 inline-flex items-center justify-center gap-2 px-5 py-3 km-mono-eyebrow text-[#F2EDE3] border border-[rgba(242,237,227,0.20)]"
            >
              {t.panelLogin}
            </a>
            <a
              href={lang === "pl" ? "/koszyk" : `/koszyk?lang=${lang}`}
              onClick={() => setMenuOpen(false)}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 bg-[#D8FF3D] text-[#0B0B0B] km-mono-eyebrow"
            >
              {totalItems > 0 ? `${t.cartMobile} (${totalItems})` : t.cartMobile}
            </a>
            <div className="mt-2">
              <LanguageSwitcher current={lang} path={switchPath} compact />
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
