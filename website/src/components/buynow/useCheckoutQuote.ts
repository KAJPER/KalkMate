"use client";

import { useEffect, useRef, useState } from "react";
import { useLowestPrice30d, useProductCents } from "@/components/ShopPriceContext";
import {
  MAX_ORDER_QUANTITY, clampQuantity, currencyForCountry, shippingCentsFor, type ShopCurrency,
} from "@/lib/content/shop";
import type { AppliedCoupon, Quote } from "./shared";

// Lokalna wycena — TYLKO do wyswietlania przed utworzeniem platnosci. Ta sama
// regula co serwer (lib/checkoutPricing, test client-server-parity).
export function useLocalPricing(country: string, quantity: number, stockLeft: number | null, appliedCoupon: AppliedCoupon | null) {
  const currency: ShopCurrency = currencyForCountry(country);
  // Aktualna cena z panelu (ShopPriceProvider, SSR) — serwer liczy te sama przy platnosci.
  const productCents = useProductCents()[currency];
  const lowest30dCents = useLowestPrice30d()[currency];
  // Limit ilosci: MAX_ORDER_QUANTITY, a gdy API stanu podaje liczbe — nie wiecej
  // niz stan (przy 0 szt. zostaje 1, jak dotad: zamowienie z czasem realizacji).
  const maxQty = stockLeft !== null && stockLeft >= 1 ? Math.min(MAX_ORDER_QUANTITY, stockLeft) : stockLeft === 0 ? 1 : MAX_ORDER_QUANTITY;
  const orderQty = clampQuantity(quantity, maxQty);
  const subtotalCents = productCents * orderQty;
  // Wysylka STALA na zamowienie (jedna paczka) — nie rosnie z iloscia.
  const shippingCents = shippingCentsFor(country);
  // Kupon obowiazuje tylko dla waluty i ilosci, dla ktorych go sprawdzono.
  const couponCurrent = !!appliedCoupon && appliedCoupon.currency === currency && appliedCoupon.quantity === orderQty;
  const discountCents = couponCurrent && appliedCoupon ? appliedCoupon.discountCents : 0;
  const totalCents = subtotalCents + shippingCents - discountCents;
  const localQuote: Quote = {
    amount: totalCents, currency, shippingCents, discountCents,
    quantity: orderQty, unitCents: productCents, subtotalCents,
  };
  return {
    currency, productCents, lowest30dCents, maxQty, orderQty,
    subtotalCents, shippingCents, couponCurrent, discountCents, totalCents, localQuote,
  };
}

// Platnosc utworzona przez serwer (Stripe PaymentIntent) + jego wycena (K1 —
// to serwer wylicza, ile pobierze Stripe). Znakowana kluczem zamowienia, dla
// ktorego ja utworzono: jesli klient zmienil cokolwiek w zamowieniu (kraj,
// ilosc, kupon, adres...), stara platnosc nie jest juz pokazywana ani uzywana.
export type ServerPayment = { clientSecret: string; quote: Quote; orderKey: string };

export function useCheckoutQuote(orderKey: string) {
  // Zagranica: PaymentIntent tworzony przy "Przejdz do platnosci".
  const [intl, setIntl] = useState<ServerPayment | null>(null);
  // Polska: Klarna (Stripe) jako alternatywa dla P24 — tworzony na zadanie.
  const [poland, setPoland] = useState<ServerPayment | null>(null);

  // Klucz zamowienia z ostatniego renderu — odpowiedz serwera porownujemy z nim
  // dopiero po jej nadejsciu (formularz moze sie zmienic w trakcie zapytania).
  const latestKeyRef = useRef(orderKey);
  useEffect(() => { latestKeyRef.current = orderKey; }, [orderKey]);

  return {
    /** Aktualna platnosc zagraniczna (null, gdy nieaktualna wzgledem formularza). */
    intl: intl && intl.orderKey === orderKey ? intl : null,
    poland: poland && poland.orderKey === orderKey ? poland : null,
    setIntl,
    setPoland,
    /** Czy zamowienie, dla ktorego wyslano zapytanie, jest nadal tym w formularzu. */
    isLatest: (key: string) => latestKeyRef.current === key,
  };
}
