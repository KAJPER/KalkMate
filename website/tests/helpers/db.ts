// Pomocnicy bazy testowej. Importowac DOPIERO w teście (po setupEnv.ts, które
// ustawia DATABASE_URL) — moduły aplikacji czytają env przy imporcie.
import { prisma } from "@/lib/db";
import { ensureCouponTable } from "@/lib/coupons";

export { prisma };

export interface CouponSeed {
  code: string;
  type?: "percent" | "fixed";
  value?: number;
  active?: number;
  maxUses?: number | null;
  usedCount?: number;
  expiresAt?: string | null;
}

export async function seedCoupon(c: CouponSeed): Promise<void> {
  await ensureCouponTable();
  await prisma.$executeRaw`
    INSERT INTO Coupon (id, code, type, value, active, maxUses, usedCount, expiresAt)
    VALUES (${`c_${c.code}`}, ${c.code}, ${c.type ?? "percent"}, ${c.value ?? 10}, ${c.active ?? 1},
            ${c.maxUses ?? null}, ${c.usedCount ?? 0}, ${c.expiresAt ?? null})`;
}

export async function couponRow(code: string): Promise<{ usedCount: number; maxUses: number | null } | undefined> {
  const rows = await prisma.$queryRaw<{ usedCount: number | bigint; maxUses: number | bigint | null }[]>`
    SELECT usedCount, maxUses FROM Coupon WHERE code = ${code}`;
  if (!rows[0]) return undefined;
  return { usedCount: Number(rows[0].usedCount), maxUses: rows[0].maxUses == null ? null : Number(rows[0].maxUses) };
}

let seq = 0;
export function uniq(prefix = "x"): string {
  return `${prefix}-${process.pid}-${Date.now().toString(36)}-${++seq}`;
}

export async function seedOrder(o: {
  id?: string;
  orderNumber?: string;
  status?: string;
  amount: number;
  currency?: string;
  p24SessionId?: string | null;
  stripePaymentIntentId?: string | null;
  createdAt?: Date;
  quantity?: number;
  email?: string;
  adminNotes?: string | null;
  fulfillmentStatus?: string;
  country?: string;
}) {
  const id = o.id ?? uniq("ord");
  await prisma.order.create({
    data: {
      id,
      orderNumber: o.orderNumber ?? `KM-TEST-${uniq("n")}`,
      status: o.status ?? "pending",
      customerName: "Jan Test",
      customerEmail: o.email ?? "jan@example.test",
      customerPhone: "123456789",
      amount: o.amount,
      currency: o.currency ?? "pln",
      p24SessionId: o.p24SessionId ?? null,
      stripePaymentIntentId: o.stripePaymentIntentId ?? null,
      paymentProvider: o.p24SessionId ? "p24" : "stripe",
      createdAt: o.createdAt ?? new Date(),
      updatedAt: new Date(),
      adminNotes: o.adminNotes ?? null,
      fulfillmentStatus: o.fulfillmentStatus ?? "unfulfilled",
      customerCountry: o.country ?? "PL",
    },
  });
  if (o.quantity && o.quantity !== 1) {
    await prisma.$executeRaw`UPDATE "Order" SET "quantity" = ${o.quantity} WHERE id = ${id}`;
  }
  return id;
}

export async function getOrder(id: string) {
  return prisma.order.findUnique({ where: { id } });
}

export async function orderCount(): Promise<number> {
  return prisma.order.count();
}
