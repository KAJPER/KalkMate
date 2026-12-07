import { NextResponse } from "next/server";
import { PocztaError } from "@/lib/pocztamaster";

// Wspolne dla /api/admin/mailbox/pocztamaster/** (uprawnienie: sekcja "mailbox",
// patrz lib/admin-permissions.ts — prefiks /api/admin/mailbox).

export function parseTarget(body: Record<string, unknown>): { uid: number; key: string } | null {
  const uid = typeof body.uid === "number" ? body.uid : parseInt(String(body.uid ?? ""), 10);
  const key = typeof body.key === "string" ? body.key.trim() : "";
  if (!Number.isFinite(uid) || uid <= 0 || !key || key.length > 500) return null;
  return { uid, key };
}

export function errorResponse(tag: string, e: unknown) {
  if (e instanceof PocztaError) return NextResponse.json({ ok: false, error: e.message }, { status: e.status });
  console.error(`[api/admin/mailbox/pocztamaster${tag}]`, e);
  return NextResponse.json({ ok: false, error: (e as Error).message || "Błąd serwera" }, { status: 502 });
}
