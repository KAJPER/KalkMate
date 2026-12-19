import { prisma } from "@/lib/db";
import { randomBytes, randomUUID } from "crypto";
import { ensureCouponTable } from "@/lib/coupons";

// Osobiste kody rabatowe z flow (porzucony koszyk, exit-intent, polecenie,
// seria powitalna). Zawsze: jednorazowe (maxUses=1), z data waznosci,
// opcjonalnie przypiete do adresu e-mail (kolumna Coupon.email — kod dziala
// tylko dla zamowienia na ten adres; egzekwowane w lib/coupons.ts przy
// checkoucie).

let _colReady = false;
export async function ensureCouponEmailColumns(): Promise<void> {
  if (_colReady) return;
  await ensureCouponTable();
  const cols = await prisma.$queryRawUnsafe<{ name: string }[]>(`PRAGMA table_info("Coupon")`);
  const names = new Set(cols.map((c) => c.name));
  if (!names.has("email")) await prisma.$executeRawUnsafe(`ALTER TABLE "Coupon" ADD COLUMN "email" TEXT`);
  if (!names.has("source")) await prisma.$executeRawUnsafe(`ALTER TABLE "Coupon" ADD COLUMN "source" TEXT`);
  _colReady = true;
}

// Bez mylacych znakow (0/O, 1/I/L).
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
function randomSuffix(n: number): string {
  const bytes = randomBytes(n);
  let s = "";
  for (let i = 0; i < n; i++) s += ALPHABET[bytes[i] % ALPHABET.length];
  return s;
}

export interface PersonalCoupon {
  code: string;
  pct: number;
  expiresAt: string; // ISO (pelny timestamp)
}

/**
 * Tworzy jednorazowy kod procentowy.
 * @param email  null = kod nieprzypiety do adresu (np. kod polecajacy do przekazania)
 * @param days   waznosc w dniach (abandoned: max 4)
 */
export async function createPersonalCoupon(opts: {
  email: string | null;
  pct: number;
  days: number;
  prefix: string;     // np. "WROC", "WITAJ", "POLEC"
  source: string;     // flowId — do statystyk
  maxUses?: number;   // domyslnie 1
}): Promise<PersonalCoupon> {
  await ensureCouponEmailColumns();
  const pct = Math.max(1, Math.min(50, Math.round(opts.pct)));
  const expiresAt = new Date(Date.now() + opts.days * 86400_000).toISOString();
  const email = opts.email ? opts.email.trim().toLowerCase() : null;
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = `${opts.prefix.toUpperCase().replace(/[^A-Z0-9]/g, "")}-${randomSuffix(6)}`;
    const n = await prisma.$executeRaw`
      INSERT OR IGNORE INTO "Coupon" ("id", "code", "type", "value", "active", "maxUses", "usedCount", "expiresAt", "createdAt", "email", "source")
      VALUES (${randomUUID()}, ${code}, 'percent', ${pct}, 1, ${opts.maxUses ?? 1}, 0, ${expiresAt}, ${new Date().toISOString()}, ${email}, ${opts.source})`;
    if (Number(n) === 1) return { code, pct, expiresAt };
  }
  throw new Error("createPersonalCoupon: nie udalo sie wygenerowac unikalnego kodu");
}

/** Statystyki kodow z flow: wygenerowane / uzyte (per source). */
export async function personalCouponStats(): Promise<Record<string, { issued: number; used: number }>> {
  await ensureCouponEmailColumns();
  const rows = await prisma.$queryRaw<{ source: string; issued: number | bigint; used: number | bigint }[]>`
    SELECT "source", COUNT(*) AS issued, SUM(CASE WHEN "usedCount" > 0 THEN 1 ELSE 0 END) AS used
    FROM "Coupon" WHERE "source" IS NOT NULL GROUP BY "source"`;
  const out: Record<string, { issued: number; used: number }> = {};
  for (const r of rows) out[r.source] = { issued: Number(r.issued), used: Number(r.used ?? 0) };
  return out;
}
