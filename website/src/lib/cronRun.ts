import { createHash, timingSafeEqual } from "crypto";

// Wspolne dla crona godzinowego (/api/cron/tracking) i sledzenia przesylek co
// 15 min (/api/cron/shipments): autoryzacja naglowkiem x-cron-secret i JEDEN
// zamek na oba — rownolegle sprawdzenie tego samego zamowienia mogloby wyslac
// klientowi dwa takie same maile.

/** Fail-secure: brak CRON_SECRET = brak dostepu. Porownanie w stalym czasie. */
export function cronSecretMatches(given: string | null): boolean {
  const secret = process.env.CRON_SECRET || "";
  if (!secret || !given) return false;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(secret).digest();
  return timingSafeEqual(a, b);
}

// Zabezpieczenie przed "wiecznym" zamkiem: po LOCK_MAX_MS uznajemy go za porzucony.
const LOCK_MAX_MS = 30 * 60_000;
// globalThis, nie zmienna modulu: Next moze wczytac modul osobno dla kazdej trasy.
const store = globalThis as unknown as { __kalkCronLock?: { since: number } | null };

/** Zwraca funkcje zwalniajaca zamek albo { busySince }, gdy inny cron jeszcze trwa. */
export function acquireCronLock(name: string): { release: () => void } | { busySince: string } {
  const held = store.__kalkCronLock;
  if (held && Date.now() - held.since < LOCK_MAX_MS) return { busySince: new Date(held.since).toISOString() };
  if (held) console.warn(`[${name}] zamek z ${new Date(held.since).toISOString()} wyglada na porzucony — uruchamiam mimo to`);
  const mine = { since: Date.now() };
  store.__kalkCronLock = mine;
  return { release: () => { if (store.__kalkCronLock === mine) store.__kalkCronLock = null; } };
}
