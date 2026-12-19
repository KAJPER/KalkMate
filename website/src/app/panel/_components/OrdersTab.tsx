"use client";

import { useEffect, useEffectEvent } from "react";
import Link from "next/link";
import { fetchJson } from "../_lib/fetchJson";
import { usePanel, usePanelState, type PanelStore } from "../_lib/panelStore";
import type { PanelDict } from "../_lib/panelDict";
import { DATE_LOCALE } from "../_lib/constants";
import { errText } from "../_lib/errors";
import type { Order } from "../_lib/types";

// Zakładka "Zamówienia": historia zamówień i status wysyłek.

const ORDERS = { items: "orders.items", loading: "orders.loading", error: "orders.error" } as const;
const ORDERS_FETCH = "orders";
const NO_ORDERS: Order[] = [];

async function loadOrders(store: PanelStore, t: PanelDict): Promise<void> {
  const ac = store.begin(ORDERS_FETCH);
  store.set(ORDERS.loading, true);
  store.set(ORDERS.error, null);
  try {
    const r = await fetchJson<{ orders?: Order[] }>("/api/user/orders", { cache: "no-store", signal: ac.signal });
    if (r.aborted || !store.isCurrent(ORDERS_FETCH, ac)) return;
    if (!r.ok) {
      store.set(ORDERS.error, errText(t, r, t.loadFailed));
      return;
    }
    store.set(ORDERS.items, Array.isArray(r.data?.orders) ? r.data.orders : []);
    store.markFetched(ORDERS_FETCH);
  } finally {
    // Także po przerwaniu (wyjście z zakładki) — wcześniej spinner zostawał
    // włączony do następnego wejścia.
    if (store.isCurrent(ORDERS_FETCH, ac)) {
      store.set(ORDERS.loading, false);
      store.end(ORDERS_FETCH, ac);
    }
  }
}

export default function OrdersTab() {
  const { store, t, lang } = usePanel();
  const [orders] = usePanelState<Order[]>(ORDERS.items, NO_ORDERS);
  const [ordersError] = usePanelState<string | null>(ORDERS.error, null);
  // Przed pierwszym wczytaniem pokazujemy spinner (a nie na chwilę "brak zamówień").
  const [ordersLoading] = usePanelState(ORDERS.loading, () => !store.wasFetched(ORDERS_FETCH));

  const load = useEffectEvent(() => void loadOrders(store, t));
  useEffect(() => {
    if (store.isFresh(ORDERS_FETCH)) return;
    load();
    return () => store.abort(ORDERS_FETCH);
  }, [store]);

  return (
    <div className="km-panel-fade">
      <div className="bg-[#0E0E0E] p-4 sm:p-8 border border-[rgba(242,237,227,0.10)]">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-12 h-12  bg-[#D8FF3D]/10 bg-[#D8FF3D]/10 flex items-center justify-center">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-[#D8FF3D]">
              <rect x="1" y="3" width="15" height="13" />
              <polygon points="16 8 20 8 23 11 23 16 16 16 16 8" />
              <circle cx="5.5" cy="18.5" r="2.5" />
              <circle cx="18.5" cy="18.5" r="2.5" />
            </svg>
          </div>
          <div>
            <h2 className="text-2xl font-bold text-[#F2EDE3]">
              {t.ordersHeading}
            </h2>
            <p className="text-sm text-[#F2EDE3]/60">
              {t.ordersSubtitle}
            </p>
          </div>
        </div>

        {ordersLoading ? (
          <div className="flex items-center justify-center py-12">
            <div className="w-8 h-8 border-4 border-[#D8FF3D] border-t-transparent rounded-full animate-spin" />
          </div>
        ) : ordersError ? (
          <div className="text-center py-12">
            <p className="text-sm text-[#FF4D2E] mb-4">{ordersError}</p>
            <button
              onClick={() => void loadOrders(store, t)}
              className="km-mono-eyebrow px-4 py-2 border border-[rgba(242,237,227,0.20)] text-[#F2EDE3]/80 hover:border-[#D8FF3D] hover:text-[#D8FF3D] transition-colors"
            >
              {t.retry}
            </button>
          </div>
        ) : orders.length === 0 ? (
          <div className="text-center py-12">
            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-[#141414] flex items-center justify-center">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-[#F2EDE3]/20">
                <circle cx="9" cy="21" r="1" />
                <circle cx="20" cy="21" r="1" />
                <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
              </svg>
            </div>
            <p className="text-[#F2EDE3]/60 mb-4">
              {t.ordersEmpty}
            </p>
            <Link
              href="/#kup-teraz"
              className="inline-flex items-center gap-2 px-6 py-3 bg-[#D8FF3D] text-[#0B0B0B] font-medium rounded-full hover:bg-[#F2EDE3] transition-colors"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 5v14M5 12h14" />
              </svg>
              {t.ordersCta}
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {orders.map((order) => (
              <div
                key={order.id}
                className="border border-[rgba(242,237,227,0.10)] p-4 sm:p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
                  <div>
                    <p className="text-lg font-bold text-[#F2EDE3]">
                      {t.orderNo(order.orderNumber)}
                      {/* Ilosc sztuk — starsze zamowienia nie maja pola (= 1) */}
                      {Number(order.quantity) > 1 && (
                        <span className="ml-2 km-mono-eyebrow text-sm text-[#D8FF3D]">
                          KalkMate × {Math.floor(Number(order.quantity))}
                        </span>
                      )}
                    </p>
                    <p className="text-sm text-[#F2EDE3]/60 mt-1 flex items-center gap-2">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="10" />
                        <polyline points="12 6 12 12 16 14" />
                      </svg>
                      {new Date(order.createdAt).toLocaleDateString(DATE_LOCALE[lang], {
                        year: "numeric",
                        month: "long",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>
                  <span className={`px-4 py-2 rounded-full text-sm font-bold ${
                    order.status === "paid"
                      ? "bg-green-100 dark:bg-green-500/20 text-green-700 dark:text-green-400"
                      : order.status === "pending"
                      ? "bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400"
                      : "bg-red-100 dark:bg-red-500/20 text-red-700 dark:text-red-400"
                  }`}>
                    {order.status === "paid" ? t.statusPaid : order.status === "pending" ? t.statusPending : t.statusCancelled}
                  </span>
                </div>

                <div className="grid sm:grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="bg-[#141414]  p-4">
                    <p className="text-xs text-[#F2EDE3]/40 mb-1">{t.amount}</p>
                    <p className="text-lg font-bold text-[#F2EDE3]">
                      {(order.amount / 100).toFixed(2)} {(order.currency || "").toUpperCase()}
                    </p>
                  </div>

                  {order.pickupPoint && (
                    <div className="bg-[#141414]  p-4">
                      <p className="text-xs text-[#F2EDE3]/40 mb-1">{t.pickupPoint}</p>
                      <p className="text-sm font-medium text-[#F2EDE3] truncate">
                        {order.pickupPoint}
                      </p>
                    </div>
                  )}

                  {order.fulfillmentStatus && (
                    <div className="bg-[#141414]  p-4">
                      <p className="text-xs text-[#F2EDE3]/40 mb-1">{t.shipmentStatus}</p>
                      <p className="text-sm font-medium text-[#F2EDE3]">
                        {order.fulfillmentStatus === "fulfilled" || order.fulfillmentStatus === "shipped"
                          ? t.shipped
                          : order.fulfillmentStatus === "packing"
                            ? t.packingShipment
                            : t.awaitingShipment}
                      </p>
                    </div>
                  )}

                  {order.trackingNumber && (
                    <div className="bg-[#141414]  p-4">
                      <p className="text-xs text-[#F2EDE3]/40 mb-1">{t.trackingNumber}</p>
                      <p className="text-sm font-medium text-[#D8FF3D] font-mono">
                        {order.trackingNumber}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
