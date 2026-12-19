// Punkt wejscia mailingu automatycznego. Kazdy plik flow w ./flows/ rejestruje
// sie przez registerFlow() przy imporcie — tu je wszystkie importujemy, zeby
// cron i panel widzialy komplet.
//
// DODAJAC NOWY FLOW: utworz src/lib/mailing/flows/<nazwa>.ts i dopisz import
// ponizej (jedna linia).

import { listFlows, isFlowEnabled, type FlowDef } from "./core";

import "./flows/_all";

export * from "./core";
export { createPersonalCoupon, personalCouponStats, ensureCouponEmailColumns } from "./coupon";

export interface FlowRunResult {
  flowId: string;
  sent?: number;
  skipped?: "disabled";
  error?: string;
}

/** Jeden przebieg wszystkich wlaczonych flow (cron co godzine). */
export async function runMailingFlows(): Promise<FlowRunResult[]> {
  const out: FlowRunResult[] = [];
  for (const f of listFlows() as FlowDef[]) {
    if (!f.run) continue;
    if (!(await isFlowEnabled(f.id))) {
      out.push({ flowId: f.id, skipped: "disabled" });
      continue;
    }
    try {
      out.push({ flowId: f.id, sent: await f.run() });
    } catch (e) {
      console.error(`[mailing] flow ${f.id} failed:`, e);
      out.push({ flowId: f.id, error: (e as Error).message });
    }
  }
  return out;
}
