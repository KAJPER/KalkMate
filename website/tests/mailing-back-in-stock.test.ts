import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sendMail } from "@/lib/mailer";
import { ADMIN_COOKIE_NAME } from "@/lib/admin-session";
import { createAdminSession } from "@/lib/admin-auth";
import { STOCK_ID, listItems } from "@/lib/inventory";
import { PRODUCT_ID } from "@/lib/content/shop";
import { setFlowEnabled } from "@/lib/mailing/core";
import { moderatorApiAllowed } from "@/lib/admin-permissions";
import { pendingCounts, purgeBackInStock, subscribeBackInStock } from "@/lib/backInStock";
import {
  BACK_IN_STOCK_FLOW, backInStockMail, backInStockTransition, sendBackInStock,
} from "@/lib/mailing/flows/backInStock";
import { POST as notifyPOST } from "@/app/api/stock-notify/route";
import { GET as adminNotifyGET } from "@/app/api/admin/stock-notify/route";
import { POST as stockPOST } from "@/app/api/admin/stock/route";
import { prisma } from "./helpers/db";

const mail = vi.mocked(sendMail);
let ipSeq = 0;

function pub(body: unknown) {
  return new NextRequest("http://localhost/api/stock-notify", {
    method: "POST",
    headers: { "content-type": "application/json", "x-real-ip": `10.0.0.${++ipSeq}` },
    body: JSON.stringify(body),
  });
}
async function adminReq(path: string, method = "GET", body?: unknown) {
  const { cookie } = await createAdminSession("UA", "1.2.3.4");
  return new NextRequest(`http://localhost${path}`, {
    method,
    headers: { cookie: `${ADMIN_COOKIE_NAME}=${cookie}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
async function setStock(n: number) {
  await listItems(); // schemat
  await prisma.$executeRaw`
    INSERT INTO Inventory (id, name, count, notes, kind) VALUES (${STOCK_ID}, 'stock', ${n}, NULL, 'product')
    ON CONFLICT(id) DO UPDATE SET count = excluded.count`;
}
const pending = async () => (await pendingCounts()).find((p) => p.productKey === PRODUCT_ID)?.pending ?? 0;

beforeEach(async () => {
  mail.mockClear();
  await setFlowEnabled(BACK_IN_STOCK_FLOW, true);
  await prisma.$executeRawUnsafe(`DELETE FROM "StockNotify"`).catch(() => {});
});

describe("POST /api/stock-notify", () => {
  it("validates, honeypot, dedup, refuses when available", async () => {
    await setStock(0);
    expect((await notifyPOST(pub({ email: "nope", productKey: PRODUCT_ID, locale: "pl" }))).status).toBe(400);
    expect((await notifyPOST(pub({ email: "a@x.test", productKey: "other", locale: "pl" }))).status).toBe(400);
    // Honeypot: udany status, nic nie zapisane
    const hp = await notifyPOST(pub({ email: "bot@x.test", productKey: PRODUCT_ID, locale: "pl", website: "spam" }));
    expect(hp.status).toBe(200);
    expect(await pending()).toBe(0);

    expect((await notifyPOST(pub({ email: "Ala@X.test", productKey: PRODUCT_ID, locale: "pl" }))).status).toBe(200);
    expect((await notifyPOST(pub({ email: "ala@x.test", productKey: PRODUCT_ID, locale: "pl" }))).status).toBe(200);
    expect(await pending()).toBe(1);

    await setStock(3);
    const r = await notifyPOST(pub({ email: "b@x.test", productKey: PRODUCT_ID, locale: "en" }));
    expect(r.status).toBe(409);
  });

  it("rate limits per email", async () => {
    await setStock(0);
    const codes = [];
    for (let i = 0; i < 4; i++) codes.push((await notifyPOST(pub({ email: "rl@x.test", productKey: PRODUCT_ID, locale: "pl" }))).status);
    expect(codes).toEqual([200, 200, 200, 429]);
  });
});

describe("back-in-stock flow", () => {
  it("sends nothing while out of stock; FIFO batch when back; one mail per signup; address removed", async () => {
    await setStock(0);
    for (const e of ["first@x.test", "second@x.test", "third@x.test"]) {
      await subscribeBackInStock({ email: e, productKey: PRODUCT_ID, locale: e.startsWith("second") ? "de" : "pl" });
      await new Promise((r) => setTimeout(r, 2));
    }
    expect(await sendBackInStock()).toBe(0);
    expect(mail).not.toHaveBeenCalled();

    await setStock(2);
    expect(await sendBackInStock({ limit: 2 })).toBe(2);
    expect(mail.mock.calls.map((c) => c[0].to)).toEqual(["first@x.test", "second@x.test"]);
    expect(mail.mock.calls[1][0].subject).toContain("wieder verfügbar");
    const html = String(mail.mock.calls[0][0].html);
    expect(html).toContain("utm_campaign=back-in-stock");
    expect(html).not.toMatch(/rabat|kod rabatowy|zniżk/i);
    expect(mail.mock.calls[0][0].headers?.["List-Unsubscribe"]).toBeUndefined();
    // Wyslane adresy usuniete; trzeci czeka
    expect(await pending()).toBe(1);
    const left = await prisma.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*) AS n FROM "StockNotify"`;
    expect(Number(left[0].n)).toBe(1);

    expect(await sendBackInStock()).toBe(1);
    expect(await sendBackInStock()).toBe(0);
    expect(mail).toHaveBeenCalledTimes(3);
  });

  it("disabled flow sends nothing and keeps the queue", async () => {
    await setStock(5);
    await subscribeBackInStock({ email: "off@x.test", productKey: PRODUCT_ID, locale: "en" });
    await setFlowEnabled(BACK_IN_STOCK_FLOW, false);
    expect(await sendBackInStock()).toBe(0);
    expect(mail).not.toHaveBeenCalled();
    expect(await pending()).toBe(1);
  });

  it("purges signups older than 180 days", async () => {
    await subscribeBackInStock({ email: "old@x.test", productKey: PRODUCT_ID, locale: "pl" });
    await subscribeBackInStock({ email: "new@x.test", productKey: PRODUCT_ID, locale: "pl" });
    const old = new Date(Date.now() - 181 * 86400_000).toISOString();
    await prisma.$executeRaw`UPDATE "StockNotify" SET "createdAt" = ${old} WHERE "email" = 'old@x.test'`;
    expect(await purgeBackInStock()).toBe(1);
    expect(await pending()).toBe(1);
  });

  it("admin stock 0 -> >0 triggers sending in background", async () => {
    await setStock(0);
    await subscribeBackInStock({ email: "hook@x.test", productKey: PRODUCT_ID, locale: "en" });
    const res = await stockPOST(await adminReq("/api/admin/stock", "POST", { stock: 4 }));
    expect(res.status).toBe(200);
    await vi.waitFor(() => expect(mail).toHaveBeenCalledTimes(1));
    expect(mail.mock.calls[0][0].to).toBe("hook@x.test");
    expect(backInStockTransition(0, 1)).toBe(true);
    expect(backInStockTransition(2, 5)).toBe(false);
  });

  it("preview has PL/EN/DE and EN fallback", () => {
    expect(backInStockMail("pl", PRODUCT_ID).subject).toContain("znowu dostępny");
    expect(backInStockMail("en", PRODUCT_ID).subject).toContain("available again");
    expect(backInStockMail("it", PRODUCT_ID).subject).toContain("available again");
  });
});

describe("GET /api/admin/stock-notify", () => {
  it("requires auth, returns counts without emails; moderator rule present", async () => {
    await subscribeBackInStock({ email: "cnt@x.test", productKey: PRODUCT_ID, locale: "pl" });
    const noAuth = await adminNotifyGET(new NextRequest("http://localhost/api/admin/stock-notify"));
    expect(noAuth.status).toBe(401);
    const res = await adminNotifyGET(await adminReq("/api/admin/stock-notify"));
    const j = await res.json();
    expect(j.total).toBe(1);
    expect(JSON.stringify(j)).not.toContain("cnt@x.test");
    expect(moderatorApiAllowed("/api/admin/stock-notify", "GET", ["inventory"])).toBe(true);
    expect(moderatorApiAllowed("/api/admin/stock-notify", "GET", ["dashboard"])).toBe(true);
  });
});
