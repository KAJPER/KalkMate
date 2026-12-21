import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const inpost = vi.fn();
const bc = vi.fn();
vi.mock("@/lib/inpostTracking", () => ({ syncAllPendingOrders: inpost }));
vi.mock("@/lib/basecourierTracking", () => ({ syncAllPendingBaseCourierOrders: bc }));

const { GET } = await import("@/app/api/cron/shipments/route");
const { acquireCronLock } = await import("@/lib/cronRun");

const call = (secret?: string) =>
  GET(new NextRequest("https://kalkmate.pl/api/cron/shipments", { headers: secret ? { "x-cron-secret": secret } : {} }));

beforeEach(() => {
  process.env.CRON_SECRET = "test-secret";
  inpost.mockReset().mockResolvedValue([]);
  bc.mockReset().mockResolvedValue([]);
});

describe("cron/shipments", () => {
  it("odrzuca brak i zly sekret, takze gdy serwer nie ma sekretu", async () => {
    expect((await call()).status).toBe(401);
    expect((await call("zly")).status).toBe(401);
    process.env.CRON_SECRET = "";
    expect((await call("")).status).toBe(401);
    expect(inpost).not.toHaveBeenCalled();
  });

  it("sprawdza oba zrodla i podaje zmiany", async () => {
    inpost.mockResolvedValue([{ orderId: "a", changed: true, previousStatus: "packing", newStatus: "shipped", emailSent: true }]);
    bc.mockResolvedValue([{ orderId: "b", changed: false }]);
    const body = await (await call("test-secret")).json();
    expect(body).toMatchObject({ ok: true, checked: 1, basecourierChecked: 1, emailsSent: 1 });
    expect(body.changes).toEqual([{ orderId: "a", from: "packing", to: "shipped" }]);
  });

  it("nie rusza, gdy trwa cron godzinowy, i zwalnia zamek po sobie", async () => {
    const lock = acquireCronLock("test");
    if ("busySince" in lock) throw new Error("zamek zajety");
    expect((await call("test-secret")).status).toBe(409);
    expect(inpost).not.toHaveBeenCalled();
    lock.release();
    expect((await call("test-secret")).status).toBe(200);
    expect((await call("test-secret")).status).toBe(200);
  });

  it("blad InPost nie blokuje Base Courier ani nastepnego przebiegu", async () => {
    inpost.mockRejectedValueOnce(new Error("503"));
    const body = await (await call("test-secret")).json();
    expect(body.ok).toBe(false);
    expect(bc).toHaveBeenCalledOnce();
    expect((await call("test-secret")).status).toBe(200);
  });
});
