// Program partnerski (scope partners:read) — kody, sprzedaz, saldo, poziom.
// E-maile partnerow wylacznie zamaskowane (bez eksportu danych osobowych).

import { z } from "zod";
import { listAffiliates, tierForUnits } from "@/lib/affiliates";
import { maskEmail, money } from "../format";
import { defineTool, type McpTool } from "./types";

export const partnerTools: McpTool[] = [
  defineTool({
    name: "list_partners",
    title: "Partnerzy",
    description:
      "Lista partnerów programu poleceń (najlepsi pierwsi): kod, zamaskowany e-mail, sprzedane sztuki, poziom prowizji (start/bronze/silver/gold/diamond), zarobione i wypłacone prowizje oraz saldo w zł. Przydatne do planowania akcji dla polecających.",
    scope: "partners:read",
    inputSchema: {
      limit: z.number().int().min(1).max(200).default(20),
      activeOnly: z.boolean().default(false).describe("Tylko aktywne kody"),
    },
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    async handler({ limit, activeOnly }) {
      const rows = (await listAffiliates(500)).filter((r) => !activeOnly || r.active === 1).slice(0, limit);
      const partners = rows.map((r) => {
        const tier = tierForUnits(r.units);
        return {
          code: r.code, email: maskEmail(r.email), active: r.active === 1, unitsSold: r.units, tier: tier.key, commissionPct: tier.pct,
          earnedPln: money(r.earnedCents), paidOutPln: money(r.paidOutCents), balancePln: money(r.earnedCents - r.paidOutCents),
          since: new Date(r.createdAt).toISOString().slice(0, 10),
        };
      });
      const units = partners.reduce((s, p) => s + p.unitsSold, 0);
      return { summary: `${partners.length} partnerów, łącznie ${units} sprzedanych sztuk z poleceń.`, data: { partners } };
    },
  }),
];
