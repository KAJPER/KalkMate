"use client";

import { createContext, useCallback, useContext, useSyncExternalStore, type SetStateAction } from "react";
import type { Locale } from "@/lib/i18n";
import type { PanelDict } from "./panelDict";
import type { TabId } from "./types";
import { FRESH_MS } from "./constants";

// Magazyn stanu panelu klienta — żyje tyle co PanelPage (tworzony w page.tsx).
//
// Dlaczego nie zwykły useState w zakładkach: zakładki są odmontowywane przy
// przełączaniu, a wcześniej cały stan siedział w jednym 5-tysięcznym
// komponencie — dzięki temu wpisana notatka, otwarta rozmowa czy pobrane
// zamówienia przeżywały zmianę zakładki. Tu zachowujemy tę semantykę, ale:
//  - każda zakładka subskrybuje tylko swoje klucze (pisanie w notatce nie
//    przerenderowuje już całego panelu),
//  - handlery czytają aktualne wartości ze store (bez nieaktualnych domknięć),
//  - żądania w toku można przerwać per klucz (AbortController), a przy
//    opuszczeniu panelu — wszystkie naraz (dispose).

type Listener = () => void;

export class PanelStore {
  private values = new Map<string, unknown>();
  private listeners = new Map<string, Set<Listener>>();
  private fetchedAt = new Map<string, number>();
  private aborts = new Map<string, AbortController>();

  /** Aktualna wartość; przy pierwszym odczycie zapamiętuje wartość początkową. */
  get<T>(key: string, init?: T | (() => T)): T {
    if (!this.values.has(key) && init !== undefined) {
      // Leniwa inicjalizacja bez powiadamiania subskrybentów (wartość dopiero powstaje).
      this.values.set(key, typeof init === "function" ? (init as () => T)() : init);
    }
    return this.values.get(key) as T;
  }

  set<T>(key: string, value: SetStateAction<T>): void {
    const prev = this.values.get(key) as T;
    const next = typeof value === "function" ? (value as (p: T) => T)(prev) : value;
    if (Object.is(prev, next) && this.values.has(key)) return;
    this.values.set(key, next);
    this.listeners.get(key)?.forEach((l) => l());
  }

  subscribe(key: string, listener: Listener): () => void {
    let set = this.listeners.get(key);
    if (!set) {
      set = new Set();
      this.listeners.set(key, set);
    }
    set.add(listener);
    return () => {
      set.delete(listener);
    };
  }

  // --- cache "świeżości" danych zakładek (FRESH_MS) ---
  isFresh(key: string): boolean {
    return Date.now() - (this.fetchedAt.get(key) ?? 0) < FRESH_MS;
  }
  wasFetched(key: string): boolean {
    return (this.fetchedAt.get(key) ?? 0) > 0;
  }
  markFetched(key: string): void {
    this.fetchedAt.set(key, Date.now());
  }
  invalidate(key: string): void {
    this.fetchedAt.set(key, 0);
  }

  // --- przerywanie żądań: nowe żądanie pod tym samym kluczem przerywa poprzednie ---
  begin(key: string): AbortController {
    this.aborts.get(key)?.abort();
    const ac = new AbortController();
    this.aborts.set(key, ac);
    return ac;
  }
  isCurrent(key: string, ac: AbortController): boolean {
    return this.aborts.get(key) === ac;
  }
  end(key: string, ac: AbortController): void {
    if (this.aborts.get(key) === ac) this.aborts.delete(key);
  }
  /** Przerywa żądanie w toku (zostaje "bieżące", więc jego finally posprząta stan ładowania). */
  abort(key: string): void {
    this.aborts.get(key)?.abort();
  }

  /**
   * Opuszczenie panelu: przerwij wszystko, co jeszcze leci. Bez trwałej flagi
   * "zamknięty" — w dev StrictMode symuluje odmontowanie i ponowne zamontowanie,
   * a zakładki muszą wtedy normalnie pobrać dane od nowa.
   */
  dispose(): void {
    this.aborts.forEach((ac) => ac.abort());
    this.aborts.clear();
  }
}

export type PanelContextValue = {
  store: PanelStore;
  lang: Locale;
  t: PanelDict;
  /** Przełączenie zakładki (np. link "Kup tokeny →" z czatu). */
  navigate: (tab: TabId) => void;
};

const PanelContext = createContext<PanelContextValue | null>(null);
export const PanelProvider = PanelContext.Provider;

export function usePanel(): PanelContextValue {
  const ctx = useContext(PanelContext);
  if (!ctx) throw new Error("usePanel() poza <PanelProvider>");
  return ctx;
}

/**
 * Jak useState, ale wartość żyje w PanelStore — przeżywa odmontowanie zakładki
 * (przełączenie i powrót) i można ją czytać/zmieniać spoza komponentu.
 * `initial` musi być stały dla danego klucza (używany tylko przy pierwszym odczycie).
 */
export function usePanelState<T>(key: string, initial: T | (() => T)): [T, (v: SetStateAction<T>) => void] {
  const { store } = usePanel();
  const subscribe = useCallback((l: Listener) => store.subscribe(key, l), [store, key]);
  const value = useSyncExternalStore(
    subscribe,
    () => store.get<T>(key, initial),
    () => store.get<T>(key, initial)
  );
  const set = useCallback((v: SetStateAction<T>) => store.set<T>(key, v), [store, key]);
  return [value, set];
}
