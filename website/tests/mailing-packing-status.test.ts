import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// Bez sieci i bez logowania admina: etykieta z Base Courier podstawiona.
vi.mock("@/lib/admin-auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/admin-auth")>()),
  requireAdminAuth: vi.fn(async () => null),
}));
vi.mock("@/lib/basecourier", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/basecourier")>()),
  bcGetWaybillPdf: vi.fn(async () => ({ pdf: Buffer.from("%PDF-1.4 test"), link: null, raw: {} })),
}));
vi.mock("@/lib/labelPdf", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/labelPdf")>()),
  cropToLabel: vi.fn(async (b: Buffer) => b),
}));

import { sendMail } from "@/lib/mailer";
import {
  FULFILLMENT_STATUSES,
  applyFulfillmentStatus,
  ensureLabelEmail,
  isFulfillmentStatus,
  isForwardTransition,
  isLabelEmailStatus,
  markOrderPacking,
} from "@/lib/orderFulfillment";
import { EMAIL_SUBJECTS, statusPackingEmail } from "@/lib/email-templates";
import { ORDER_VIEWS, orderViewCounts } from "@/lib/adminOrderViews";
import { GET as labelGET } from "@/app/api/admin/orders/[id]/basecourier/label/route";
import { getOrder, prisma, seedOrder } from "./helpers/db";

const mail = vi.mocked(sendMail);
beforeEach(() => { mail.mockClear(); });

async function order(fulfillmentStatus: string, extra: { trackingNumber?: string; basecourier?: boolean; country?: string } = {}) {
  const id = await seedOrder({ amount: 69900, status: "paid", fulfillmentStatus, country: extra.country });
  await prisma.order.update({
    where: { id },
    data: {
      trackingNumber: extra.trackingNumber ?? null,
      ...(extra.basecourier ? { furgonetkaStatus: "basecourier", furgonetkaPackageId: `bc-${id}` } : {}),
    },
  });
  return id;
}

describe("status packing: typy i przejscia", () => {
  it("jest na allowliscie miedzy in_progress a shipped", () => {
    expect(isFulfillmentStatus("packing")).toBe(true);
    const i = FULFILLMENT_STATUSES.indexOf("packing");
    expect(FULFILLMENT_STATUSES[i - 1]).toBe("in_progress");
    expect(FULFILLMENT_STATUSES[i + 1]).toBe("shipped");
  });

  it("ranga: unfulfilled/in_progress -> packing -> shipped -> fulfilled", () => {
    expect(isForwardTransition("unfulfilled", "packing")).toBe(true);
    expect(isForwardTransition("in_progress", "packing")).toBe(true);
    expect(isForwardTransition("packing", "shipped")).toBe(true);
    expect(isForwardTransition("packing", "fulfilled")).toBe(true);
    expect(isForwardTransition("packing", "in_progress")).toBe(false);
    expect(isForwardTransition("shipped", "packing")).toBe(false);
    expect(isForwardTransition("cancelled", "packing")).toBe(false);
  });

  it("isLabelEmailStatus traktuje packing jak aktywne (przed kurierem)", () => {
    expect(isLabelEmailStatus("packing")).toBe(true);
    expect(isLabelEmailStatus("in_progress")).toBe(true);
    expect(isLabelEmailStatus("shipped")).toBe(false);
  });
});

describe("applyFulfillmentStatus -> packing", () => {
  it("reczna zmiana in_progress -> packing wysyla krotki mail „Pakujemy”", async () => {
    const id = await order("in_progress");
    const r = await applyFulfillmentStatus(id, "packing", { source: "manual" });
    expect(r?.changed).toBe(true);
    expect(r?.emailSent).toBe(true);
    expect((await getOrder(id))?.fulfillmentStatus).toBe("packing");
    expect(mail).toHaveBeenCalledTimes(1);
    expect(mail.mock.calls[0][0].subject).toBe(EMAIL_SUBJECTS.orderPacking.pl);
  });

  it("reczne cofniecie packing -> in_progress dziala (admin moze cofac)", async () => {
    const id = await order("packing");
    const r = await applyFulfillmentStatus(id, "in_progress", { source: "manual" });
    expect(r?.changed).toBe(true);
    expect((await getOrder(id))?.fulfillmentStatus).toBe("in_progress");
  });

  it("automat sledzenia nie cofa shipped -> packing", async () => {
    const id = await order("shipped");
    const r = await applyFulfillmentStatus(id, "packing", { source: "tracking" });
    expect(r?.changed).toBe(false);
    expect((await getOrder(id))?.fulfillmentStatus).toBe("shipped");
    expect(mail).not.toHaveBeenCalled();
  });

  it("automat sledzenia przesuwa packing -> shipped", async () => {
    const id = await order("packing", { trackingNumber: "123" });
    const r = await applyFulfillmentStatus(id, "shipped", { source: "tracking" });
    expect(r?.changed).toBe(true);
    expect((await getOrder(id))?.fulfillmentStatus).toBe("shipped");
  });
});

describe("auto-ustawienie packing po etykiecie", () => {
  it("markOrderPacking: tylko z unfulfilled/in_progress", async () => {
    for (const [from, expected] of [
      ["unfulfilled", "packing"],
      ["in_progress", "packing"],
      ["packing", "packing"],
      ["shipped", "shipped"],
      ["fulfilled", "fulfilled"],
      ["cancelled", "cancelled"],
    ] as const) {
      const id = await order(from);
      await markOrderPacking(id);
      expect((await getOrder(id))?.fulfillmentStatus, from).toBe(expected);
    }
    expect(mail).not.toHaveBeenCalled();
  });

  it("ensureLabelEmail: unfulfilled + numer -> packing i JEDEN mail z numerem (bez osobnego „Pakujemy”)", async () => {
    const id = await order("unfulfilled", { trackingNumber: "520000011234567890123456" });
    expect(await ensureLabelEmail(id)).toBe(true);
    expect((await getOrder(id))?.fulfillmentStatus).toBe("packing");
    expect(mail).toHaveBeenCalledTimes(1);
    expect(mail.mock.calls[0][0].subject).toBe(EMAIL_SUBJECTS.orderLabelCreated.pl);
    // drugi raz (cron) — nic
    expect(await ensureLabelEmail(id)).toBe(false);
    expect(mail).toHaveBeenCalledTimes(1);
  });

  it("ensureLabelEmail: packing ustawiony recznie, numer bez maila -> mail z numerem dochodzi", async () => {
    const id = await order("packing", { trackingNumber: "TRK-1" });
    expect(await ensureLabelEmail(id)).toBe(true);
    expect((await getOrder(id))?.fulfillmentStatus).toBe("packing");
  });

  it("ensureLabelEmail: shipped -> bez zmian i bez maila", async () => {
    const id = await order("shipped", { trackingNumber: "TRK-2" });
    expect(await ensureLabelEmail(id)).toBe(false);
    expect((await getOrder(id))?.fulfillmentStatus).toBe("shipped");
    expect(mail).not.toHaveBeenCalled();
  });

  it("pobranie etykiety PDF (Base Courier) przestawia in_progress -> packing, shipped zostaje", async () => {
    const a = await order("in_progress", { basecourier: true });
    const b = await order("shipped", { basecourier: true });
    for (const id of [a, b]) {
      const res = await labelGET(new NextRequest(`http://localhost/api/admin/orders/${id}/basecourier/label`), { params: Promise.resolve({ id }) });
      expect(res.status).toBe(200);
    }
    expect((await getOrder(a))?.fulfillmentStatus).toBe("packing");
    expect((await getOrder(b))?.fulfillmentStatus).toBe("shipped");
    expect(mail).not.toHaveBeenCalled();
  });
});

describe("widoki listy i mail", () => {
  it("packing liczy sie do „Do wysłania” i ma wlasna zakladke", async () => {
    const id = await order("packing");
    const search = { id };
    const counts = await orderViewCounts(search);
    expect(counts.packing).toBe(1);
    expect(counts.to_ship).toBe(1);
    expect(counts.shipped).toBe(0);
    expect(await prisma.order.count({ where: { AND: [ORDER_VIEWS.packing, search] } })).toBe(1);
  });

  it("szablon „Pakujemy” w PL/EN/DE", () => {
    const d = { customerName: "Jan", product: "KalkMate v3.0", pickupPoint: "WAW01M", pickupPointAddress: "" };
    expect(statusPackingEmail(d, "pl")).toContain("jest właśnie pakowane");
    expect(statusPackingEmail(d, "en")).toContain("being packed right now");
    expect(statusPackingEmail(d, "de")).toContain("wird gerade verpackt");
    expect(EMAIL_SUBJECTS.orderPacking.de).toContain("verpackt");
  });
});
