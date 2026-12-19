// Przychod per flow mailingu: oplacone zamowienia, ktorych atrybucja
// (lib/attribution.ts, last-touch) ma utm_campaign = id flow. Maile flow maja
// linki z utm_source=email&utm_medium=flow&utm_campaign=<flowId>
// (lib/mailing/core.ts addFlowUtm), a classify() zapisuje kampanie malymi
// literami — porownujemy wiec bez rozrozniania wielkosci liter.
// Wspolne dla panelu (GET /api/admin/mailing) i narzedzia MCP mailing_flow_revenue.

import { paidOrdersWithAttribution } from "@/lib/attribution";

export interface FlowRevenueWindow {
  /** Liczba oplaconych zamowien (bez anulowanych). */
  orders: number;
  /** Suma kwot w groszach/centach, osobno per waluta (pln, eur…). */
  amount: Record<string, number>;
}

export interface FlowRevenue {
  flowId: string;
  d30: FlowRevenueWindow;
  d90: FlowRevenueWindow;
}

const DAY = 86_400_000;

function empty(): FlowRevenueWindow {
  return { orders: 0, amount: {} };
}

async function windowFor(days: number, now: number): Promise<Map<string, FlowRevenueWindow>> {
  const out = new Map<string, FlowRevenueWindow>();
  let rows: Awaited<ReturnType<typeof paidOrdersWithAttribution>> = [];
  try {
    rows = await paidOrdersWithAttribution(now - days * DAY);
  } catch (e) {
    console.error("[mailing revenue] attribution read failed:", e);
    return out;
  }
  for (const r of rows) {
    const campaign = (r.lastCampaign || "").trim().toLowerCase();
    if (!campaign) continue;
    const w = out.get(campaign) ?? empty();
    w.orders += 1;
    const cur = (r.currency || "pln").toLowerCase();
    w.amount[cur] = (w.amount[cur] ?? 0) + Number(r.amount || 0);
    out.set(campaign, w);
  }
  return out;
}

/** Przychod dla podanych flow (ostatnie 30 i 90 dni). Flow bez zamowien = zera. */
export async function flowRevenue(flowIds: string[], now = Date.now()): Promise<Record<string, FlowRevenue>> {
  const [w30, w90] = await Promise.all([windowFor(30, now), windowFor(90, now)]);
  const out: Record<string, FlowRevenue> = {};
  for (const id of flowIds) {
    const key = id.toLowerCase();
    out[id] = { flowId: id, d30: w30.get(key) ?? empty(), d90: w90.get(key) ?? empty() };
  }
  return out;
}
