import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { ADMIN_COOKIE_NAME } from "@/lib/admin-session";
import { createAdminSession } from "@/lib/admin-auth";
import {
  STOCK_ID, bomLines, computeBuildable, computeShortages, enoughFor, listItems, listMovements, summarize,
} from "@/lib/inventory";
import { GET as invGET, PATCH as invPATCH, POST as invPOST } from "@/app/api/admin/inventory/route";
import { POST as buildPOST } from "@/app/api/admin/inventory/build/route";
import { GET as planGET } from "@/app/api/admin/inventory/plan/route";
import { GET as movGET } from "@/app/api/admin/inventory/movements/route";
import { POST as stockPOST } from "@/app/api/admin/stock/route";
import { prisma } from "./helpers/db";

const line = (id: string, count: number, perUnit = 1) => ({ id, name: id, count, perUnit });

describe("buildable math (pure)", () => {
  it("is min over floor(count / perUnit) with the bottleneck named", () => {
    const r = computeBuildable([line("bateria", 12), line("kamera", 3), line("srubki", 17, 4)]);
    expect(r.count).toBe(3);
    expect(r.bottleneck).toMatchObject({ id: "kamera", enough: 3 });
    expect(enoughFor(17, 4)).toBe(4);
  });
  it("any required part at 0 means 0 and ties are all listed", () => {
    const r = computeBuildable([line("a", 0), line("b", 0), line("c", 5)]);
    expect(r.count).toBe(0);
    expect(r.limiting.map((l) => l.id)).toEqual(["a", "b"]);
  });
  it("no required parts -> 0 and no bottleneck; bad perUnit counts as 1", () => {
    expect(computeBuildable([])).toMatchObject({ count: 0, bottleneck: null, requiredCount: 0 });
    expect(enoughFor(5, 0)).toBe(5);
    expect(enoughFor(-3, 1)).toBe(0);
  });
  it("shortage list for a target total", () => {
    const m = computeShortages([line("kamera", 3), line("ekran", 17), line("srubki", 10, 2)], 20);
    expect(m.map((x) => [x.id, x.missing])).toEqual([["ekran", 3], ["kamera", 17], ["srubki", 30]]);
    expect(computeShortages([line("a", 5)], 5)).toEqual([]);
    expect(computeShortages([line("a", 5)], 0)).toEqual([]);
  });
});

async function admin() {
  const { cookie } = await createAdminSession("UA", "1.2.3.4");
  return cookie;
}
function req(path: string, cookie: string | null, method = "GET", body?: unknown) {
  return new NextRequest(`http://localhost${path}`, {
    method,
    headers: { ...(cookie ? { cookie: `${ADMIN_COOKIE_NAME}=${cookie}` } : {}), "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const call = async (res: Response) => ({ status: res.status, json: await res.json() });

// Wszystkie testy ponizej dziela baze jednego pliku — ustawiamy stany wprost.
async function setParts(counts: Record<string, number>, perUnit: Record<string, number> = {}) {
  await listItems(); // ensure schema + seed
  for (const [id, c] of Object.entries(counts)) {
    await prisma.$executeRaw`UPDATE Inventory SET count = ${c}, perUnit = ${perUnit[id] ?? 1} WHERE id = ${id}`;
  }
}
const count = async (id: string) =>
  Number((await prisma.$queryRaw<{ count: number | bigint }[]>`SELECT count FROM Inventory WHERE id = ${id}`)[0]?.count);

describe("inventory API", () => {
  it("requires admin auth", async () => {
    expect((await invGET(req("/api/admin/inventory", null))).status).toBe(401);
    expect((await buildPOST(req("/api/admin/inventory/build", null, "POST", { quantity: 1 }))).status).toBe(401);
    expect((await planGET(req("/api/admin/inventory/plan?target=1", null))).status).toBe(401);
    expect((await movGET(req("/api/admin/inventory/movements", null))).status).toBe(401);
  });

  it("seeds the 5 BOM components once, count 0, without touching existing rows", async () => {
    const items = await listItems();
    const comps = items.filter((i) => i.kind === "component");
    expect(comps.map((c) => c.id).sort()).toEqual(
      ["czesc-bateria", "czesc-kalkulator-dawca", "czesc-kamera", "czesc-ekran", "czesc-plytka"].sort(),
    );
    expect(comps.every((c) => c.required && c.perUnit === 1)).toBe(true);
    // usuniecie czesci nie przywraca jej przy kolejnym odczycie (seed jednorazowy)
    await prisma.$executeRaw`DELETE FROM Inventory WHERE id = 'czesc-plytka'`;
    expect((await listItems()).some((i) => i.id === "czesc-plytka")).toBe(false);
    await prisma.$executeRaw`INSERT INTO Inventory (id, name, count, kind, perUnit, required) VALUES ('czesc-plytka', 'Płytka PCB v4 (zmontowana)', 0, 'component', 1, 1)`;
  });

  it("build: deducts N*perUnit from required parts, adds N to the shop stock, logs movements", async () => {
    const cookie = await admin();
    await prisma.$executeRaw`DELETE FROM Inventory WHERE id = ${STOCK_ID}`;
    await prisma.$executeRaw`INSERT INTO Inventory (id, name, count) VALUES (${STOCK_ID}, 'stock', 4)`;
    const add = await call(await invPOST(req("/api/admin/inventory", cookie, "POST", { name: "Śrubki M2", kind: "component", count: 40, perUnit: 4 })));
    expect(add.json.ok).toBe(true);
    await setParts({ "czesc-bateria": 10, "czesc-kamera": 5, "czesc-ekran": 8, "czesc-plytka": 7, "czesc-kalkulator-dawca": 6 });

    const sum = summarize(await listItems());
    expect(sum.buildable).toBe(5);
    expect(sum.bottleneck?.id).toBe("czesc-kamera");
    expect(sum.stock).toBe(4);

    const r = await call(await buildPOST(req("/api/admin/inventory/build", cookie, "POST", { quantity: 3 })));
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ ok: true, built: 3, stock: 7 });
    expect(await count("czesc-kamera")).toBe(2);
    expect(await count("czesc-bateria")).toBe(7);
    expect(await count(add.json.id)).toBe(28); // 40 - 3*4
    expect(await count(STOCK_ID)).toBe(7);

    const mv = await listMovements(50);
    const builds = mv.filter((m) => m.reason === "build");
    expect(builds.length).toBe(7); // 6 czesci (5 + srubki) + gotowe
    expect(builds.find((m) => m.itemId === STOCK_ID)).toMatchObject({ delta: 3, actor: "owner" });
    expect(builds.find((m) => m.itemId === "czesc-kamera")).toMatchObject({ delta: -3, countAfter: 2 });
  });

  it("build: 409 with the missing part and NOTHING changes (rollback)", async () => {
    const cookie = await admin();
    const before = {
      kamera: await count("czesc-kamera"), bateria: await count("czesc-bateria"), stock: await count(STOCK_ID),
    };
    const movBefore = (await listMovements(200)).length;
    // kamer zostalo 2, prosimy o 5 (a baterie, ekrany starczyja)
    const r = await call(await buildPOST(req("/api/admin/inventory/build", cookie, "POST", { quantity: 5 })));
    expect(r.status).toBe(409);
    expect(r.json.ok).toBe(false);
    const cam = r.json.missing.find((m: { id: string }) => m.id === "czesc-kamera");
    expect(cam).toMatchObject({ need: 5, have: 2, short: 3 });
    expect(r.json.error).toContain("Kamera OV2640");
    expect(await count("czesc-kamera")).toBe(before.kamera);
    expect(await count("czesc-bateria")).toBe(before.bateria);
    expect(await count(STOCK_ID)).toBe(before.stock);
    expect((await listMovements(200)).length).toBe(movBefore);
  });

  it("build: concurrent requests never overdraw", async () => {
    const cookie = await admin();
    await setParts({ "czesc-bateria": 10, "czesc-kamera": 3, "czesc-ekran": 10, "czesc-plytka": 10, "czesc-kalkulator-dawca": 10 });
    await prisma.$executeRaw`UPDATE Inventory SET count = 100 WHERE name = 'Śrubki M2'`;
    const rs = await Promise.all(
      [2, 2, 2].map((q) => buildPOST(req("/api/admin/inventory/build", cookie, "POST", { quantity: q }))),
    );
    const statuses = rs.map((r) => r.status).sort();
    expect(statuses.filter((s) => s === 200).length).toBe(1);
    expect(statuses.filter((s) => s === 409).length).toBe(2);
    expect(await count("czesc-kamera")).toBe(1);
  });

  it("build: validates quantity; unticked (not required) parts are ignored", async () => {
    const cookie = await admin();
    for (const q of [0, -1, 1.5, "x", null]) {
      expect((await buildPOST(req("/api/admin/inventory/build", cookie, "POST", { quantity: q }))).status).toBe(400);
    }
    await setParts({ "czesc-bateria": 5, "czesc-kamera": 5, "czesc-ekran": 5, "czesc-plytka": 5, "czesc-kalkulator-dawca": 0 });
    await prisma.$executeRaw`UPDATE Inventory SET required = 0 WHERE id = 'czesc-kalkulator-dawca'`;
    const sum = summarize(await listItems());
    expect(sum.buildable).toBe(5);
    const r = await call(await buildPOST(req("/api/admin/inventory/build", cookie, "POST", { quantity: 1 })));
    expect(r.status).toBe(200);
    expect(await count("czesc-kalkulator-dawca")).toBe(0);
  });

  it("build: no required parts at all -> 409", async () => {
    const cookie = await admin();
    await prisma.$executeRaw`UPDATE Inventory SET required = 0`;
    const r = await call(await buildPOST(req("/api/admin/inventory/build", cookie, "POST", { quantity: 1 })));
    expect(r.status).toBe(409);
    await prisma.$executeRaw`UPDATE Inventory SET required = 1 WHERE kind = 'component'`;
  });

  it("plan: shopping list for a target", async () => {
    const cookie = await admin();
    await setParts({ "czesc-bateria": 20, "czesc-kamera": 13, "czesc-ekran": 17, "czesc-plytka": 20, "czesc-kalkulator-dawca": 20 });
    await prisma.$executeRaw`UPDATE Inventory SET count = 100 WHERE name = 'Śrubki M2'`;
    const r = await call(await planGET(req("/api/admin/inventory/plan?target=20", cookie)));
    expect(r.json.target).toBe(20);
    expect(r.json.missing.map((m: { id: string; missing: number }) => [m.id, m.missing]))
      .toEqual([["czesc-ekran", 3], ["czesc-kamera", 7]]);
    expect((await planGET(req("/api/admin/inventory/plan?target=abc", cookie))).status).toBe(400);
  });

  it("+/- and edit write movements (manual/edit); GET exposes summary", async () => {
    const cookie = await admin();
    await setParts({ "czesc-bateria": 5 });
    await invPATCH(req("/api/admin/inventory?id=czesc-bateria", cookie, "PATCH", { delta: 1 }));
    await invPATCH(req("/api/admin/inventory?id=czesc-bateria", cookie, "PATCH", { delta: -100 })); // clamp do 0
    await invPATCH(req("/api/admin/inventory?id=czesc-bateria", cookie, "PATCH", { count: 9, minAlert: 3, perUnit: 2 }));
    const mv = (await listMovements(200)).filter((m) => m.itemId === "czesc-bateria").slice(0, 3);
    expect(mv.map((m) => [m.reason, m.delta, m.countAfter])).toEqual([["edit", 9, 9], ["manual", -6, 0], ["manual", 1, 6]]);
    const g = await call(await invGET(req("/api/admin/inventory", cookie)));
    const bat = g.json.items.find((i: { id: string }) => i.id === "czesc-bateria");
    expect(bat).toMatchObject({ kind: "component", perUnit: 2, minAlert: 3, required: true, count: 9 });
    expect(g.json.summary).toHaveProperty("buildable");
    expect(g.json.summary).toHaveProperty("bottleneck");
    // zmiana samej nazwy nie robi wpisu do dziennika
    const n = (await listMovements(200)).length;
    await invPATCH(req("/api/admin/inventory?id=czesc-bateria", cookie, "PATCH", { name: "Bateria LiPo 3.7V" }));
    expect((await listMovements(200)).length).toBe(n);
    // minAlert: null czysci prog
    await invPATCH(req("/api/admin/inventory?id=czesc-bateria", cookie, "PATCH", { minAlert: null }));
    expect((await listItems()).find((i) => i.id === "czesc-bateria")?.minAlert).toBeNull();
  });

  it("shop stock row stays 'product' and the stock endpoint logs an edit", async () => {
    const cookie = await admin();
    const r = await call(await stockPOST(req("/api/admin/stock", cookie, "POST", { stock: 12 })));
    expect(r.json).toMatchObject({ ok: true, stock: 12 });
    expect(await count(STOCK_ID)).toBe(12);
    const it = (await listItems()).find((i) => i.id === STOCK_ID)!;
    expect(it.kind).toBe("product");
    expect(it.required).toBe(false);
    // product nie wchodzi do BOM
    expect(bomLines(await listItems()).some((l) => l.id === STOCK_ID)).toBe(false);
    expect((await listMovements(1))[0]).toMatchObject({ itemId: STOCK_ID, reason: "edit", countAfter: 12 });
  });
});
