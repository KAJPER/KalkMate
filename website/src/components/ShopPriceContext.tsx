"use client";

import { createContext, useContext, type ReactNode } from "react";
import { DEFAULT_PRODUCT_CENTS, type ShopCurrency } from "@/lib/content/shop";

// Aktualna cena kalkulatora dla komponentow klienckich (BuyNow, StickyBuyBar,
// CartContext). Wartosc podaje root layout z serwera (lib/shopPrice.ts
// getPublicShopPrice) — jest w HTML od razu, bez migniecia starej ceny i bez
// dodatkowego zapytania z przegladarki.

type Cents = Readonly<Record<ShopCurrency, number>>;
interface ShopPrice { cents: Cents; lowest30d: Cents }

const ShopPriceContext = createContext<ShopPrice>({ cents: DEFAULT_PRODUCT_CENTS, lowest30d: DEFAULT_PRODUCT_CENTS });

type ServerCents = { pln: number; eur: number };

export function ShopPriceProvider({ price, children }: { price: { cents: ServerCents; lowest30d: ServerCents }; children: ReactNode }) {
  const value: ShopPrice = {
    cents: { PLN: price.cents.pln, EUR: price.cents.eur },
    lowest30d: { PLN: price.lowest30d.pln, EUR: price.lowest30d.eur },
  };
  return <ShopPriceContext.Provider value={value}>{children}</ShopPriceContext.Provider>;
}

/** Cena jednej sztuki w groszach/centach: { PLN, EUR }. */
export function useProductCents(): Cents {
  return useContext(ShopPriceContext).cents;
}

/** Omnibus: najnizsza cena z ostatnich 30 dni: { PLN, EUR }. */
export function useLowestPrice30d(): Cents {
  return useContext(ShopPriceContext).lowest30d;
}
