// GET /api/admin/orders?sort=oldest — kolejka realizacji w aplikacji admina
// (zakladka "Realizacja"): od najdawniej oplaconego, brak paidAt -> createdAt,
// paginacja offset/limit, domyslne sortowanie (createdAt malejaco) bez zmian.
import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma, seedOrder, uniq } from "./helpers/db";

vi.mock("@/lib/admin-auth", () => ({ requireAdminAuth: async () => null }));

import { GET } from "@/app/api/admin/orders/route";

const H = 3_600_000;
const NOW = Date.UTC(2026, 11, 20, 12, 0, 0);

type Row = { id: string; order_number: string; paid_at: number | null; created: number; fulfillment_status: string };
type Body = { orders: Row[]; has_more: boolean; next_offset: number; counts: Record<string, number> };

async function list(qs: string): Promise<Body> {
  const res = await GET(new NextRequest(`http://localhost/api/admin/orders?${qs}`));
  expect(res.status).toBe(200);
  return (await res.json()) as Body;
}

async function seed(email: string, o: { n: string; createdH: number; paidH: number | null; fs?: string; status?: string }) {
  const id = await seedOrder({
    orderNumber: `KM-Q-${o.n}-${uniq("q")}`,
    amount: 29900,
    status: o.status ?? "paid",
    email,
    fulfillmentStatus: o.fs ?? "unfulfilled",
    createdAt: new Date(NOW - o.createdH * H),
  });
  await prisma.order.update({ where: { id }, data: { paidAt: o.paidH == null ? null : new Date(NOW - o.paidH * H) } });
  return id;
}

describe("GET /api/admin/orders?sort=oldest", () => {
  it("sortuje po paidAt rosnaco, null -> createdAt; filtruje widok to_ship", async () => {
    const email = `${uniq("queue")}@example.test`;
    // Utworzone kolejno A..E, ale oplacone w innej kolejnosci.
    const a = await seed(email, { n: "A", createdH: 100, paidH: 10 }); // oplacone niedawno
    const b = await seed(email, { n: "B", createdH: 90, paidH: 80, fs: "in_progress" });
    const c = await seed(email, { n: "C", createdH: 70, paidH: null, fs: "packing" }); // bez paidAt -> 70 h temu
    const d = await seed(email, { n: "D", createdH: 60, paidH: 50 });
    await seed(email, { n: "E", createdH: 200, paidH: 199, fs: "shipped" }); // poza kolejka
    await seed(email, { n: "F", createdH: 300, paidH: null, status: "pending" }); // nieoplacone

    const body = await list(`view=to_ship&sort=oldest&limit=50&q=${encodeURIComponent(email)}`);
    expect(body.orders.map((o) => o.id)).toEqual([b, c, d, a]);
    expect(body.has_more).toBe(false);
    expect(body.counts.to_ship).toBe(4);
    const first = body.orders[0];
    expect(first.paid_at).toBe(Math.floor((NOW - 80 * H) / 1000));
    expect(first.fulfillment_status).toBe("in_progress");
    expect(body.orders[1].paid_at).toBeNull();

    // Paginacja zachowuje kolejnosc.
    const p1 = await list(`view=to_ship&sort=oldest&limit=2&q=${encodeURIComponent(email)}`);
    expect(p1.orders.map((o) => o.id)).toEqual([b, c]);
    expect(p1.has_more).toBe(true);
    const p2 = await list(`view=to_ship&sort=oldest&limit=2&offset=${p1.next_offset}&q=${encodeURIComponent(email)}`);
    expect(p2.orders.map((o) => o.id)).toEqual([d, a]);
    expect(p2.has_more).toBe(false);
  });

  it("bez sort zostaje createdAt malejaco", async () => {
    const email = `${uniq("queue")}@example.test`;
    const a = await seed(email, { n: "A", createdH: 30, paidH: 1 });
    const b = await seed(email, { n: "B", createdH: 20, paidH: 19 });
    const c = await seed(email, { n: "C", createdH: 10, paidH: 9 });
    const body = await list(`view=to_ship&q=${encodeURIComponent(email)}`);
    expect(body.orders.map((o) => o.id)).toEqual([c, b, a]);
  });
});
