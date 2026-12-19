// Rejestr narzedzi MCP. Nowe narzedzia (np. automatyzacje mailingu) dodaje
// sie jako kolejna tablica McpTool[] — serwer (lib/mcp/server.ts) sam je
// filtruje po zakresach tokena, waliduje i zapisuje w dzienniku.

import type { McpTool } from "./types";
import { statsTools } from "./stats";
import { couponTools } from "./coupons";
import { bannerTools } from "./banners";
import { newsletterTools } from "./newsletter";
import { blogTools } from "./blog";
import { partnerTools } from "./partners";
import { mailingTools } from "./mailing";

export const MCP_TOOLS: McpTool[] = [
  ...statsTools,
  ...couponTools,
  ...bannerTools,
  ...newsletterTools,
  ...blogTools,
  ...partnerTools,
  ...mailingTools,
];

const BY_NAME = new Map(MCP_TOOLS.map((t) => [t.name, t]));
if (BY_NAME.size !== MCP_TOOLS.length) throw new Error("MCP: zduplikowana nazwa narzędzia");

export function findTool(name: string): McpTool | undefined {
  return BY_NAME.get(name);
}
