"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import type { InPostPoint } from "@/components/InPostGeowidget";
import type { CheckoutBillingDetails, ConfirmedPayment } from "@/components/CheckoutForm";
import { useCart } from "@/components/CartContext";
import { CONSENT_EVENT, hasAnalyticsConsent } from "@/components/consent";
import { rememberCallback } from "@/app/auth/callback";
import type { Locale } from "@/lib/i18n";
import { buyNowCopy } from "@/lib/content/buyNowCopy";
import { readClientAttribution } from "@/lib/clientAttribution";
import { trackFunnel, funnelSourceFields } from "@/lib/funnelClient";
import { OPEN_CHECKOUT_EVENT, publishCheckoutState } from "@/lib/checkoutBus";
import {
  EU_COUNTRIES, PRODUCT_ID, PRODUCT_NAME, clampQuantity, currencyForCountry, formatMoney, type ShopCurrency,
} from "@/lib/content/shop";
import { regionsFor } from "@/lib/countries";
import OrderCard from "@/components/buynow/OrderCard";
import OrderForm from "@/components/buynow/OrderForm";
import PickupMapStep from "@/components/buynow/PickupMapStep";
import PolandPaymentStep from "@/components/buynow/PolandPaymentStep";
import StripePaymentStep from "@/components/buynow/StripePaymentStep";
import { PendingStep, ProcessingStep, SuccessStep } from "@/components/buynow/StatusSteps";
import {
  CHECKOUT_CTX_KEY, EMPTY_UNIT, cleanCheckoutQuery, emptyFormData, initialCountryFor, intlDefaultFor,
  otherCountries, paymentIntentBody, paymentIntentOrder, pendingRefCode, quoteFromServer, readCheckoutCtx,
  rememberRefCode, withCountry,
  type CheckoutFormData, type Stage, type UnitPersonalization,
} from "@/components/buynow/shared";
import { useCoupon } from "@/components/buynow/useCoupon";
import { useCheckoutQuote, useLocalPricing } from "@/components/buynow/useCheckoutQuote";
import {
  readCheckoutRequest, readPaymentReturn, returnStage, useLocationSearch, usePaymentVerification,
  type PaymentReturn,
} from "@/components/buynow/usePaymentReturn";
import { useGoogleCustomerReviews } from "@/components/buynow/useGoogleCustomerReviews";
import { useStock } from "@/components/buynow/useStock";

// Wejscie z adresu obsluzone przy renderze — skutki uboczne (czyszczenie URL,
// zdarzenia lejka) wykonuje efekt.
type UrlAction =
  | { kind: "return" }
  | { kind: "checkout"; fromCountry: string; toCountry: string };

// Sekcja zakupu (#kup-teraz) + modal zamowienia: formularz -> (Paczkomat) ->
// platnosc (P24/BLIK lub Stripe) -> wynik. Kwote do zaplaty liczy serwer (K1);
// lokalna wycena sluzy tylko do wyswietlania przed utworzeniem platnosci.
export default function BuyNow({ defaultCountry, lang = "pl" }: { defaultCountry?: string; lang?: Locale }) {
  const t = buyNowCopy[lang];
  const { data: session, status } = useSession();
  const router = useRouter();
  const { addItem, clearCart, items: cartItems } = useCart();
  const search = useLocationSearch();

  const initialCountry = useMemo(() => initialCountryFor(defaultCountry, lang), [defaultCountry, lang]);
  const intlDefault = useMemo(() => intlDefaultFor(initialCountry), [initialCountry]);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [stage, setStage] = useState<Stage>("form");
  const [errorMessage, setErrorMessage] = useState("");
  const [isCreatingIntent, setIsCreatingIntent] = useState(false);
  const [isPolandStripeLoading, setIsPolandStripeLoading] = useState(false);
  const [polandStripeError, setPolandStripeError] = useState("");
  const [formData, setFormData] = useState<CheckoutFormData>(() => emptyFormData(initialCountry));
  // Imie z konta podpowiadamy, dopoki klient sam nie edytowal pola.
  const [nameEdited, setNameEdited] = useState(false);
  const [personalizeConsent, setPersonalizeConsent] = useState(false);
  // Ilosc w zamowieniu (1..MAX_ORDER_QUANTITY, dodatkowo ograniczona stanem).
  const [quantity, setQuantity] = useState(1);
  // Personalizacja per sztuka — tablica moze byc dluzsza niz ilosc (po
  // zmniejszeniu ilosci dane kolejnych sztuk zostaja, gdyby klient wrocil).
  const [units, setUnits] = useState<UnitPersonalization[]>([EMPTY_UNIT]);
  // "Ten sam kod dla wszystkich" — wtedy kod sztuki 1 idzie do kazdej sztuki.
  const [sameCode, setSameCode] = useState(true);
  // Blokada podwojnego klikniecia (stan React aktualizuje sie z opoznieniem).
  const submittingRef = useRef(false);
  const [selectedPoint, setSelectedPoint] = useState<InPostPoint | null>(null);
  // ID zamowienia/platnosci POTWIERDZONEJ przez API (Stripe PI succeeded /
  // P24 status paid) — dopiero wtedy opt-in Google Customer Reviews.
  const [confirmedOrderId, setConfirmedOrderId] = useState<string | null>(null);
  // Komunikat Klarny (Stripe.js) tylko po zgodzie analitycznej albo po
  // otwarciu modala zamowienia — bez tego landing nie laduje js.stripe.com.
  const [messagingAllowed, setMessagingAllowed] = useState(hasAnalyticsConsent);
  // Kod partnera (?ref=) wpisujemy w pole kuponu tylko przy pierwszym otwarciu.
  const [refConsumed, setRefConsumed] = useState(false);
  // Parametry powrotu z platnosci / ?checkout=true obsluzone (raz na montaz).
  const [urlHandled, setUrlHandled] = useState(false);
  const [paymentReturn, setPaymentReturn] = useState<PaymentReturn | null>(null);
  const [urlAction, setUrlAction] = useState<UrlAction | null>(null);

  const stockLeft = useStock();
  // E-mail zamowienia (konto albo formularz) — dla kodow przypietych do adresu.
  const coupon = useCoupon(lang, t, session?.user?.email || formData.email);

  // Derived pricing based on country (serwer liczy autorytatywnie — K1)
  const isPoland = formData.country === "PL";
  const isEU = EU_COUNTRIES.has(formData.country);
  const worldCountries = useMemo(() => otherCountries(lang), [lang]);
  const pricing = useLocalPricing(formData.country, quantity, stockLeft, coupon.applied);
  const {
    currency, productCents, lowest30dCents, maxQty, orderQty, subtotalCents, shippingCents,
    couponCurrent, discountCents, totalCents, localQuote,
  } = pricing;

  const unitAt = (i: number): UnitPersonalization => units[i] ?? EMPTY_UNIT;
  // Personalizacje wysylane do API (dlugosc == ilosc).
  const personalizations = Array.from({ length: orderQty }, (_, i) => ({
    unlockCode: sameCode ? unitAt(0).unlockCode : unitAt(i).unlockCode,
    name: unitAt(i).name.trim(),
  }));
  const setUnit = (i: number, patch: Partial<UnitPersonalization>) => {
    setUnits((prev) => {
      const next = [...prev];
      while (next.length <= i) next.push(EMPTY_UNIT);
      next[i] = { ...next[i], ...patch };
      return next;
    });
  };

  // Format kwoty w aktualnej walucie, wg jezyka strony (Intl)
  const fmtMoney = (cents: number, cur: string = currency) => formatMoney(cents, cur, lang);

  const sessionEmail = session?.user?.email || "";
  const sessionName = session?.user?.name || "";
  // E-mail zamowienia = e-mail konta (serwer i tak bierze go z sesji) — pole readOnly.
  // Imie z konta jako podpowiedz, dopoki klient nie wpisal/nie zmienil wlasnego.
  const orderForm: CheckoutFormData = {
    ...formData,
    name: nameEdited ? formData.name : formData.name || sessionName,
    email: sessionEmail || formData.email,
  };

  // Zamowienie, dla ktorego tworzymy platnosc (bez atrybucji/zrodla lejka).
  // Jego klucz znakuje odpowiedz serwera: zmiana czegokolwiek = stara platnosc
  // (i jej kwota) przestaje byc uzywana.
  const order = paymentIntentOrder({
    form: orderForm,
    lang,
    currency,
    shippingCents,
    couponCode: coupon.applied?.code || null,
    point: isPoland ? selectedPoint : null,
    personalizeConsent,
    quantity: orderQty,
    personalizations,
  });
  const orderKey = JSON.stringify(order);
  const quotes = useCheckoutQuote(orderKey);

  const showModal = () => {
    setIsModalOpen(true);
    setMessagingAllowed(true);
  };

  // Link polecajacy partnera (?ref=KOD, program partnerski — lib/affiliates.ts):
  // kod zapamietany na 30 dni i wpisywany w pole kuponu przy otwarciu formularza.
  const startRefCoupon = (qty: number, cur: ShopCurrency, country: string) => {
    if (refConsumed || coupon.applied || coupon.input.trim()) return;
    const code = pendingRefCode(search);
    if (!code) return;
    setRefConsumed(true);
    coupon.setInput(code);
    coupon.validate(code, qty, cur, country, { fromRef: true });
  };

  // Zmiana kraju bez zdarzenia lejka (stan formularza + uniewaznienie kuponu).
  const applyCountry = (country: string) => {
    setFormData((d) => withCountry(d, country));
    setSelectedPoint(null);
    // Zmiana waluty uniewaznia zastosowany kupon (np. kwotowy tylko PLN)
    // i kazda trwajaca walidacje kuponu.
    coupon.invalidate();
  };

  // --- Wejscie z adresu (obsluga przy renderze, raz na montaz) -------------
  // Powrot ze Stripe/P24: od razu ekran weryfikacji (bez migniecia zamknietego
  // modala). ?checkout=true (powrot z logowania / z koszyka): czekamy tylko na
  // koniec ladowania sesji — do tego czasu koszyk (localStorage) jest juz wczytany.
  if (!urlHandled) {
    const ret = readPaymentReturn(search);
    if (ret) {
      setUrlHandled(true);
      setPaymentReturn(ret);
      // Kontekst sprzed przekierowania: kraj dostawy (GCR) i email goscia
      // (ekran sukcesu + opinie Google). Zalogowanemu i tak pokazujemy email konta.
      const ctx = readCheckoutCtx();
      if (ctx.country || ctx.email) {
        setFormData((d) => {
          let next = d;
          if (ctx.country) next = { ...next, country: ctx.country };
          if (ctx.email && !next.email) next = { ...next, email: ctx.email };
          return next;
        });
      }
      showModal();
      setStage(returnStage(ret));
      if (ret.kind === "stripe" && ret.redirectStatus === "failed") setErrorMessage(t.paymentFailed);
      setUrlAction({ kind: "return" });
      const country = ctx.country ?? formData.country;
      startRefCoupon(orderQty, currencyForCountry(country), country);
    } else if (status !== "loading") {
      const req = readCheckoutRequest(search);
      if (req) {
        setUrlHandled(true);
        // Ilosc z koszyka: ?qty= (z /koszyk, takze po logowaniu), inaczej z kontekstu koszyka.
        const item = cartItems.find((i) => i.id === PRODUCT_ID);
        let qty = orderQty;
        if (req.qty || item?.quantity) {
          qty = clampQuantity(req.qty ?? item?.quantity, maxQty);
          setQuantity(qty);
        }
        // Waluta z koszyka (np. dodano w EUR na /, a landing domyslnie PLN).
        let country = formData.country;
        if (item?.currency === "PLN") country = "PL";
        else if (item?.currency === "EUR" && isPoland) country = intlDefault;
        if (country !== formData.country) applyCountry(country);
        showModal();
        setStage("form");
        setErrorMessage("");
        setUrlAction({ kind: "checkout", fromCountry: formData.country, toCountry: country });
        startRefCoupon(qty, currencyForCountry(country), country);
      }
    }
  }

  const urlActionDone = useRef<UrlAction | null>(null);
  useEffect(() => {
    if (!urlAction || urlActionDone.current === urlAction) return;
    urlActionDone.current = urlAction;
    cleanCheckoutQuery();
    if (urlAction.kind === "checkout") {
      const { fromCountry, toCountry } = urlAction;
      if (toCountry !== fromCountry) {
        trackFunnel("plan_interact", { lang, country: toCountry, detail: toCountry === "PL" ? "country_pl" : "country_intl" });
      }
      trackFunnel("form_open", { lang, country: toCountry });
    }
  }, [urlAction, lang]);

  usePaymentVerification(paymentReturn, lang, t, { setStage, setErrorMessage, setConfirmedOrderId });

  // Zapamietanie kodu partnera z ?ref= (30 dni).
  useEffect(() => {
    const ref = new URLSearchParams(window.location.search).get("ref");
    if (ref) rememberRefCode(ref);
  }, []);

  const applyCoupon = () => coupon.validate(coupon.input.trim(), orderQty, currency, formData.country);

  // Zmiana ilosci: rabat zalezy od subtotalu -> ponowna walidacja kuponu
  // (zastosowanego albo wlasnie sprawdzanego).
  const changeQuantity = (next: number) => {
    const q = clampQuantity(next, maxQty);
    if (q === orderQty) return;
    trackFunnel("plan_interact", { lang, country: formData.country, detail: `qty_${q}` });
    setQuantity(q);
    const code = coupon.applied?.code || coupon.pendingCode || "";
    if (code) coupon.validate(code, q, currency, formData.country, { fromRef: !coupon.applied && coupon.pendingFromRef });
  };

  const changeCountry = (country: string) => {
    if (country === formData.country) return;
    trackFunnel("plan_interact", { lang, country, detail: country === "PL" ? "country_pl" : "country_intl" });
    applyCountry(country);
  };

  // K1: serwer odrzucil kupon przy tworzeniu platnosci (409 {error, reason}) —
  // usuwamy go z formularza i pokazujemy komunikat; klient ponawia bez kuponu.
  const handleCouponRejected = (data: { error?: string; reason?: string } | null | undefined) =>
    coupon.rejected(data, formData.country);

  // Kontekst na czas przekierowania do bramki (patrz CHECKOUT_CTX_KEY).
  useEffect(() => {
    if (stage !== "payment") return;
    try { sessionStorage.setItem(CHECKOUT_CTX_KEY, JSON.stringify({ country: orderForm.country, email: orderForm.email })); } catch { /* ignore */ }
  }, [stage, orderForm.country, orderForm.email]);

  // Udana platnosc -> pusty koszyk (koszyk trzyma tylko KalkMate, ktory wlasnie kupiono).
  useEffect(() => {
    if (stage !== "success") return;
    clearCart();
    try { sessionStorage.removeItem(CHECKOUT_CTX_KEY); } catch { /* ignore */ }
  }, [stage, clearCart]);

  useEffect(() => {
    const check = () => { if (hasAnalyticsConsent()) setMessagingAllowed(true); };
    window.addEventListener(CONSENT_EVENT, check);
    return () => window.removeEventListener(CONSENT_EVENT, check);
  }, []);

  useGoogleCustomerReviews(confirmedOrderId, orderForm.email, formData.country);

  useEffect(() => {
    document.body.style.overflow = isModalOpen ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [isModalOpen]);

  // Zakup bez konta (od 2026-10-28): formularz otwiera sie kazdemu, gosc
  // podaje email w formularzu. Wczesniej niezalogowanych odsylalo na
  // /auth/signin — Clarity: te sesje mialy ~0 s zaangazowania.
  const openModal = () => {
    showModal();
    setStage("form");
    setErrorMessage("");
    trackFunnel("form_open", { lang, country: formData.country });
    startRefCoupon(orderQty, currency, formData.country);
  };

  // Otwieranie z zewnatrz (StickyBuyBar -> lib/checkoutBus.ts) + stan dla paska.
  const openModalRef = useRef(openModal);
  useEffect(() => { openModalRef.current = openModal; });
  useEffect(() => {
    const onOpen = () => openModalRef.current();
    window.addEventListener(OPEN_CHECKOUT_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_CHECKOUT_EVENT, onOpen);
  }, []);
  useEffect(() => {
    publishCheckoutState({ ready: true, currency, open: isModalOpen });
  }, [currency, isModalOpen]);
  useEffect(() => () => publishCheckoutState({ ready: false, currency: null, open: false }), []);

  // "Masz konto? Zaloguj sie" w formularzu — po logowaniu wracamy do formularza.
  const goSignIn = useCallback(() => {
    const cb = `${window.location.pathname}?checkout=true#kup-teraz`;
    rememberCallback(cb);
    router.push(`/auth/signin?callbackUrl=${encodeURIComponent(cb)}`);
  }, [router]);

  // Zamkniecie okna zamowienia — na jakim kroku klient odpuscil ("success" =
  // zamkniecie po zakupie, nie porzucenie).
  const closeModal = () => {
    trackFunnel("checkout_close", { lang, country: formData.country, detail: stage });
    setIsModalOpen(false);
  };

  const handlePointSelect = useCallback((point: InPostPoint) => {
    setSelectedPoint(point);
    setStage("form");
    setErrorMessage((m) => (m === t.errPickupPoint ? "" : m));
  }, [t.errPickupPoint]);

  // Imie na etykiete (personalizacja sztuki 1) — podpowiedz z imienia z pola
  // "Imie i nazwisko", jesli klient jeszcze nic nie wpisal (moze zmienic).
  const prefillLabelName = () => {
    const first = orderForm.name.trim().split(/\s+/)[0] ?? "";
    if (first && !unitAt(0).name.trim()) setUnit(0, { name: first.slice(0, 40) });
  };

  const failCheckout = (err: unknown, setMsg: (m: string) => void) => {
    const fromServer = err instanceof Error && err.name !== "TypeError";
    setMsg(fromServer ? err.message : t.connectionError);
    trackFunnel("checkout_error", { lang, country: formData.country, detail: fromServer ? "server" : "connection" });
  };

  // Utworzenie PaymentIntent dla AKTUALNEGO zamowienia. null = odpowiedz dotyczy
  // zamowienia, ktore klient w miedzyczasie zmienil (nie uzywamy jej).
  const createPaymentIntent = async (onCouponRejected: (msg: string) => void) => {
    const key = orderKey;
    const res = await fetch("/api/create-payment-intent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(paymentIntentBody(order, readClientAttribution(), funnelSourceFields())),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 409) {
      onCouponRejected(handleCouponRejected(data));
      return null;
    }
    if (!res.ok) throw new Error(data.error || t.serverError);
    if (typeof data.clientSecret !== "string" || !data.clientSecret) throw new Error(t.serverError);
    if (!quotes.isLatest(key)) return null;
    return { clientSecret: data.clientSecret as string, quote: quoteFromServer(data, localQuote), orderKey: key };
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || coupon.loading) return;
    // Kupon sprawdzony dla innej ilosci (np. stan magazynu obcial ilosc po
    // zastosowaniu kuponu) — najpierw ponowna walidacja, zeby klient zobaczyl
    // rabat, ktory naliczy serwer.
    if (coupon.applied && !couponCurrent) {
      coupon.validate(coupon.applied.code, orderQty, currency, formData.country);
      return;
    }
    if (isPoland && !selectedPoint) {
      setErrorMessage(t.errPickupPoint);
      trackFunnel("checkout_error", { lang, country: formData.country, detail: "pickup_point" });
      return;
    }
    if (isPoland && (!formData.street || !formData.postcode || !formData.city)) {
      setErrorMessage(t.errFullAddress);
      trackFunnel("checkout_error", { lang, country: formData.country, detail: "address" });
      return;
    }
    if (!isPoland && (!formData.street || !formData.city)) {
      setErrorMessage(t.errDeliveryAddress);
      trackFunnel("checkout_error", { lang, country: formData.country, detail: "address" });
      return;
    }
    const regionOptions = regionsFor(formData.country);
    if (regionOptions && !regionOptions.some((r) => r.code === formData.region)) {
      setErrorMessage(t.errRegion);
      trackFunnel("checkout_error", { lang, country: formData.country, detail: "region" });
      return;
    }
    // Kazda sztuka: 4-cyfrowy kod + imie/nick.
    for (let i = 0; i < personalizations.length; i++) {
      const p = personalizations[i];
      if (!/^\d{4}$/.test(p.unlockCode)) {
        setErrorMessage(orderQty > 1 && !sameCode ? t.errPersonalizeCodeUnit(i + 1) : t.errPersonalizeCode);
        trackFunnel("checkout_error", { lang, country: formData.country, detail: "personalize_code" });
        return;
      }
      if (!p.name) {
        setErrorMessage(orderQty > 1 ? t.errPersonalizeNameUnit(i + 1) : t.errPersonalizeName);
        trackFunnel("checkout_error", { lang, country: formData.country, detail: "personalize_name" });
        return;
      }
    }
    if (!personalizeConsent) {
      setErrorMessage(t.errPersonalizeConsent);
      trackFunnel("checkout_error", { lang, country: formData.country, detail: "personalize_consent" });
      return;
    }
    setErrorMessage("");
    trackFunnel("form_submit", { lang, country: formData.country });

    // Polish customers → P24 (no Stripe PaymentIntent needed yet)
    if (isPoland) {
      setPolandStripeError("");
      setStage("payment");
      return;
    }

    // EU / international customers → Stripe (Klarna + cards)
    submittingRef.current = true;
    setIsCreatingIntent(true);
    try {
      const payment = await createPaymentIntent(setErrorMessage);
      if (payment) {
        quotes.setIntl(payment);
        setStage("payment");
      }
    } catch (err) {
      failCheckout(err, setErrorMessage);
    } finally {
      submittingRef.current = false;
      setIsCreatingIntent(false);
    }
  };

  // Polska: Klarna (Stripe) jako alternatywa dla P24 — PaymentIntent na zadanie.
  const initPolandStripe = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setIsPolandStripeLoading(true);
    setPolandStripeError("");
    setErrorMessage("");
    try {
      // Odrzucony kupon = blad tej proby (komunikat pod przyciskiem Klarny + zdarzenie lejka).
      const payment = await createPaymentIntent((msg) => { throw new Error(msg); });
      if (payment) quotes.setPoland(payment);
    } catch (err) {
      failCheckout(err, setPolandStripeError);
    } finally {
      submittingRef.current = false;
      setIsPolandStripeLoading(false);
    }
  };

  // Prefill pol Stripe (PaymentElement) danymi z formularza.
  const billingDetails: CheckoutBillingDetails = {
    name: orderForm.name.trim(),
    email: orderForm.email.trim(),
    phone: formData.phone.trim(),
    address: {
      line1: formData.street.trim(),
      postal_code: formData.postcode.trim(),
      city: formData.city.trim(),
      state: formData.region.trim(),
      country: formData.country,
    },
  };

  const handlePaymentSuccess = (payment?: ConfirmedPayment) => {
    // Np. przelew/SEPA: Stripe przyjal platnosc, ale jeszcze jej nie potwierdzil.
    if (payment && payment.status !== "succeeded") {
      setStage("pending");
      return;
    }
    if (payment) setConfirmedOrderId(payment.id);
    setStage("success");
  };
  const handlePaymentError = (m: string) => {
    trackFunnel("checkout_error", { lang, country: formData.country, detail: "payment_failed" });
    setErrorMessage(m);
    setStage("error");
  };

  // Etap platnosci zagranicznej bez aktualnego PaymentIntent (np. zamowienie
  // zmienilo sie po jego utworzeniu) -> wracamy do formularza zamiast pustego okna.
  const shownStage: Stage =
    (stage === "payment" || stage === "error") && !isPoland && !quotes.intl ? "form" : stage;

  return (
    <>
      <OrderCard
        t={t}
        lang={lang}
        country={formData.country}
        isPoland={isPoland}
        intlDefault={intlDefault}
        stockLeft={stockLeft}
        currency={currency}
        productCents={productCents}
        lowest30dCents={lowest30dCents}
        shippingCents={shippingCents}
        subtotalCents={subtotalCents}
        messagingAllowed={messagingAllowed}
        fmtMoney={fmtMoney}
        onChangeCountry={changeCountry}
        onOrder={openModal}
        onAddToCart={() => addItem({ id: PRODUCT_ID, name: PRODUCT_NAME, price: productCents, currency, lang })}
      />

      {/* MODAL */}
      <AnimatePresence>
        {isModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            onClick={closeModal}
          >
            <div className="absolute inset-0 bg-[#0B0B0B]/80 backdrop-blur-md" />

            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 16 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className={`relative w-full max-h-[90vh] overflow-y-auto bg-[#0B0B0B] border border-[rgba(242,237,227,0.18)] ${
                shownStage === "map" ? "max-w-3xl" : "max-w-lg"
              }`}
            >
              <div className="flex items-center justify-between px-6 py-4 border-b border-[rgba(242,237,227,0.10)] sticky top-0 bg-[#0B0B0B] z-10">
                <span className="km-mono-eyebrow text-[#D8FF3D]">/ KM-v3.0 · {shownStage.toUpperCase()}</span>
                <button
                  onClick={closeModal}
                  className="w-8 h-8 border border-[rgba(242,237,227,0.20)] flex items-center justify-center text-[#F2EDE3] hover:bg-[#F2EDE3] hover:text-[#0B0B0B] transition-colors"
                  aria-label={t.closeAria}
                >
                  ✕
                </button>
              </div>

              <div className="p-6 lg:p-8">
                {shownStage === "form" && (
                  <OrderForm
                    t={t}
                    lang={lang}
                    form={orderForm}
                    worldCountries={worldCountries}
                    sessionEmail={sessionEmail}
                    sessionLoading={status === "loading"}
                    pricing={pricing}
                    isEU={isEU}
                    coupon={coupon}
                    selectedPoint={selectedPoint}
                    errorMessage={errorMessage}
                    busy={isCreatingIntent || coupon.loading}
                    creatingIntent={isCreatingIntent}
                    sameCode={sameCode}
                    unitAt={unitAt}
                    setUnit={setUnit}
                    personalizeConsent={personalizeConsent}
                    onSubmit={handleFormSubmit}
                    onCountryChange={changeCountry}
                    onQuantityChange={changeQuantity}
                    onFormChange={(patch) => setFormData((d) => ({ ...d, ...patch }))}
                    onNameChange={(name) => { setNameEdited(true); setFormData((d) => ({ ...d, name })); }}
                    onNameBlur={prefillLabelName}
                    onSignIn={goSignIn}
                    onOpenMap={() => setStage("map")}
                    onCouponToggle={() => { coupon.setOpen(true); trackFunnel("plan_interact", { lang, country: formData.country, detail: "coupon_toggle" }); }}
                    onApplyCoupon={applyCoupon}
                    onSameCodeChange={setSameCode}
                    onPersonalizeConsentChange={setPersonalizeConsent}
                    fmtMoney={fmtMoney}
                  />
                )}

                {shownStage === "map" && (
                  <PickupMapStep t={t} onBack={() => setStage("form")} onPointSelect={handlePointSelect} />
                )}

                {(shownStage === "payment" || shownStage === "error") && isPoland && (
                  <PolandPaymentStep
                    t={t}
                    lang={lang}
                    form={orderForm}
                    selectedPoint={selectedPoint}
                    currency={currency}
                    productCents={productCents}
                    orderQty={orderQty}
                    subtotalCents={subtotalCents}
                    personalizations={personalizations}
                    shippingCents={shippingCents}
                    discountCents={discountCents}
                    totalCents={totalCents}
                    appliedCoupon={coupon.applied}
                    personalizeConsent={personalizeConsent}
                    klarna={quotes.poland}
                    klarnaLoading={isPolandStripeLoading}
                    klarnaError={polandStripeError}
                    errorMessage={errorMessage}
                    billingDetails={billingDetails}
                    onStartKlarna={initPolandStripe}
                    onBack={() => { setStage("form"); setErrorMessage(""); quotes.setPoland(null); setPolandStripeError(""); }}
                    onSuccess={handlePaymentSuccess}
                    onError={handlePaymentError}
                    onCouponRejected={handleCouponRejected}
                  />
                )}

                {(shownStage === "payment" || shownStage === "error") && !isPoland && quotes.intl && (
                  <StripePaymentStep
                    t={t}
                    lang={lang}
                    clientSecret={quotes.intl.clientSecret}
                    quote={quotes.intl.quote}
                    form={formData}
                    couponCode={coupon.applied?.code ?? null}
                    errorMessage={errorMessage}
                    billingDetails={billingDetails}
                    fmtMoney={fmtMoney}
                    onBack={() => { setStage("form"); setErrorMessage(""); }}
                    onSuccess={handlePaymentSuccess}
                    onError={handlePaymentError}
                  />
                )}

                {shownStage === "processing" && <ProcessingStep t={t} />}

                {shownStage === "pending" && (
                  <PendingStep t={t} email={orderForm.email} onClose={closeModal} />
                )}

                {shownStage === "success" && (
                  <SuccessStep t={t} email={orderForm.email} onClose={closeModal} />
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
