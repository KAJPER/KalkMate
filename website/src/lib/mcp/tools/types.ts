// Kontrakt narzedzia MCP. Nowe narzedzie = nowy obiekt McpTool w jednym z
// plikow tools/*.ts + dopisanie tablicy w tools/registry.ts. Serwer sam:
//   - pokazuje je tylko tokenom z odpowiednim zakresem (scope),
//   - waliduje argumenty (zod),
//   - zapisuje kazde wywolanie w dzienniku (McpAudit),
//   - zamienia wynik na odpowiedz MCP (krotkie podsumowanie PL + JSON).

import type { z } from "zod";
import type { McpScope } from "../scopes";
import type { AccessContext } from "../oauth";

export type ToolShape = Record<string, z.ZodType>;

export interface ToolResult {
  /** Krotkie podsumowanie po polsku (pierwsza linia odpowiedzi). */
  summary: string;
  /** Dane strukturalne (JSON) — zwiezle, bez danych osobowych. */
  data?: unknown;
}

/** Blad "biznesowy" (zla wartosc, limit) — trafia do Claude jako isError z komunikatem. */
export class ToolError extends Error {}

export interface McpTool<S extends ToolShape = ToolShape> {
  name: string;
  title: string;
  description: string;
  scope: McpScope;
  inputSchema: S;
  /** readOnlyHint itp. — pomagaja klientowi zdecydowac o potwierdzeniach. */
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint?: boolean };
  handler: (args: z.infer<z.ZodObject<S>>, ctx: AccessContext) => Promise<ToolResult>;
}

/**
 * Pomocnik typujacy: inferencja typu argumentow handlera z inputSchema, a na
 * zewnatrz typ wymazany (rejestr trzyma rozne ksztalty w jednej tablicy;
 * argumenty i tak waliduje SDK wg inputSchema przed wywolaniem handlera).
 */
export function defineTool<S extends ToolShape>(t: McpTool<S>): McpTool {
  return t as unknown as McpTool;
}
