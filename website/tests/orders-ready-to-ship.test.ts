// Cicha flaga „Zrobione — zostało wysłać" (Order.readyToShipAt, lib/orderReadyToShip.ts):
// PATCH /api/admin/orders/[id] { ready_to_ship } — bez maila, bez zmiany
// fulfillmentStatus; GET listy i szczegolow zwraca ready_to_ship_at (unix s | null).
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { getOrder, prisma, seedOrder, uniq } from "./helpers/db";

vi.mock("@/lib/admin-auth", () => ({ requireAdminAuth: async () => null }));

import { sendMail } from "@/lib/mailer";
import { GET as listGET } from "@/app/api/admin/orders/route";
import { GET as detailGET, PATCH } from "@/app/api/admin/orders/[id]/route";
import { parseReadyToShip } from "@/lib/orderReadyToShip";

const mail = vi.mocked(sendMail);
beforeEach(() => { mail.mockClear(); });

type Row = { id: string; ready_to_ship_at: number | null; fulfillment_status: string };

async function listRow(id: string): Promise<Row | undefined> {
  const res = await listGET(new NextRequest(`http://localhost/api/admin/orders?ids=${id}`));
  expect(res.status).toBe(200);
  const body = (await res.json()) as { orders: Row[] };
  return body.orders.find((o) => o.id === id);
}

async function patch(id: string, body: unknown) {
  const res = await PATCH(
    new NextRequest(`http://localhost/api/admin/orders/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
    { params: Promise.resolve({ id }) }
  );
  return { status: res.status, json: (await res.json()) as Record<string, unknown> };
}

async function detail(id: string) {
  const res = await detailGET(new NextRequest(`http://localhost/api/admin/orders/${id}`), { params: Promise.resolve({ id }) });
  expect(res.status).toBe(200);
  return ((await res.json()) as { order: Row & { admin_notes: string } }).order;
}

const newOrder = (fs = "in_progress") =>
  seedOrder({ amount: 29900, status: "paid", fulfillmentStatus: fs, email: `${uniq("rts")}@example.test`, adminNotes: "notatka" });

describe("ready_to_ship (cicha flaga)", () => {
  beforeAll(async () => {
    // Stara baza bez kolumny: ensure musi ja dodac przy pierwszym uzyciu.
    await prisma.$executeRawUnsafe(`ALTER TABLE "Order" DROP COLUMN "readyToShipAt"`);
    const cols = await prisma.$queryRawUnsafe<{ name: string }[]>(`PRAGMA table_info("Order")`);
    expect(cols.some((c) => c.name === "readyToShipAt")).toBe(false);
  });

  it("domyslnie null w liscie i szczegolach (kolumna dodawana leniwie)", async () => {
    const id = await newOrder();
    expect((await listRow(id))?.ready_to_ship_at).toBeNull();
    expect((await detail(id)).ready_to_ship_at).toBeNull();
  });

  it("PATCH {ready_to_ship:true} ustawia znacznik, bez maila i bez zmiany statusu; idempotentnie", async () => {
    const id = await newOrder("in_progress");
    const before = Math.floor(Date.now() / 1000);
    const r = await patch(id, { ready_to_ship: true });
    expect(r.status).toBe(200);
    const at = r.json.ready_to_ship_at as number;
    expect(typeof at).toBe("number");
    expect(at).toBeGreaterThanOrEqual(before);
    expect(at).toBeLessThanOrEqual(Math.floor(Date.now() / 1000));

    const o = await getOrder(id);
    expect(o?.fulfillmentStatus).toBe("in_progress");
    expect(o?.adminNotes).toBe("notatka");
    expect(mail).not.toHaveBeenCalled();
    expect((r.json.fulfillment as { changed: boolean }).changed).toBe(false);

    expect((await listRow(id))?.ready_to_ship_at).toBe(at);
    expect((await detail(id)).ready_to_ship_at).toBe(at);

    // Ponowne true — stary znacznik zostaje.
    await prisma.$executeRaw`UPDATE "Order" SET "readyToShipAt" = ${at - 3600} WHERE id = ${id}`;
    const again = await patch(id, { ready_to_ship: true });
    expect(again.json.ready_to_ship_at).toBe(at - 3600);
  });

  it("PATCH {ready_to_ship:false} czysci", async () => {
    const id = await newOrder();
    await patch(id, { ready_to_ship: true });
    const r = await patch(id, { ready_to_ship: false });
    expect(r.status).toBe(200);
    expect(r.json.ready_to_ship_at).toBeNull();
    expect((await listRow(id))?.ready_to_ship_at).toBeNull();
    expect(mail).not.toHaveBeenCalled();
  });

  it("niepoprawny typ -> 400, nic nie zapisane", async () => {
    const id = await newOrder();
    for (const bad of ["yes", 1, null]) {
      const r = await patch(id, { ready_to_ship: bad });
      expect(r.status, String(bad)).toBe(400);
      expect(typeof r.json.error).toBe("string");
    }
    expect((await listRow(id))?.ready_to_ship_at).toBeNull();
  });

  it("laczy sie z innymi polami (notatka + flaga)", async () => {
    const id = await newOrder("unfulfilled");
    const r = await patch(id, { ready_to_ship: true, notes: "zaprogramowane" });
    expect(r.status).toBe(200);
    expect(typeof r.json.ready_to_ship_at).toBe("number");
    const o = await getOrder(id);
    expect(o?.adminNotes).toBe("zaprogramowane");
    expect(o?.fulfillmentStatus).toBe("unfulfilled");
    expect(mail).not.toHaveBeenCalled();
  });

  it("konflikt statusu (409) nie ustawia flagi", async () => {
    const id = await newOrder("in_progress");
    const r = await patch(id, { ready_to_ship: true, fulfillment_status: "shipped", expected_fulfillment_status: "unfulfilled" });
    expect(r.status).toBe(409);
    expect((await listRow(id))?.ready_to_ship_at).toBeNull();
  });

  it("parseReadyToShip: BigInt, ms, ISO, puste", () => {
    expect(parseReadyToShip(BigInt(1_700_000_000))).toBe(1_700_000_000);
    expect(parseReadyToShip(1_700_000_000_123)).toBe(1_700_000_000);
    expect(parseReadyToShip("1700000000")).toBe(1_700_000_000);
    expect(parseReadyToShip("2023-11-14T22:13:20.000Z")).toBe(1_700_000_000);
    expect(parseReadyToShip(null)).toBeNull();
    expect(parseReadyToShip("")).toBeNull();
    expect(parseReadyToShip("bzdura")).toBeNull();
  });
});
