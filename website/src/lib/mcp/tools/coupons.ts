// Kupony rabatowe (scope coupons:write; list_coupons tez pod tym zakresem —
// to dane potrzebne do tworzenia kodow, bez danych osobowych).
//
// Ta sama walidacja co POST /api/admin/coupons (kod A-Z0-9_-, unikalny, nie
// koliduje z kodem partnera) + limit wysokosci rabatu dla AI (config.ts).

import { randomUUID } from "crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { ensureCouponTable, getCoupon, getCouponStats, normalizeCode, type CouponRow } from "@/lib/coupons";
import { getAffiliateByCode } from "@/lib/affiliates";
import { couponLimits } from "../config";
import { money } from "../format";
import { defineTool, ToolError, type McpTool } from "./types";

function couponStatus(c: CouponRow, now = Date.now()): "active" | "disabled" | "expired" | "used_up" {
  if (!c.active) return "disabled";
  if (c.expiresAt) {
    const exp = new Date(c.expiresAt + (c.expiresAt.length <= 10 ? "T23:59:59" : ""));
    if (!isNaN(exp.getTime()) && now > exp.getTime()) return "expired";
  }
  if (c.maxUses != null && Number(c.usedCount) >= c.maxUses) return "used_up";
  return "active";
}

function couponView(c: CouponRow) {
  return {
    code: c.code,
    type: c.type,
    value: c.type === "percent" ? c.value : money(c.value),
    valueLabel: c.type === "percent" ? `-${c.value}%` : `-${money(c.value)} zł`,
    status: couponStatus(c),
    usedCount: Number(c.usedCount),
    maxUses: c.maxUses == null ? null : Number(c.maxUses),
    expiresAt: c.expiresAt,
    createdAt: c.createdAt,
  };
}

/** "YYYY-MM-DD" w czasie polskim za N dni (kupon wazny do konca tego dnia). */
function warsawDatePlus(days: number, now = Date.now()): string {
  const fmt = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit" });
  return fmt.format(new Date(now + days * 86_400_000));
}

export async function createCouponFromMcp(input: {
  code: string; type: "percent" | "fixed"; value: number; maxUses?: number | null; expiresAt?: string | null; validDays?: number | null;
}): Promise<CouponRow> {
  await ensureCouponTable();
  const code = normalizeCode(input.code);
  if (code.length < 3 || code.length > 32) throw new ToolError("Kod musi mieć 3–32 znaki.");
  if (!/^[A-Z0-9_-]+$/.test(code)) throw new ToolError("Kod: tylko A–Z, 0–9, - i _.");

  const { maxPercent, maxFixedPln } = couponLimits();
  let value: number;
  if (input.type === "percent") {
    value = Math.round(input.value);
    if (value < 1 || value > 100) throw new ToolError("Procent musi być 1–100.");
    if (value > maxPercent) throw new ToolError(`Przez konektor AI rabat może mieć najwyżej ${maxPercent}%. Większy utwórz ręcznie w panelu (Kupony).`);
  } else {
    if (input.value <= 0) throw new ToolError("Kwota musi być większa od 0.");
    if (input.value > maxFixedPln) throw new ToolError(`Przez konektor AI rabat kwotowy może mieć najwyżej ${maxFixedPln} zł. Większy utwórz ręcznie w panelu.`);
    value = Math.round(input.value * 100); // zl -> grosze
  }

  let expiresAt: string | null = null;
  if (input.validDays != null) {
    expiresAt = warsawDatePlus(Math.max(0, input.validDays - 1));
  } else if (input.expiresAt) {
    const s = input.expiresAt.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(new Date(s).getTime())) throw new ToolError("expiresAt: format RRRR-MM-DD.");
    if (s < warsawDatePlus(0)) throw new ToolError("expiresAt nie może być w przeszłości.");
    expiresAt = s;
  }

  if (await getCoupon(code)) throw new ToolError(`Kupon ${code} już istnieje.`);
  if (await getAffiliateByCode(code)) throw new ToolError(`${code} jest już kodem partnerskim — wybierz inny.`);

  const id = randomUUID();
  await prisma.$executeRaw`
    INSERT INTO Coupon (id, code, type, value, active, maxUses, usedCount, expiresAt)
    VALUES (${id}, ${code}, ${input.type}, ${value}, 1, ${input.maxUses ?? null}, 0, ${expiresAt})`;
  return (await getCoupon(code))!;
}

export const couponTools: McpTool[] = [
  defineTool({
    name: "list_coupons",
    title: "Lista kuponów",
    description:
      "Lista kuponów rabatowych sklepu z ich statusem (active/disabled/expired/used_up), wartością, limitem i liczbą użyć oraz wynikami (opłacone zamówienia, przychód, udzielony rabat). Użyj przed create_coupon, żeby nie dublować kodów i dobrać nazwę.",
    scope: "coupons:write",
    inputSchema: {
      status: z.enum(["all", "active", "inactive"]).default("all").describe("all | active (tylko działające) | inactive (wyłączone/wygasłe/zużyte)"),
      limit: z.number().int().min(1).max(200).default(50),
    },
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    async handler({ status, limit }) {
      await ensureCouponTable();
      const rows = await prisma.$queryRaw<CouponRow[]>`
        SELECT id, code, type, value, active, maxUses, usedCount, expiresAt, createdAt FROM Coupon ORDER BY createdAt DESC`;
      const stats = await getCouponStats().catch(() => ({} as Awaited<ReturnType<typeof getCouponStats>>));
      const list = rows.map(couponView)
        .filter((c) => status === "all" || (status === "active" ? c.status === "active" : c.status !== "active"))
        .slice(0, limit)
        .map((c) => {
          const s = stats[c.code];
          return { ...c, paidOrders: s?.paidOrders ?? 0, revenuePln: money(s?.byCurrency.pln?.revenueCents ?? 0), discountPln: money(s?.byCurrency.pln?.discountCents ?? 0) };
        });
      const active = list.filter((c) => c.status === "active").length;
      return { summary: `${list.length} kuponów (aktywnych: ${active}).`, data: { coupons: list, limits: couponLimits() } };
    },
  }),
  defineTool({
    name: "create_coupon",
    title: "Utwórz kupon",
    description:
      "Tworzy AKTYWNY kupon rabatowy działający od razu w koszyku. type=percent: value to procent (1–" +
      "limit z konfiguracji, domyślnie 30); type=fixed: value to kwota w złotych (tylko zamówienia w PLN, domyślny limit 100 zł). " +
      "Ważność: validDays (np. 3 = dziś + 2 kolejne dni, do 23:59 czasu polskiego) ALBO expiresAt (RRRR-MM-DD). Bez daty = bezterminowo — unikaj tego dla promocji. " +
      "maxUses ogranicza łączną liczbę opłaconych zamówień z kodem (brak = bez limitu). Kupony nie są przypisane do konkretnego e-maila (sklep tego nie obsługuje). " +
      "Kod: 3–32 znaki A–Z, 0–9, -, _ (np. MIKOLAJKI10). Przed utworzeniem pokaż właścicielowi propozycję.",
    scope: "coupons:write",
    inputSchema: {
      code: z.string().min(3).max(32).describe("Kod kuponu, np. MIKOLAJKI10 (wielkość liter bez znaczenia)"),
      type: z.enum(["percent", "fixed"]).describe("percent = rabat %, fixed = rabat kwotowy w zł"),
      value: z.number().positive().describe("Procent (percent) albo kwota w zł (fixed)"),
      maxUses: z.number().int().min(1).max(100_000).optional().describe("Limit użyć (opcjonalnie)"),
      validDays: z.number().int().min(1).max(366).optional().describe("Ważny przez tyle dni licząc od dziś (włącznie)"),
      expiresAt: z.string().optional().describe("Ostatni dzień ważności RRRR-MM-DD (zamiast validDays)"),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    async handler(args) {
      const c = couponView(await createCouponFromMcp(args));
      return {
        summary: `Utworzono kupon ${c.code} (${c.valueLabel}${c.expiresAt ? `, ważny do ${c.expiresAt}` : ", bezterminowy"}${c.maxUses ? `, limit ${c.maxUses}` : ""}).`,
        data: c,
      };
    },
  }),
  defineTool({
    name: "disable_coupon",
    title: "Wyłącz kupon",
    description: "Wyłącza kupon (przestaje działać w koszyku; historia i statystyki zostają). Ponowne włączenie tylko w panelu admina.",
    scope: "coupons:write",
    inputSchema: { code: z.string().min(1).max(40).describe("Kod kuponu do wyłączenia") },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    async handler({ code }) {
      const c = await getCoupon(code);
      if (!c) throw new ToolError(`Nie ma kuponu ${normalizeCode(code)}.`);
      await prisma.$executeRaw`UPDATE Coupon SET active = 0 WHERE id = ${c.id}`;
      return { summary: `Kupon ${c.code} wyłączony.`, data: couponView({ ...c, active: 0 }) };
    },
  }),
];
