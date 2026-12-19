// Narzedzia konektora MCP: zakresy per narzedzie, dziennik, kupony, banery,
// newsletter (bez wysylki do klientow), blog, partnerzy, statystyki.
import { NextRequest } from "next/server";
import { beforeAll, describe, expect, it, vi } from "vitest";

process.env.MCP_ENABLED = "1";
process.env.MCP_PUBLIC_URL = "http://localhost";

import { prisma, seedCoupon, seedOrder } from "./helpers/db";
import { sendMail } from "@/lib/mailer";
import { ensureAffiliateTables } from "@/lib/affiliates";
import { GET as draftsGET } from "@/app/api/admin/mcp/newsletter-drafts/route";
import { POST as draftDecide } from "@/app/api/admin/mcp/newsletter-drafts/[id]/route";
import { BASE, callTool, fullFlow, mcp } from "./mcpFlow";

vi.mock("@/lib/translate", async (orig) => ({
  ...(await orig<typeof import("@/lib/translate")>()),
  translateNewsletter: vi.fn(async (src: unknown) => src),
}));

const ALL = ["stats:read", "campaigns:write", "coupons:write", "banners:write", "blog:write", "partners:read"];
let all: Awaited<ReturnType<typeof fullFlow>>;
let statsOnly: Awaited<ReturnType<typeof fullFlow>>;

beforeAll(async () => {
  all = await fullFlow(ALL);
  statsOnly = await fullFlow(["stats:read"]);
});

async function auditRows(tool: string) {
  return prisma.$queryRaw<{ status: string; args: string | null; clientId: string; message: string | null }[]>`
    SELECT "status", "args", "clientId", "message" FROM "McpAudit" WHERE "tool" = ${tool} ORDER BY "id" DESC`;
}

describe("protokol MCP", () => {
  it("initialize + tools/list (pelny zakres)", async () => {
    const init = await mcp(all.access_token, "initialize", {
      protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "vitest", version: "1" },
    });
    expect(init.status).toBe(200);
    expect((init.body!.result as { serverInfo: { name: string } }).serverInfo.name).toBe("kalkmate-shop");
    const list = await mcp(all.access_token, "tools/list");
    const names = (list.body!.result as { tools: { name: string }[] }).tools.map((t) => t.name).sort();
    expect(names).toEqual([
      "create_banner", "create_blog_draft", "create_coupon", "create_newsletter_draft", "disable_coupon", "get_conversion_funnel",
      "get_sales_stats", "get_traffic_sources", "list_banners", "list_campaign_results", "list_coupons", "list_newsletter_drafts",
      "list_partners", "preview_newsletter", "request_newsletter_send", "send_newsletter_test", "update_banner",
      "update_newsletter_draft",
    ]);
  });

  it("GET (SSE) -> 405, obcy Origin -> 403", async () => {
    const { handleMcpRequest } = await import("@/lib/mcp/server");
    const get = await handleMcpRequest(new Request(`${BASE}/api/mcp`, { headers: { authorization: `Bearer ${all.access_token}` } }));
    expect(get.status).toBe(405);
    const evil = await handleMcpRequest(new Request(`${BASE}/api/mcp`, {
      method: "POST", headers: { origin: "https://evil.example", authorization: `Bearer ${all.access_token}`, "content-type": "application/json" },
      body: "{}",
    }));
    expect(evil.status).toBe(403);
  });
});

describe("zakresy per narzedzie", () => {
  it("token stats:read widzi tylko narzedzia statystyk", async () => {
    const list = await mcp(statsOnly.access_token, "tools/list");
    const names = (list.body!.result as { tools: { name: string }[] }).tools.map((t) => t.name).sort();
    expect(names).toEqual(["get_conversion_funnel", "get_sales_stats", "get_traffic_sources", "list_campaign_results"]);
  });

  it("wywolanie narzedzia bez zakresu -> 403 insufficient_scope + wpis 'denied' w dzienniku", async () => {
    for (const [tool, scope] of [["create_coupon", "coupons:write"], ["create_banner", "banners:write"], ["create_newsletter_draft", "campaigns:write"],
      ["create_blog_draft", "blog:write"], ["list_partners", "partners:read"]] as const) {
      const r = await mcp(statsOnly.access_token, "tools/call", { name: tool, arguments: {} });
      expect(r.status).toBe(403);
      const h = r.headers.get("www-authenticate")!;
      expect(h).toContain('error="insufficient_scope"');
      expect(h).toContain(scope);
      const rows = await auditRows(tool);
      expect(rows.some((x) => x.status === "denied" && x.clientId === statsOnly.clientId)).toBe(true);
    }
  });
});

describe("statystyki", () => {
  it("get_sales_stats liczy oplacone, pomija anulowane, zapisuje dziennik", async () => {
    await seedOrder({ amount: 49900, status: "paid", quantity: 2 });
    await seedOrder({ amount: 45900, status: "paid", currency: "eur", country: "DE" });
    await seedOrder({ amount: 99999, status: "paid", fulfillmentStatus: "cancelled" });
    await seedOrder({ amount: 11111, status: "pending" });
    await prisma.$executeRaw`UPDATE "Order" SET "paidAt" = "createdAt" WHERE "status" = 'paid'`;
    const r = await callTool(statsOnly.access_token, "get_sales_stats", { period: "7d" });
    expect(r.isError).toBe(false);
    const d = r.data as { current: { orders: number; units: number; byCurrency: Record<string, { revenue: number }> }; daily: unknown[] };
    expect(d.current.orders).toBe(2);
    expect(d.current.units).toBe(3);
    expect(d.current.byCurrency.pln.revenue).toBe(499);
    expect(d.current.byCurrency.eur.revenue).toBe(459);
    expect(Array.isArray(d.daily)).toBe(true);
    expect(r.text).toMatch(/^Sprzedaż /);
    const rows = await auditRows("get_sales_stats");
    expect(rows[0].status).toBe("ok");
    expect(JSON.parse(rows[0].args!)).toEqual({ period: "7d" });
  });

  it("pozostale narzedzia statystyk dzialaja na pustych danych", async () => {
    for (const [name, args] of [["get_conversion_funnel", { days: 30 }], ["get_traffic_sources", { days: 30 }], ["list_campaign_results", { days: 90 }]] as const) {
      const r = await callTool(statsOnly.access_token, name, args);
      const why = (await auditRows(name))[0]?.message;
      expect(r.isError, `${name}: ${r.text} / ${why}`).toBe(false);
    }
  });

  it("niepoprawne argumenty -> blad walidacji (bez wywolania handlera)", async () => {
    const r = await callTool(statsOnly.access_token, "get_conversion_funnel", { days: 12 });
    expect(r.isError).toBe(true);
  });
});

describe("kupony", () => {
  it("create_coupon: procent z waznoscia w dniach", async () => {
    const r = await callTool(all.access_token, "create_coupon", { code: "mikolajki10", type: "percent", value: 10, validDays: 3, maxUses: 50 });
    expect(r.isError, r.text).toBe(false);
    const rows = await prisma.$queryRaw<{ code: string; value: number; active: number; maxUses: number; expiresAt: string }[]>`
      SELECT code, value, active, maxUses, expiresAt FROM Coupon WHERE code = 'MIKOLAJKI10'`;
    expect(rows[0]).toMatchObject({ code: "MIKOLAJKI10", value: 10, active: 1, maxUses: 50 });
    expect(rows[0].expiresAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("limity bezpieczenstwa: za duzy rabat, duplikat, zly kod", async () => {
    expect((await callTool(all.access_token, "create_coupon", { code: "ALL90", type: "percent", value: 90 })).text).toMatch(/najwyżej 30%/);
    expect((await callTool(all.access_token, "create_coupon", { code: "KASA", type: "fixed", value: 500 })).isError).toBe(true);
    expect((await callTool(all.access_token, "create_coupon", { code: "MIKOLAJKI10", type: "percent", value: 5 })).text).toMatch(/już istnieje/);
    expect((await callTool(all.access_token, "create_coupon", { code: "ZŁY KOD!", type: "percent", value: 5 })).isError).toBe(true);
    const errors = await auditRows("create_coupon");
    expect(errors.filter((e) => e.status === "error").length).toBeGreaterThanOrEqual(3);
    expect(errors.some((e) => e.status === "error" && /już istnieje/.test(e.message ?? ""))).toBe(true);
  });

  it("list_coupons + disable_coupon", async () => {
    await seedCoupon({ code: "STARY5", value: 5 });
    const off = await callTool(all.access_token, "disable_coupon", { code: "stary5" });
    expect(off.isError).toBe(false);
    const list = await callTool(all.access_token, "list_coupons", { status: "all" });
    const coupons = (list.data as { coupons: { code: string; status: string }[] }).coupons;
    expect(coupons.find((c) => c.code === "STARY5")!.status).toBe("disabled");
    expect(coupons.find((c) => c.code === "MIKOLAJKI10")!.status).toBe("active");
  });
});

describe("banery", () => {
  it("create_banner tworzy NIEAKTYWNY szkic; aktywacja wymaga confirm", async () => {
    const draft = await callTool(all.access_token, "create_banner", { text: { pl: "Mikołajki −10% z kodem MIKOLAJKI10" }, couponCode: "MIKOLAJKI10", endsAtLocal: "2030-12-06 23:59" });
    expect(draft.isError, draft.text).toBe(false);
    const b = draft.data as { id: string; active: boolean; status: string };
    expect(b.active).toBe(false);
    expect(b.status).toBe("disabled");

    const noConfirm = await callTool(all.access_token, "create_banner", { text: { pl: "Od razu" }, activate: true });
    expect(noConfirm.isError).toBe(true);
    expect(noConfirm.text).toMatch(/confirm: true/);

    const upNo = await callTool(all.access_token, "update_banner", { id: b.id, active: true });
    expect(upNo.isError).toBe(true);
    const upYes = await callTool(all.access_token, "update_banner", { id: b.id, active: true, confirm: true });
    expect((upYes.data as { active: boolean }).active).toBe(true);

    const bad = await callTool(all.access_token, "create_banner", { text: { pl: "x" }, linkUrl: "javascript:alert(1)" });
    expect(bad.isError).toBe(true);
    const list = await callTool(all.access_token, "list_banners");
    expect((list.data as { banners: unknown[] }).banners.length).toBe(1);
  });
});

describe("newsletter: szkic -> test -> prosba o akceptacje (bez wysylki do klientow)", () => {
  it("caly przeplyw + akceptacja tylko w panelu", async () => {
    const mail = vi.mocked(sendMail);
    mail.mockClear();
    // Odbiorca ze zgoda.
    await prisma.$executeRawUnsafe(`INSERT INTO "User" ("id", "email", "name", "updatedAt") VALUES ('u-nl-1', 'rodzic@example.test', 'Anna', CURRENT_TIMESTAMP)`).catch(() => {});
    const { giveConsent } = await import("@/lib/newsletter");
    await giveConsent("rodzic@example.test", "panel", null);

    const created = await callTool(all.access_token, "create_newsletter_draft", {
      pl: { subject: "Mikołajki w KalkMate", title: "−10% na 3 dni", body: "Cześć {{imie}},\n\n**Kod MIKOLAJKI10** działa do niedzieli.", ctaText: "Kup teraz" },
      en: { subject: "St. Nicholas sale", body: "Code MIKOLAJKI10, 10% off." },
      ctaUrl: "https://kalkmate.pl/#kup",
    });
    expect(created.isError, created.text).toBe(false);
    const d = created.data as { id: string; status: string; recipients: { total: number }; audience: { consentOnly: boolean } };
    expect(d.status).toBe("draft");
    expect(d.audience.consentOnly).toBe(true);
    expect(d.recipients.total).toBeGreaterThanOrEqual(1);

    const prev = await callTool(all.access_token, "preview_newsletter", { id: d.id, lang: "pl" });
    expect((prev.data as { text: string }).text).toContain("MIKOLAJKI10");
    expect((prev.data as { text: string }).text).toContain("utm_campaign=");

    const test = await callTool(all.access_token, "send_newsletter_test", { id: d.id, langs: ["pl", "en"] });
    expect(test.isError, test.text).toBe(false);
    expect(mail).toHaveBeenCalledTimes(2);
    for (const call of mail.mock.calls) expect((call[0] as { to: string }).to).toBe("alerts@example.test"); // ADMIN_ALERT_EMAIL

    const req = await callTool(all.access_token, "request_newsletter_send", { id: d.id, note: "wyślij rano" });
    expect((req.data as { status: string }).status).toBe("awaiting_approval");
    expect(req.text).toMatch(/Nic nie zostało wysłane/);
    // Zadnej kampanii (wysylki) bez decyzji wlasciciela.
    const campaigns = await prisma.$queryRawUnsafe<unknown[]>(`SELECT 1 FROM "NewsletterCampaign"`).catch(() => []);
    expect(campaigns.length).toBe(0);
    expect(mail).toHaveBeenCalledTimes(2);

    // Panel: lista i odrzucenie (approve startowalby worker wysylki w tle).
    const ownerReq = (method = "GET", body?: unknown) => new NextRequest(`${BASE}/api/admin/mcp/newsletter-drafts/${d.id}`, {
      method, headers: { cookie: all.cookie, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const list = await (await draftsGET(new NextRequest(`${BASE}/api/admin/mcp/newsletter-drafts?status=awaiting_approval`, { headers: { cookie: all.cookie } }))).json();
    expect(list.drafts.map((x: { id: string }) => x.id)).toContain(d.id);
    const rej = await draftDecide(ownerReq("POST", { action: "reject" }), { params: Promise.resolve({ id: d.id }) });
    expect(rej.status).toBe(200);
    const after = await callTool(all.access_token, "list_newsletter_drafts", {});
    expect((after.data as { drafts: { id: string; status: string }[] }).drafts.find((x) => x.id === d.id)!.status).toBe("rejected");
  });
});

describe("blog i partnerzy", () => {
  it("create_blog_draft zawsze jako szkic", async () => {
    const r = await callTool(all.access_token, "create_blog_draft", {
      title: "Jak przygotować się do matury z matematyki w 30 dni", description: "Plan nauki na ostatni miesiąc.",
      content: "## Plan\n\n" + "Codziennie jedno zadanie z arkusza CKE. ".repeat(10), tags: ["matura", "matematyka"],
    });
    expect(r.isError, r.text).toBe(false);
    const rows = await prisma.$queryRaw<{ status: string; publishedAt: string | null }[]>`SELECT "status", "publishedAt" FROM "BlogPost" WHERE "id" = ${(r.data as { id: string }).id}`;
    expect(rows[0]).toEqual({ status: "draft", publishedAt: null });
  });

  it("list_partners maskuje e-maile", async () => {
    await ensureAffiliateTables();
    await prisma.$executeRawUnsafe(`INSERT INTO "User" ("id", "email", "name", "updatedAt") VALUES ('u-aff-1', 'jan.kowalski@gmail.com', 'Jan', CURRENT_TIMESTAMP)`);
    await prisma.$executeRaw`INSERT INTO "AffiliateCode" ("code", "userId", "active", "createdAt") VALUES ('JANEK', 'u-aff-1', 1, ${Date.now()})`;
    const r = await callTool(all.access_token, "list_partners", {});
    expect(r.isError, r.text).toBe(false);
    const p = (r.data as { partners: { code: string; email: string; tier: string }[] }).partners.find((x) => x.code === "JANEK")!;
    expect(p.email).toBe("ja***@g***.com");
    expect(p.tier).toBe("start");
    expect(r.text).not.toContain("kowalski");
  });
});
