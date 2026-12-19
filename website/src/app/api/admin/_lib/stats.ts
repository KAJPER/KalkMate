// Wspolne narzedzia paneli statystyk admina (analytics, analytics/visits,
// openrouter-stats, gemini-stats). Folder "_lib" = prywatny w App Router
// (nie jest trasa API).
//
// Dni i godziny liczymy w strefie Europe/Warsaw — wczesniej toISOString()
// (UTC) przesuwal zamowienia/wizyty z 00:00-02:00 na poprzedni dzien.

const TZ = "Europe/Warsaw";

const DAY_FMT = new Intl.DateTimeFormat("sv-SE", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const PARTS_FMT = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

const toDate = (d: Date | number) => (typeof d === "number" ? new Date(d) : d);

/** "YYYY-MM-DD" dnia w Warszawie. */
export function warsawDay(d: Date | number): string {
  return DAY_FMT.format(toDate(d));
}

function warsawParts(d: Date | number) {
  const parts = PARTS_FMT.formatToParts(toDate(d));
  const get = (t: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return { y: get("year"), m: get("month"), d: get("day"), h: get("hour") % 24, min: get("minute"), s: get("second") };
}

/** Godzina 0-23 w Warszawie. */
export function warsawHour(d: Date | number): number {
  return warsawParts(d).h;
}

// Przesuniecie Warszawy wzgledem UTC w danej chwili (ms, +1h / +2h).
export function warsawOffsetMs(ms: number): number {
  const p = warsawParts(ms);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s) - Math.floor(ms / 1000) * 1000;
}

/** Poczatek (00:00 czasu warszawskiego) dnia "YYYY-MM-DD" jako timestamp ms. */
export function warsawDayStartMs(dayKey: string): number {
  const [y, m, d] = dayKey.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d);
  return guess - warsawOffsetMs(guess);
}

// === Dzien warszawski liczony w SQL ===
// Grupowanie po dniu w bazie (zamiast ciagniecia kazdego wiersza albo grup
// godzinowych do JS). SQLite nie zna stref czasowych, wiec przesuniecie
// Warszawy (+1h/+2h) podajemy jako CASE po momentach zmiany czasu w zakresie
// [fromMs, toMs]. Zmiana czasu w Europie zawsze nastepuje o pelnej godzinie
// UTC (01:00), wiec szukanie z dokladnoscia do godziny jest dokladne.
// Wynik wyrazenia = liczba dni od epoki dla daty lokalnej; klucz "YYYY-MM-DD"
// daje warsawDayKeyFromNumber() — identyczny z warsawDay(ms) (test:
// tests/perf-aggregation.test.ts).
const HOUR_MS = 3_600_000;

/** Segmenty [do (wylacznie), przesuniecie] stalego offsetu Warszawy w zakresie. */
export function warsawOffsetSegments(fromMs: number, toMs: number): { untilMs: number; offsetMs: number }[] {
  const start = Math.floor(fromMs / HOUR_MS) * HOUR_MS;
  const segs: { untilMs: number; offsetMs: number }[] = [];
  let cur = warsawOffsetMs(start);
  let t = start;
  while (t < toMs) {
    const next = Math.min(t + 24 * HOUR_MS, Math.ceil(toMs / HOUR_MS) * HOUR_MS);
    const off = warsawOffsetMs(next);
    if (off !== cur) {
      // Zmiana gdzies w (t, next] — szukamy pierwszej godziny z nowym offsetem.
      let h = t + HOUR_MS;
      while (h <= next && warsawOffsetMs(h) === cur) h += HOUR_MS;
      segs.push({ untilMs: h, offsetMs: cur });
      cur = warsawOffsetMs(h);
      t = h;
      continue;
    }
    t = next;
  }
  segs.push({ untilMs: Number.POSITIVE_INFINITY, offsetMs: cur });
  return segs;
}

/**
 * Wyrazenie SQL (tekst — tylko liczby wyliczone tutaj, zadnych danych od
 * uzytkownika) zwracajace numer dnia warszawskiego dla kolumny ms (INTEGER).
 * Poprawne dla wartosci w [fromMs, toMs]; uzywac z Prisma.raw().
 */
export function warsawDayNumberSql(colExpr: string, fromMs: number, toMs: number): string {
  const segs = warsawOffsetSegments(fromMs, toMs);
  const off =
    segs.length === 1
      ? String(segs[0].offsetMs)
      : `CASE ${segs
          .slice(0, -1)
          .map((s) => `WHEN ${colExpr} < ${s.untilMs} THEN ${s.offsetMs}`)
          .join(" ")} ELSE ${segs[segs.length - 1].offsetMs} END`;
  return `((${colExpr} + ${off}) / 86400000)`;
}

/** Klucz "YYYY-MM-DD" z numeru dnia zwroconego przez warsawDayNumberSql. */
export function warsawDayKeyFromNumber(n: number | bigint): string {
  return new Date(Number(n) * 86_400_000).toISOString().slice(0, 10);
}

/** n ostatnich dni (klucze "YYYY-MM-DD", od najstarszego, ostatni = dzis w Warszawie). Arytmetyka kalendarzowa — bez problemow ze zmiana czasu. */
export function lastWarsawDays(n: number, now: number = Date.now()): string[] {
  const [y, m, d] = warsawDay(now).split("-").map(Number);
  const base = Date.UTC(y, m - 1, d);
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(new Date(base - i * 86_400_000).toISOString().slice(0, 10));
  return out;
}

// === Cache wynikow (60 s) ===
// Panele odpytuja te endpointy co kilka-kilkanascie sekund, a kazde wywolanie
// mielilo cale tabele. Trzymamy obietnice (rownolegle zadania dziela jedno
// liczenie); blad nie zostaje w cache. Na globalThis — wspolne dla bundli.
type Entry = { at: number; value: Promise<unknown> };
const store = ((globalThis as unknown as { __kmAdminStatsCache?: Map<string, Entry> }).__kmAdminStatsCache ??= new Map<string, Entry>());

export const STATS_CACHE_MS = 60_000;

export function cachedStats<T>(key: string, fn: () => Promise<T>, ttlMs: number = STATS_CACHE_MS): Promise<T> {
  const now = Date.now();
  const hit = store.get(key);
  if (hit && now - hit.at < ttlMs) return hit.value as Promise<T>;
  // Sprzatanie starych kluczy (np. rozne ?days=), zeby mapa nie rosla bez konca.
  if (store.size > 200) {
    for (const [k, v] of store) if (now - v.at >= ttlMs) store.delete(k);
  }
  const value = fn();
  store.set(key, { at: now, value });
  value.catch(() => {
    if (store.get(key)?.value === value) store.delete(key);
  });
  return value;
}
