"use client";

// Pobieranie danych programu partnerskiego (GET /api/user/affiliate).
// Chroni przed wyscigiem: nowe zadanie przerywa poprzednie, a spozniona
// odpowiedz (starsza niz ostatnie zadanie albo po odmontowaniu) jest ignorowana,
// wiec nie nadpisze swiezszych danych.

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchJson, type FetchJsonResult } from "../../_lib/fetchJson";
import type { AffiliateData } from "./types";

export function useAffiliateData() {
  const [data, setData] = useState<AffiliateData | null>(null);
  const [failed, setFailed] = useState(false);
  const seq = useRef(0);
  const controller = useRef<AbortController | null>(null);

  // Zapis wyniku; zwraca true, gdy swieze dane trafily do stanu. Odpowiedz
  // przerwana albo starsza niz ostatnie zadanie jest ignorowana.
  const apply = useCallback((r: FetchJsonResult<AffiliateData>, id: number): boolean => {
    if (r.aborted || id !== seq.current) return false;
    if (r.ok && r.data) {
      setData(r.data);
      setFailed(false);
      return true;
    }
    setFailed(true);
    return false;
  }, []);

  /** Zaczyna nowe zadanie (przerywajac poprzednie); true = dane odswiezone. */
  const reload = useCallback((): Promise<boolean> => {
    controller.current?.abort();
    const ac = new AbortController();
    controller.current = ac;
    const id = ++seq.current;
    return fetchJson<AffiliateData>("/api/user/affiliate", { signal: ac.signal, cache: "no-store" }).then((r) => apply(r, id));
  }, [apply]);

  useEffect(() => {
    void reload();
    // Przerwanie zadania przy odmontowaniu — spozniona odpowiedz nic nie zapisze.
    return () => controller.current?.abort();
  }, [reload]);

  /** Ponowna proba po bledzie pierwszego wczytania (wraca do stanu "wczytuje"). */
  const retry = useCallback(() => {
    setFailed(false);
    void reload();
  }, [reload]);

  return { data, loading: data === null && !failed, failed, reload, retry };
}
