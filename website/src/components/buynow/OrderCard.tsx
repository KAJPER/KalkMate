"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { motion } from "framer-motion";
import type { Locale } from "@/lib/i18n";
import type { BuyNowCopy } from "@/lib/content/buyNowCopy";
import { RENTAL_FROM_PLN } from "@/lib/content/rentalPlans";
import { countryName } from "@/lib/countries";
import { trackFunnel, trackFunnelOnce } from "@/lib/funnelClient";
import { PRODUCT_ID, priceLabelEur, priceLabelPln, type ShopCurrency } from "@/lib/content/shop";
import StockNotifyForm from "@/components/buynow/StockNotifyForm";

const KlarnaMessaging = dynamic(() => import("@/components/KlarnaMessaging"), { ssr: false });

// Sekcja #kup-teraz: opis zestawu + karta z cena, przelacznikiem PLN/EUR
// i przyciskami "Zamow teraz" / "Dodaj do koszyka".
export default function OrderCard({
  t, lang, country, isPoland, intlDefault, stockLeft, currency,
  productCents, lowest30dCents, shippingCents, subtotalCents,
  messagingAllowed, fmtMoney, onChangeCountry, onOrder, onAddToCart,
}: {
  t: BuyNowCopy;
  lang: Locale;
  country: string;
  isPoland: boolean;
  intlDefault: string;
  stockLeft: number | null;
  currency: ShopCurrency;
  productCents: number;
  lowest30dCents: number;
  shippingCents: number;
  subtotalCents: number;
  /** Komunikat Klarny (Stripe.js) tylko po zgodzie analitycznej albo po otwarciu formularza. */
  messagingAllowed: boolean;
  fmtMoney: (cents: number) => string;
  onChangeCountry: (country: string) => void;
  onOrder: () => void;
  onAddToCart: () => void;
}) {
  // Przelacznik PLN/EUR na karcie = kraj dostawy w formularzu (jedno zrodlo prawdy).
  const showEUR = !isPoland;
  const stripeMessagingRef = useRef<HTMLDivElement>(null);
  const [stripeInView, setStripeInView] = useState(false);

  useEffect(() => {
    const el = stripeMessagingRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) { setStripeInView(true); observer.disconnect(); } },
      { rootMargin: "300px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Lejek: sekcja kupna w widoku (raz na zaladowanie).
  useEffect(() => {
    const el = document.getElementById("kup-teraz");
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { trackFunnelOnce("view_buy", { lang, country }); io.disconnect(); }
    }, { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, [lang, country]);

  return (
    <section id="kup-teraz" className="relative py-24 lg:py-36 bg-[#0E0E0E] overflow-hidden">
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[720px] h-[720px] rounded-full bg-[#D8FF3D] opacity-[0.05] blur-[180px]" />
      </div>

      <div className="mx-auto max-w-[1400px] px-5 lg:px-10 relative z-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-16 items-start">
          {/* Left: copy */}
          <div className="lg:col-span-7">
            <p className="km-mono-eyebrow text-[#D8FF3D]">{t.eyebrow}</p>
            <h2 className="km-display text-[clamp(min(48px,12.6vw),8vw,128px)] text-[#F2EDE3] mt-4">
              {t.h2a}<span className="italic text-[#D8FF3D]">{t.h2italic}</span>{t.h2b}{" "}<br />
              {t.h2line2}
            </h2>
            <p className="mt-8 text-[15px] leading-[1.65] text-[#F2EDE3]/65 max-w-md">
              {t.intro}
            </p>
            <ul className="mt-10 space-y-3">
              {t.included.map((item, i) => (
                <li key={i} className="flex items-baseline gap-4 text-[15px] text-[#F2EDE3]/80">
                  <span className="km-mono-eyebrow text-[#D8FF3D] w-6 shrink-0">{String(i + 1).padStart(2, "0")}</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <div className="mt-10 flex flex-wrap gap-x-8 gap-y-3">
              {t.badges.map((badge) => (
                <span key={badge} className="km-mono-eyebrow text-[#F2EDE3]/55 flex items-center gap-2">
                  <span className="w-1.5 h-1.5 bg-[#D8FF3D] rounded-full" />
                  {badge}
                </span>
              ))}
            </div>
          </div>

          {/* Right: order card */}
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            className="lg:col-span-5 lg:col-start-8 relative lg:max-w-[460px] lg:ml-auto w-full"
          >
            <div className="relative bg-[#0B0B0B] border border-[rgba(242,237,227,0.18)]">
              <div className="absolute -top-1.5 -left-1.5 w-3 h-3 border-l border-t border-[#D8FF3D]" />
              <div className="absolute -top-1.5 -right-1.5 w-3 h-3 border-r border-t border-[#D8FF3D]" />
              <div className="absolute -bottom-1.5 -left-1.5 w-3 h-3 border-l border-b border-[#D8FF3D]" />
              <div className="absolute -bottom-1.5 -right-1.5 w-3 h-3 border-r border-b border-[#D8FF3D]" />

              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-6 py-4 border-b border-[rgba(242,237,227,0.10)]">
                <span className="km-mono-eyebrow text-[#F2EDE3]/55">/ KM-v3.0 · ORDER</span>
                {stockLeft !== null && (
                  <span className="km-mono-eyebrow text-[#D8FF3D] flex items-center gap-2">
                    <span className="w-1.5 h-1.5 shrink-0 bg-[#D8FF3D] rounded-full km-blink" />
                    {stockLeft === 0 ? t.madeToOrder : t.stockAvailable(stockLeft)}
                  </span>
                )}
              </div>

              {/* Currency toggle */}
              <div className="flex border-b border-[rgba(242,237,227,0.10)]">
                <button
                  onClick={() => onChangeCountry("PL")}
                  className={`flex-1 py-2.5 km-mono-eyebrow text-xs transition-colors ${!showEUR ? "bg-[#D8FF3D] text-[#0B0B0B]" : "text-[#F2EDE3]/55 hover:text-[#F2EDE3]"}`}
                >
                  PLN · 🇵🇱
                </button>
                <button
                  onClick={() => { if (isPoland) onChangeCountry(intlDefault); }}
                  className={`flex-1 py-2.5 km-mono-eyebrow text-xs transition-colors ${showEUR ? "bg-[#D8FF3D] text-[#0B0B0B]" : "text-[#F2EDE3]/55 hover:text-[#F2EDE3]"}`}
                >
                  EUR · 🌍
                </button>
              </div>

              {/* Price */}
              <div className="px-6 lg:px-8 py-10">
                <p className="km-mono-eyebrow text-[#F2EDE3]/55">
                  {t.preSalePrice}
                </p>
                <div className="mt-3 flex items-baseline gap-4">
                  <span className="km-display text-[100px] leading-[0.9] text-[#F2EDE3]">
                    {productCents % 100 === 0 ? String(productCents / 100) : (productCents / 100).toFixed(2)}
                  </span>
                  <span className="km-display text-3xl text-[#F2EDE3]/45">
                    {showEUR ? "€" : "zł"}
                  </span>
                </div>
                <p className="mt-3 km-mono-eyebrow text-[#D8FF3D]">
                  {showEUR ? t.shippingEur : t.discountPln}
                </p>
                {/* Zagranica: konkretna wysylka do wykrytego kraju + suma JESZCZE PRZED
                    otwarciem formularza (GB/US/CH widzieli 35 EUR dopiero w modalu). */}
                {showEUR && (
                  <p className="mt-2 text-[13px] text-[#F2EDE3]/75">
                    {t.shipping} · {countryName(country, lang)}: {fmtMoney(shippingCents)}
                    {" → "}
                    <span className="text-[#F2EDE3] font-medium">{t.total} {fmtMoney(productCents + shippingCents)}</span>
                  </p>
                )}
                <p className="mt-2 km-mono-eyebrow text-[#F2EDE3]/55 text-[11px]">
                  {/* Omnibus: najnizsza cena z 30 dni (aktualna + historia zmian, lib/shopPrice.ts). */}
                  {t.lowestPrice30d}: {fmtMoney(lowest30dCents)}
                </p>
                {lang === "pl" && !showEUR && (
                  <a
                    href="/wypozyczenie"
                    className="mt-4 flex items-center justify-between gap-3 border border-[#D8FF3D]/40 bg-[#D8FF3D]/[0.06] px-4 py-3 hover:border-[#D8FF3D] transition-colors"
                  >
                    <span className="text-[14px] text-[#F2EDE3]">
                      Nie chcesz kupować? <strong className="text-[#D8FF3D] font-medium">Wypożycz od {RENTAL_FROM_PLN} zł</strong>
                    </span>
                    <span className="km-mono-eyebrow text-[#D8FF3D]">→</span>
                  </a>
                )}

                <div ref={stripeMessagingRef} className="mt-6 [&_iframe]:!min-h-0 opacity-80">
                  {stripeInView && messagingAllowed && (
                    <KlarnaMessaging
                      amount={subtotalCents}
                      currency={currency}
                      countryCode={showEUR ? "DE" : "PL"}
                      lang={lang}
                    />
                  )}
                </div>
              </div>

              <div className="mx-6 lg:mx-8 mb-6 border border-[rgba(242,237,227,0.10)] p-4">
                <p className="km-mono-eyebrow text-[#D8FF3D]">{t.production}</p>
                <p className="mt-2 text-[13.5px] leading-[1.55] text-[#F2EDE3]/65">
                  {t.productionNote1}<span className="text-[#F2EDE3]">{t.productionNoteHand}</span>{t.productionNote2}<span className="text-[#F2EDE3]">{t.productionNoteWeeks}</span>.
                </p>
              </div>

              {/* Brak gotowych egzemplarzy -> "Powiadom mnie" obok zamowienia (przedsprzedaz zostaje). */}
              {stockLeft === 0 && <StockNotifyForm lang={lang} productKey={PRODUCT_ID} />}

              <button
                onClick={() => { trackFunnel("cta_click", { lang, country, detail: "buy_order" }); onOrder(); }}
                className="group w-full px-6 py-5 bg-[#D8FF3D] text-[#0B0B0B] km-mono-eyebrow text-[13px] hover:bg-[#F2EDE3] transition-colors flex items-center justify-between"
              >
                <span className="flex items-center gap-2 text-left">
                  <span className="w-1.5 h-1.5 shrink-0 bg-[#0B0B0B] rounded-full km-blink" />
                  {(showEUR ? t.orderNowEur : t.orderNowPln).replace("{price}", showEUR ? priceLabelEur(productCents) : priceLabelPln(productCents))}
                </span>
                <span>→</span>
              </button>
              <button
                onClick={() => { trackFunnel("cta_click", { lang, country, detail: "buy_cart" }); onAddToCart(); }}
                className="w-full px-6 py-4 border border-[rgba(242,237,227,0.18)] text-[#F2EDE3]/70 km-mono-eyebrow text-[13px] hover:border-[#D8FF3D] hover:text-[#F2EDE3] transition-colors flex items-center justify-between"
              >
                <span>{t.addToCart}</span>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z" />
                  <line x1="3" y1="6" x2="21" y2="6" />
                  <path d="M16 10a4 4 0 01-8 0" />
                </svg>
              </button>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
