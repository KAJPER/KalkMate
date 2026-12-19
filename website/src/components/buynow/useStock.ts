"use client";

import { useEffect, useState } from "react";

// Stan magazynu z /api/stock. null = nie wiemy (API nie odpowiedzialo) ->
// licznika nie pokazujemy, a ilosc ogranicza tylko MAX_ORDER_QUANTITY.
export function useStock(): number | null {
  const [stockLeft, setStockLeft] = useState<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/stock")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled) return;
        if (d && typeof d.stock === "number" && Number.isFinite(d.stock) && d.stock >= 0) setStockLeft(d.stock);
      })
      .catch(() => { /* bez licznika */ });
    return () => { cancelled = true; };
  }, []);
  return stockLeft;
}
