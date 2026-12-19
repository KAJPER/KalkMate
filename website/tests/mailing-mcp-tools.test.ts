// Narzedzia MCP automatycznych maili (mailing:read / mailing:write), przychod
// per flow (utm_campaign = flowId) w GET /api/admin/mailing oraz poprawki
// i podglad szkicu newslettera MCP w panelu wlasciciela.
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

process.env.MCP_ENABLED = "1";
process.env.MCP_PUBLIC_URL = "http://localhost";

import { prisma, seedOrder } from "./helpers/db";
import { sendMail } from "@/lib/mailer";
import { registerFlow, isFlowEnabled, setFlowEnabled } from "@/lib/mailing";
import { saveOrderAttribution } from "@/lib/attribution";
import { createDraft, mcpAudience, requestApproval } from "@/lib/mcp/newsletterDrafts";
import { GET as mailingGET } from "@/app/api/admin/mailing/route";
import { GET as draftGET, POST as draftPOST } from "@/app/api/admin/mcp/newsletter-drafts/[id]/route";
import { BASE, callTool, fullFlow, mcp } from "./mcpFlow";

const FLOW = "vitest-mcp-flow";

registerFlow({
  id: FLOW,
  name: "Testowy flow MCP",
  description: "Tylko do testów",
  category: "marketing",
  defaultEnabled: false,
  run: async () => 0,
  preview: (locale) => ({
    subject: locale === "de" ? "Hallo aus dem Test" : "Cześć z testu",
    html: `<html><head><style>p{}</style></head><body><h1>Nagłówek</h1><p>Treść <b>maila</b> ${locale}</p><a href="https://kalkmate.pl/?utm_campaign=${FLOW}">Kup</a></body></html>`,
  }),
});

let reader: Awaited<ReturnType<typeof fullFlow>>;
let writer: Awaited<ReturnType<typeof fullFlow>>;
let statsOnly: Awaited<ReturnType<typeof fullFlow>>;

async function paidOrderWithCampaign(campaign: string, amount: number, currency = "pln", daysAgo = 1) {
  const id = await seedOrder({ amount, currency, status: "paid" });
  await prisma.order.update({ where: { id }, data: { paidAt: new Date(Date.now() - daysAgo * 86_400_000) } });
  await saveOrderAttribution(id, {
    first: { channel: "email", source: "email", medium: "flow", campaign },
    last: { channel: "email", source: "email", medium: "flow", campaign },
    method: "browser",
  });
  return id;
}

beforeAll(async () => {
  reader = await fullFlow(["mailing:read"]);
  writer = await fullFlow(["mailing:read", "mailing:write"]);
  statsOnly = await fullFlow(["stats:read"]);
  await paidOrderWithCampaign(FLOW, 19900);
  await paidOrderWithCampaign(FLOW, 5000, "eur", 60);
  await paidOrderWithCampaign("inna-kampania", 77700);
});

describe("zakresy mailing:*", () => {
  it("mailing:read widzi tylko narzedzia odczytu, mailing:write dochodzi przelacznik", async () => {
    const names = async (tok: string) =>
      ((await mcp(tok, "tools/list")).body!.result as { tools: { name: string }[] }).tools.map((t) => t.name).sort();
    expect(await names(reader.access_token)).toEqual(["mailing_flow_revenue", "mailing_list_flows", "mailing_preview_flow"]);
    expect(await names(writer.access_token)).toEqual(["mailing_flow_revenue", "mailing_list_flows", "mailing_preview_flow", "mailing_toggle_flow"]);
    expect(await names(statsOnly.access_token)).not.toContain("mailing_list_flows");
  });

  it("przelacznik bez zakresu zapisu -> 403 insufficient_scope", async () => {
    const r = await mcp(reader.access_token, "tools/call", { name: "mailing_toggle_flow", arguments: { flowId: FLOW, enabled: true, confirm: true } });
    expect(r.status).toBe(403);
    expect(r.headers.get("www-authenticate")).toContain("mailing:write");
    expect(await isFlowEnabled(FLOW)).toBe(false);
  });

  it("zaden tool mailingu nie wysyla maili", async () => {
    const all = (await mcp(writer.access_token, "tools/list")).body!.result as { tools: { name: string }[] };
    expect(all.tools.some((t) => /send|test/.test(t.name))).toBe(false);
  });
});

describe("narzedzia", () => {
  it("mailing_list_flows: stan, kategoria i przychod z utm_campaign", async () => {
    const r = await callTool(reader.access_token, "mailing_list_flows");
    expect(r.isError, r.text).toBe(false);
    const f = (r.data as { flows: { id: string; enabled: boolean; category: string; automatic: boolean; revenue30d: { orders: number; amount: Record<string, number> }; revenue90d: { orders: number; amount: Record<string, number> } }[] })
      .flows.find((x) => x.id === FLOW)!;
    expect(f).toBeTruthy();
    expect(f.enabled).toBe(false);
    expect(f.category).toBe("marketing");
    expect(f.automatic).toBe(true);
    expect(f.revenue30d).toMatchObject({ orders: 1, amount: { pln: 199 } });
    expect(f.revenue90d).toMatchObject({ orders: 2, amount: { pln: 199, eur: 50 } });
  });

  it("mailing_toggle_flow: wlaczenie wymaga confirm, wylaczenie nie", async () => {
    const mail = vi.mocked(sendMail);
    mail.mockClear();
    const noConfirm = await callTool(writer.access_token, "mailing_toggle_flow", { flowId: FLOW, enabled: true });
    expect(noConfirm.isError).toBe(true);
    expect(noConfirm.text).toMatch(/confirm: true/);
    expect(await isFlowEnabled(FLOW)).toBe(false);

    const on = await callTool(writer.access_token, "mailing_toggle_flow", { flowId: FLOW, enabled: true, confirm: true });
    expect(on.isError, on.text).toBe(false);
    expect(await isFlowEnabled(FLOW)).toBe(true);

    const off = await callTool(writer.access_token, "mailing_toggle_flow", { flowId: FLOW, enabled: false });
    expect(off.isError, off.text).toBe(false);
    expect(await isFlowEnabled(FLOW)).toBe(false);

    const unknown = await callTool(writer.access_token, "mailing_toggle_flow", { flowId: "nie-ma-takiego", enabled: false });
    expect(unknown.isError).toBe(true);
    expect(mail).not.toHaveBeenCalled();

    const audit = await prisma.$queryRaw<{ status: string }[]>`SELECT "status" FROM "McpAudit" WHERE "tool" = 'mailing_toggle_flow'`;
    expect(audit.length).toBeGreaterThanOrEqual(3);
  });

  it("mailing_preview_flow: temat + tekst bez HTML, w wybranym jezyku", async () => {
    const r = await callTool(reader.access_token, "mailing_preview_flow", { flowId: FLOW, locale: "de" });
    expect(r.isError, r.text).toBe(false);
    const d = r.data as { subject: string; text: string };
    expect(d.subject).toBe("Hallo aus dem Test");
    expect(d.text).toContain("Treść maila de");
    expect(d.text).not.toMatch(/<[a-z]/i);
    expect(d.text).toContain("https://kalkmate.pl/");
  });

  it("mailing_flow_revenue: pojedynczy flow i wszystkie", async () => {
    const one = await callTool(reader.access_token, "mailing_flow_revenue", { flowId: FLOW });
    expect(one.isError, one.text).toBe(false);
    const rows = (one.data as { flows: { id: string; d30: { orders: number }; d90: { orders: number } }[] }).flows;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: FLOW, d30: { orders: 1 }, d90: { orders: 2 } });
    const all = await callTool(reader.access_token, "mailing_flow_revenue", {});
    expect((all.data as { flows: { id: string }[] }).flows.some((f) => f.id === FLOW)).toBe(true);
  });
});

describe("panel: GET /api/admin/mailing", () => {
  it("zwraca revenue per flow", async () => {
    const res = await mailingGET(new NextRequest(`${BASE}/api/admin/mailing`, { headers: { cookie: reader.cookie } }));
    expect(res.status).toBe(200);
    const j = await res.json();
    const f = j.flows.find((x: { id: string }) => x.id === FLOW);
    expect(f.revenue.d30).toEqual({ orders: 1, amount: { pln: 19900 } });
    expect(f.revenue.d90.orders).toBe(2);
  });
});

describe("panel: szkic newslettera MCP — podglad i poprawki", () => {
  it("edit nie zmienia statusu, preview daje HTML, po zatwierdzeniu edycja zablokowana", async () => {
    const d = await createDraft({ subject: "Stary temat", title: "T", body: "Stara treść", ctaUrl: "https://kalkmate.pl/#kup", translations: { en: { subject: "Old", title: "", preheader: "", eyebrow: "", body: "Old body", ctaText: "" } } }, mcpAudience({}), null);
    await requestApproval(d.id, null);
    const req = (body: unknown) => new NextRequest(`${BASE}/api/admin/mcp/newsletter-drafts/${d.id}`, {
      method: "POST", headers: { cookie: reader.cookie, "content-type": "application/json" }, body: JSON.stringify(body),
    });
    const ctx = { params: Promise.resolve({ id: d.id }) };

    const bad = await draftPOST(req({ action: "edit", ctaUrl: "http://evil.example" }), ctx);
    expect(bad.status).toBe(400);

    const ed = await draftPOST(req({ action: "edit", subject: "Nowy temat", body: "Nowa **treść**", dropTranslations: true }), ctx);
    expect(ed.status).toBe(200);
    const ej = await ed.json();
    expect(ej.draft.status).toBe("awaiting_approval");
    expect(ej.draft.subject).toBe("Nowy temat");
    expect(ej.draft.content.title).toBe("T");
    expect(ej.draft.content.translations).toEqual({});

    const pv = await draftPOST(req({ action: "preview", lang: "pl" }), ctx);
    expect(pv.status).toBe(200);
    const pj = await pv.json();
    expect(pj.subject).toBe("Nowy temat");
    expect(pj.html).toContain("Nowa");
    expect(typeof pj.recipients.total).toBe("number");

    await prisma.$executeRaw`UPDATE "McpNewsletterDraft" SET "status" = 'approved' WHERE "id" = ${d.id}`;
    const locked = await draftPOST(req({ action: "edit", subject: "Za późno" }), ctx);
    expect(locked.status).toBe(409);
    const g = await (await draftGET(new NextRequest(`${BASE}/api/admin/mcp/newsletter-drafts/${d.id}`, { headers: { cookie: reader.cookie } }), ctx)).json();
    expect(g.draft.subject).toBe("Nowy temat");
  });
});

afterAll(async () => {
  await setFlowEnabled(FLOW, false);
});
