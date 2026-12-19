// Automatyczne maile (lib/mailing): stan flow, statystyki, podglad, przychod
// (scope mailing:read) i wlaczanie/wylaczanie (mailing:write).
// MCP NIE wysyla zadnych maili do klientow — ani testow, ani recznych
// wysylek. Wlaczony flow wysyla sam z crona wg wlasnych regul (zgoda
// marketingowa, deduplikacja). Wlaczenie wymaga confirm: true (pytamy wlasciciela).

import { z } from "zod";
import { flowStats, getFlow, isFlowEnabled, listFlows, personalCouponStats, setFlowEnabled, type FlowDef } from "@/lib/mailing";
import { EMAIL_LOCALES, type EmailLocale } from "@/lib/email-templates/locale";
import { flowRevenue, type FlowRevenueWindow } from "../mailingRevenue";
import { fmtMoney, htmlToText } from "../format";
import { defineTool, ToolError, type McpTool } from "./types";

function requireFlow(id: string): FlowDef {
  const f = getFlow(id);
  if (!f) throw new ToolError(`Nie ma flow „${id}” (mailing_list_flows pokazuje dostępne).`);
  return f;
}

function revenueView(w: FlowRevenueWindow) {
  return {
    orders: w.orders,
    amount: Object.fromEntries(Object.entries(w.amount).map(([cur, cents]) => [cur, Math.round(cents) / 100])),
    text: Object.keys(w.amount).length ? Object.entries(w.amount).map(([cur, cents]) => fmtMoney(cents, cur)).join(" + ") : "0",
  };
}

const flowId = z.string().min(1).max(100).describe("Id flow z mailing_list_flows, np. 'abandoned-checkout'");

export const mailingTools: McpTool[] = [
  defineTool({
    name: "mailing_list_flows",
    title: "Automatyczne maile",
    description:
      "Lista automatycznych maili (flow): id, nazwa, opis, kategoria (transactional = serwisowe, marketing = tylko do osób ze zgodą), " +
      "czy działa automatycznie, czy jest włączony, liczba wysyłek (7/30 dni, łącznie, błędy 30 dni), kody rabatowe wydane/użyte " +
      "oraz przychód z zamówień przypisanych do maila (utm_campaign = id flow, 30/90 dni).",
    scope: "mailing:read",
    inputSchema: {},
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    async handler() {
      const defs = listFlows();
      const [stats, coupons, revenue] = await Promise.all([flowStats(), personalCouponStats(), flowRevenue(defs.map((f) => f.id))]);
      const flows = await Promise.all(defs.map(async (f) => {
        const s = stats[f.id];
        return {
          id: f.id, name: f.name, description: f.description, category: f.category, automatic: !!f.run,
          enabled: await isFlowEnabled(f.id),
          stats: { sent7d: s?.sent7d ?? 0, sent30d: s?.sent30d ?? 0, sentTotal: s?.sentTotal ?? 0, failed30d: s?.failed30d ?? 0, lastSentAt: s?.lastSentAt ?? null },
          coupons: coupons[f.id] ?? null,
          revenue30d: revenueView(revenue[f.id].d30),
          revenue90d: revenueView(revenue[f.id].d90),
        };
      }));
      const on = flows.filter((f) => f.enabled).length;
      return { summary: `${flows.length} automatycznych maili, włączonych: ${on}.`, data: { flows } };
    },
  }),
  defineTool({
    name: "mailing_toggle_flow",
    title: "Włącz/wyłącz automatyczny mail",
    description:
      "Włącza lub wyłącza automatyczny mail (flow). Wyłączenie działa od razu. Włączenie sprawia, że serwer zacznie SAM wysyłać ten mail " +
      "klientom (co godzinę, wg reguł flow; marketing tylko do osób ze zgodą) — dlatego wymaga confirm: true po wyraźnej zgodzie właściciela.",
    scope: "mailing:write",
    inputSchema: {
      flowId,
      enabled: z.boolean().describe("true = włącz, false = wyłącz"),
      confirm: z.boolean().optional().describe("Wymagane przy włączaniu: true dopiero po potwierdzeniu przez właściciela"),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    async handler({ flowId: id, enabled, confirm }) {
      const f = requireFlow(id);
      const was = await isFlowEnabled(f.id);
      if (enabled && !was && confirm !== true) {
        throw new ToolError(
          `Włączenie „${f.name}” uruchomi automatyczną wysyłkę do klientów (${f.category === "marketing" ? "marketing — tylko osoby ze zgodą" : "mail serwisowy"}). ` +
          "Zapytaj właściciela i wywołaj ponownie z confirm: true.",
        );
      }
      if (was !== enabled) await setFlowEnabled(f.id, enabled);
      const verb = enabled ? "włączony" : "wyłączony";
      return {
        summary: was === enabled ? `„${f.name}” był już ${verb} — bez zmian.` : `„${f.name}” ${verb}.`,
        data: { id: f.id, enabled, previous: was, category: f.category },
      };
    },
  }),
  defineTool({
    name: "mailing_preview_flow",
    title: "Podgląd automatycznego maila",
    description: "Temat i treść (tekst wyciągnięty z HTML, z linkami) automatycznego maila w wybranym języku, na przykładowych danych. Nic nie wysyła.",
    scope: "mailing:read",
    inputSchema: {
      flowId,
      locale: z.enum(EMAIL_LOCALES as unknown as [EmailLocale, ...EmailLocale[]]).default("pl").describe("Język maila: pl, en, de, cs, sk…"),
    },
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    async handler({ flowId: id, locale }) {
      const f = requireFlow(id);
      const p = await f.preview(locale as EmailLocale);
      return {
        summary: `Podgląd „${p.subject}” (${String(locale).toUpperCase()}).`,
        data: { id: f.id, locale, subject: p.subject, text: htmlToText(p.html).slice(0, 20_000) },
      };
    },
  }),
  defineTool({
    name: "mailing_flow_revenue",
    title: "Przychód z automatycznych maili",
    description:
      "Opłacone zamówienia (bez anulowanych) przypisane do automatycznego maila — ostatnie źródło wejścia (last-touch) ma utm_campaign = id flow. " +
      "Okna 30 i 90 dni, kwoty per waluta. Bez flowId = wszystkie flow.",
    scope: "mailing:read",
    inputSchema: { flowId: flowId.optional() },
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    async handler({ flowId: id }) {
      const defs = id ? [requireFlow(id)] : listFlows();
      const revenue = await flowRevenue(defs.map((f) => f.id));
      const rows = defs.map((f) => ({ id: f.id, name: f.name, d30: revenueView(revenue[f.id].d30), d90: revenueView(revenue[f.id].d90) }));
      const orders90 = rows.reduce((a, r) => a + r.d90.orders, 0);
      return {
        summary: id ? `„${defs[0].name}”: ${rows[0].d30.orders} zamówień / 30 dni (${rows[0].d30.text}), ${rows[0].d90.orders} / 90 dni (${rows[0].d90.text}).`
          : `${rows.length} flow, łącznie ${orders90} zamówień z maili w 90 dni.`,
        data: { attribution: "last-touch utm_campaign", flows: rows },
      };
    },
  }),
];
