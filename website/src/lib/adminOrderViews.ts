import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

// Zakladki listy zamowien (/admin/orders, aplikacja kalkmate-admin-rs: ?view=).
// Wydzielone z api/admin/orders/route.ts (plik trasy moze eksportowac tylko
// handlery HTTP) — zeby test mogl porownac liczniki z count().
export const ORDER_VIEWS: Record<string, Prisma.OrderWhereInput> = {
  all: {},
  to_ship: { status: "paid", fulfillmentStatus: { in: ["unfulfilled", "in_progress", "packing"] } },
  unpaid: { status: "pending", fulfillmentStatus: { not: "cancelled" } },
  // Etykieta wygenerowana, czeka na kuriera (podzbior to_ship dla oplaconych).
  packing: { fulfillmentStatus: "packing" },
  shipped: { fulfillmentStatus: "shipped" },
};

// Liczniki zakladek: JEDNO zapytanie groupBy(status, fulfillmentStatus)
// zamiast osobnego count() na kazda zakladke przy kazdym odswiezeniu listy
// (perf 2026-12). Predykaty musza odpowiadac ORDER_VIEWS 1:1 — pilnuje tego test
// tests/perf-aggregation.test.ts (porownanie z count() dla kazdej zakladki).
const VIEW_MATCH: Record<string, (status: string, fs: string) => boolean> = {
  all: () => true,
  to_ship: (st, fs) => st === "paid" && (fs === "unfulfilled" || fs === "in_progress" || fs === "packing"),
  unpaid: (st, fs) => st === "pending" && fs !== "cancelled",
  packing: (_st, fs) => fs === "packing",
  shipped: (_st, fs) => fs === "shipped",
};

export async function orderViewCounts(search: Prisma.OrderWhereInput): Promise<Record<string, number>> {
  const groups = await prisma.order.groupBy({
    by: ["status", "fulfillmentStatus"],
    where: search,
    _count: { _all: true },
  });
  const out: Record<string, number> = {};
  for (const k of Object.keys(ORDER_VIEWS)) {
    out[k] = groups.reduce((s, g) => s + (VIEW_MATCH[k](g.status, g.fulfillmentStatus) ? g._count._all : 0), 0);
  }
  return out;
}

