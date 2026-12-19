// Tekst bledu dla odpowiedzi API programu partnerskiego.

import type { FetchJsonResult } from "../../_lib/fetchJson";
import type { Dict } from "./dict";

export function apiErrorText(t: Dict, r: FetchJsonResult): string {
  const reason: unknown = r.data?.reason;
  // Object.hasOwn — zeby "constructor" itp. z odpowiedzi nie trafilo do slownika.
  if (typeof reason === "string" && Object.hasOwn(t.err, reason)) return t.err[reason as keyof Dict["err"]];
  if (r.status === 429) return t.errRate;
  if (r.status === 403) return t.errVerify;
  return t.errGeneric;
}
