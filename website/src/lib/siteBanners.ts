// Banery promocyjne na gorze strony ("Święta −10%", "Wysyłka gratis do 20.12").
// Zarzadzane z aplikacji admina (strona "Sklep" -> /api/admin/banners),
// renderowane na serwerze w root layoucie (components/SiteBanners.tsx) tylko
// na stronach publicznych (nie /admin, /panel).
//
// Tabela "SiteBanner" tworzona surowym SQL (jak "FunnelEvent" w lib/funnel.ts)
// — produkcyjnej bazy nie ruszamy przez prisma migrate. Czasy = BIGINT (ms).
//
// Bezpieczenstwo tresci: tekst to ZWYKLY TEKST (React go escapuje, bez HTML),
// link tylko https:// albo wzgledna sciezka /..., kolory tylko z palety ponizej
// (zadnego dowolnego CSS). Odrzucenie banera pamieta przegladarka
// (localStorage, klucz id+wersja) — bez cookies.
//
// Cache: lista aktywnych banerow w pamieci procesu (BANNER_CACHE_MS ~60 s,
// globalThis), zapis z panelu uniewaznia go od razu.

import { randomUUID } from "crypto";
import { prisma } from "@/lib/db";
import { type Locale } from "@/lib/i18n";

export const BANNER_TONES = ["brand", "info", "success", "warning", "danger"] as const;
export type BannerTone = (typeof BANNER_TONES)[number];

// Bezpieczna paleta (klucz -> kolor). Ta sama lista w aplikacji admina
// (crates/pages-shop) do podgladu paska.
export const BANNER_PALETTE: Record<string, string> = {
  lime: "#D8FF3D",
  ink: "#0B0B0B",
  cream: "#F2EDE3",
  white: "#FFFFFF",
  blue: "#2563EB",
  green: "#16A34A",
  amber: "#F59E0B",
  red: "#DC2626",
  purple: "#7C3AED",
  pink: "#DB2777",
};

// Ton = gotowa para tlo/tekst (spojna z wygladem strony).
export const TONE_COLORS: Record<BannerTone, { bg: string; fg: string }> = {
  brand: { bg: "#D8FF3D", fg: "#0B0B0B" },
  info: { bg: "#2563EB", fg: "#FFFFFF" },
  success: { bg: "#16A34A", fg: "#FFFFFF" },
  warning: { bg: "#F59E0B", fg: "#0B0B0B" },
  danger: { bg: "#DC2626", fg: "#FFFFFF" },
};

export const BANNER_TEXT_LOCALES = ["pl", "en", "de"] as const;
export type BannerTextLocale = (typeof BANNER_TEXT_LOCALES)[number];
export type BannerText = { pl: string; en?: string; de?: string };

export const BANNER_PAGES = ["all", "home"] as const;
export type BannerPages = (typeof BANNER_PAGES)[number];

export const MAX_TEXT = 200;
export const MAX_LABEL = 60;
export const MAX_URL = 500;
export const MAX_BANNERS = 50;
/** Najwyzej tyle banerow naraz na stronie (wg priorytetu). */
export const MAX_LIVE_ON_PAGE = 3;

export interface SiteBanner {
  id: string;
  text: BannerText;
  linkUrl: string;          // "" = bez linku
  linkLabel: { pl?: string; en?: string; de?: string };
  tone: BannerTone;
  bg: string;               // klucz BANNER_PALETTE albo "" (= z tonu)
  fg: string;
  startsAt: number | null;  // ms; null = od zaraz
  endsAt: number | null;    // ms (wylacznie); null = bez konca
  active: boolean;
  priority: number;
  dismissible: boolean;
  couponCode: string;
  pages: BannerPages;
  version: number;
  createdAt: number;
  updatedAt: number;
}

export type BannerStatus = "live" | "scheduled" | "expired" | "disabled";

export function bannerStatus(b: Pick<SiteBanner, "active" | "startsAt" | "endsAt">, now = Date.now()): BannerStatus {
  if (!b.active) return "disabled";
  if (b.endsAt != null && now >= b.endsAt) return "expired";
  if (b.startsAt != null && now < b.startsAt) return "scheduled";
  return "live";
}

// --- Czas warszawski ---------------------------------------------------------

const WARSAW_PARTS = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

function warsawWall(ms: number): { y: number; mo: number; d: number; h: number; mi: number; s: number } {
  const p: Record<string, string> = {};
  for (const part of WARSAW_PARTS.formatToParts(new Date(ms))) p[part.type] = part.value;
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second };
}

/** Przesuniecie Warszawy wzgledem UTC w danej chwili (ms): +1h zima, +2h lato. */
function warsawOffsetMs(ms: number): number {
  const w = warsawWall(ms);
  return Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi, w.s) - Math.floor(ms / 1000) * 1000;
}

/** "2026-12-20 23:59" / "2026-12-20T23:59" (czas warszawski) -> ms UTC; zly format = null. */
export function warsawLocalToMs(s: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  let ms = wall - warsawOffsetMs(wall);
  ms = wall - warsawOffsetMs(ms); // poprawka przy zmianie czasu
  const back = warsawWall(ms);
  if (back.y !== y || back.mo !== mo || back.d !== d) return null; // np. 31.02
  return ms;
}

/** ms -> "2026-12-20 23:59" (czas warszawski). */
export function msToWarsawLocal(ms: number): string {
  const w = warsawWall(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${w.y}-${p(w.mo)}-${p(w.d)} ${p(w.h)}:${p(w.mi)}`;
}

// --- Walidacja -------------------------------------------------------------

/** Link: https://… (bez spacji) albo wzgledna sciezka /… (nie //…). "" = brak. */
export function normalizeBannerLink(raw: unknown): { ok: true; url: string } | { ok: false; error: string } {
  if (raw == null) return { ok: true, url: "" };
  if (typeof raw !== "string") return { ok: false, error: "Link musi być tekstem." };
  const url = raw.trim();
  if (!url) return { ok: true, url: "" };
  if (url.length > MAX_URL) return { ok: false, error: `Link może mieć najwyżej ${MAX_URL} znaków.` };
  // eslint-disable-next-line no-control-regex
  if (/[\s\\<>"'\u0000-\u001f]/.test(url)) return { ok: false, error: "Link zawiera niedozwolone znaki." };
  if (url.startsWith("/")) {
    if (url.startsWith("//")) return { ok: false, error: "Link względny musi zaczynać się od jednego „/”." };
    return { ok: true, url };
  }
  if (!/^https:\/\//i.test(url)) return { ok: false, error: "Link musi zaczynać się od https:// albo / (ścieżka na stronie)." };
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || !u.hostname) throw new Error("x");
    if (u.username || u.password) return { ok: false, error: "Link nie może zawierać loginu/hasła." };
    return { ok: true, url: u.toString() };
  } catch {
    return { ok: false, error: "Nieprawidłowy adres https://." };
  }
}

/** Zwykly tekst w jednej linii: bez znakow sterujacych, biale znaki scalone. */
function cleanText(v: unknown, max: number, field: string): { ok: true; value: string } | { ok: false; error: string } {
  if (v == null) return { ok: true, value: "" };
  if (typeof v !== "string") return { ok: false, error: `${field}: musi być tekstem.` };
  // eslint-disable-next-line no-control-regex
  const value = v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (value.length > max) return { ok: false, error: `${field}: najwyżej ${max} znaków.` };
  return { ok: true, value };
}

function parseTime(v: unknown, field: string): { ok: true; value: number | null } | { ok: false; error: string } {
  if (v == null || v === "") return { ok: true, value: null };
  if (typeof v === "number") {
    if (!Number.isFinite(v) || v < Date.UTC(2020, 0, 1) || v > Date.UTC(2100, 0, 1)) return { ok: false, error: `${field}: nieprawidłowa data.` };
    return { ok: true, value: Math.floor(v) };
  }
  if (typeof v === "string") {
    const ms = warsawLocalToMs(v);
    if (ms === null) return { ok: false, error: `${field}: format RRRR-MM-DD GG:MM (czas polski).` };
    return { ok: true, value: ms };
  }
  return { ok: false, error: `${field}: nieprawidłowa data.` };
}

export type BannerInput = Omit<SiteBanner, "id" | "version" | "createdAt" | "updatedAt">;

/**
 * Walidacja danych z panelu. `base` = istniejacy baner (PATCH: brakujace pola
 * zostaja). Daty: ms albo "RRRR-MM-DD GG:MM" (czas polski) w startsAt/endsAt
 * lub startsAtLocal/endsAtLocal.
 */
export function validateBannerInput(
  body: Record<string, unknown>,
  base?: BannerInput,
): { ok: true; value: BannerInput } | { ok: false; error: string } {
  const has = (k: string) => Object.prototype.hasOwnProperty.call(body, k);

  // Tekst
  let text: BannerText = base?.text ?? { pl: "" };
  if (has("text")) {
    const t = body.text;
    if (!t || typeof t !== "object" || Array.isArray(t)) return { ok: false, error: "text: oczekiwano obiektu {pl, en, de}." };
    const next: BannerText = { pl: "" };
    for (const l of BANNER_TEXT_LOCALES) {
      const r = cleanText((t as Record<string, unknown>)[l], MAX_TEXT, `Tekst (${l.toUpperCase()})`);
      if (!r.ok) return r;
      if (r.value) next[l] = r.value;
    }
    text = next;
  }
  if (!text.pl) return { ok: false, error: "Tekst po polsku jest wymagany." };

  // Link
  let linkUrl = base?.linkUrl ?? "";
  if (has("linkUrl")) {
    const r = normalizeBannerLink(body.linkUrl);
    if (!r.ok) return r;
    linkUrl = r.url;
  }
  let linkLabel = base?.linkLabel ?? {};
  if (has("linkLabel")) {
    const t = body.linkLabel;
    const next: SiteBanner["linkLabel"] = {};
    if (t != null) {
      if (typeof t !== "object" || Array.isArray(t)) return { ok: false, error: "linkLabel: oczekiwano obiektu {pl, en, de}." };
      for (const l of BANNER_TEXT_LOCALES) {
        const r = cleanText((t as Record<string, unknown>)[l], MAX_LABEL, `Etykieta linku (${l.toUpperCase()})`);
        if (!r.ok) return r;
        if (r.value) next[l] = r.value;
      }
    }
    linkLabel = next;
  }

  // Wyglad
  let tone: BannerTone = base?.tone ?? "brand";
  if (has("tone")) {
    if (!(BANNER_TONES as readonly unknown[]).includes(body.tone)) return { ok: false, error: `tone: jeden z ${BANNER_TONES.join(", ")}.` };
    tone = body.tone as BannerTone;
  }
  let bg = base?.bg ?? "";
  let fg = base?.fg ?? "";
  for (const [k, setter] of [["bg", (v: string) => { bg = v; }], ["fg", (v: string) => { fg = v; }]] as const) {
    if (!has(k)) continue;
    const v = body[k] == null ? "" : body[k];
    if (v !== "" && !(typeof v === "string" && Object.prototype.hasOwnProperty.call(BANNER_PALETTE, v))) {
      return { ok: false, error: `${k}: kolor z palety (${Object.keys(BANNER_PALETTE).join(", ")}) albo pusty.` };
    }
    setter(v as string);
  }
  if ((bg === "") !== (fg === "")) return { ok: false, error: "Kolory własne: podaj tło i tekst (albo żadne — wtedy z tonu)." };
  if (bg && bg === fg) return { ok: false, error: "Tło i tekst nie mogą mieć tego samego koloru." };

  // Daty
  let startsAt = base?.startsAt ?? null;
  let endsAt = base?.endsAt ?? null;
  for (const [key, localKey, label] of [["startsAt", "startsAtLocal", "Początek"], ["endsAt", "endsAtLocal", "Koniec"]] as const) {
    const k = has(localKey) ? localKey : has(key) ? key : null;
    if (!k) continue;
    const r = parseTime(body[k], label);
    if (!r.ok) return r;
    if (key === "startsAt") startsAt = r.value; else endsAt = r.value;
  }
  if (startsAt != null && endsAt != null && endsAt <= startsAt) return { ok: false, error: "Koniec musi być po początku." };

  // Flagi
  let active = base?.active ?? true;
  if (has("active")) {
    if (typeof body.active !== "boolean") return { ok: false, error: "active: true/false." };
    active = body.active;
  }
  let dismissible = base?.dismissible ?? true;
  if (has("dismissible")) {
    if (typeof body.dismissible !== "boolean") return { ok: false, error: "dismissible: true/false." };
    dismissible = body.dismissible;
  }
  let priority = base?.priority ?? 0;
  if (has("priority")) {
    const p = typeof body.priority === "string" && /^-?\d+$/.test(body.priority.trim()) ? Number(body.priority) : body.priority;
    if (typeof p !== "number" || !Number.isInteger(p) || p < -1000 || p > 1000) return { ok: false, error: "Priorytet: liczba całkowita -1000…1000." };
    priority = p;
  }
  let couponCode = base?.couponCode ?? "";
  if (has("couponCode")) {
    const c = body.couponCode == null ? "" : String(body.couponCode).trim().toUpperCase();
    if (c && !/^[A-Z0-9_-]{2,40}$/.test(c)) return { ok: false, error: "Kod kuponu: 2–40 znaków A–Z, 0–9, - i _." };
    couponCode = c;
  }
  let pages: BannerPages = base?.pages ?? "all";
  if (has("pages")) {
    if (!(BANNER_PAGES as readonly unknown[]).includes(body.pages)) return { ok: false, error: "pages: all albo home." };
    pages = body.pages as BannerPages;
  }

  return {
    ok: true,
    value: { text, linkUrl, linkLabel, tone, bg, fg, startsAt, endsAt, active, priority, dismissible, couponCode, pages },
  };
}

// --- Baza ------------------------------------------------------------------

const g = globalThis as unknown as {
  __kmBannerTable?: Promise<void> | null;
  __kmBannerCache?: { list: SiteBanner[]; at: number } | null;
};
const BANNER_CACHE_MS = 60_000;

export function invalidateBannerCache(): void {
  g.__kmBannerCache = null;
}

export function ensureBannerTable(): Promise<void> {
  if (!g.__kmBannerTable) {
    g.__kmBannerTable = prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "SiteBanner" (
        "id"          TEXT PRIMARY KEY,
        "textJson"    TEXT NOT NULL,
        "linkUrl"     TEXT NOT NULL DEFAULT '',
        "linkLabelJson" TEXT NOT NULL DEFAULT '{}',
        "tone"        TEXT NOT NULL DEFAULT 'brand',
        "bg"          TEXT NOT NULL DEFAULT '',
        "fg"          TEXT NOT NULL DEFAULT '',
        "startsAt"    BIGINT,
        "endsAt"      BIGINT,
        "active"      INTEGER NOT NULL DEFAULT 1,
        "priority"    INTEGER NOT NULL DEFAULT 0,
        "dismissible" INTEGER NOT NULL DEFAULT 1,
        "couponCode"  TEXT NOT NULL DEFAULT '',
        "pages"       TEXT NOT NULL DEFAULT 'all',
        "version"     INTEGER NOT NULL DEFAULT 1,
        "createdAt"   BIGINT NOT NULL,
        "updatedAt"   BIGINT NOT NULL
      )`).then(() => undefined).catch((e) => {
      g.__kmBannerTable = null;
      throw e;
    });
  }
  return g.__kmBannerTable;
}

type Row = {
  id: string; textJson: string; linkUrl: string; linkLabelJson: string; tone: string; bg: string; fg: string;
  startsAt: bigint | number | null; endsAt: bigint | number | null; active: bigint | number; priority: bigint | number;
  dismissible: bigint | number; couponCode: string; pages: string; version: bigint | number;
  createdAt: bigint | number; updatedAt: bigint | number;
};

function parseJsonObj(s: string): Record<string, unknown> {
  try {
    const v = JSON.parse(s);
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

function pickLocales(o: Record<string, unknown>): { pl?: string; en?: string; de?: string } {
  const out: { pl?: string; en?: string; de?: string } = {};
  for (const l of BANNER_TEXT_LOCALES) if (typeof o[l] === "string" && o[l]) out[l] = o[l] as string;
  return out;
}

function fromRow(r: Row): SiteBanner {
  const text = pickLocales(parseJsonObj(r.textJson));
  return {
    id: r.id,
    text: { ...text, pl: text.pl ?? "" },
    linkUrl: r.linkUrl || "",
    linkLabel: pickLocales(parseJsonObj(r.linkLabelJson)),
    tone: (BANNER_TONES as readonly string[]).includes(r.tone) ? (r.tone as BannerTone) : "brand",
    bg: BANNER_PALETTE[r.bg] ? r.bg : "",
    fg: BANNER_PALETTE[r.fg] ? r.fg : "",
    startsAt: r.startsAt == null ? null : Number(r.startsAt),
    endsAt: r.endsAt == null ? null : Number(r.endsAt),
    active: Number(r.active) === 1,
    priority: Number(r.priority),
    dismissible: Number(r.dismissible) === 1,
    couponCode: r.couponCode || "",
    pages: r.pages === "home" ? "home" : "all",
    version: Number(r.version),
    createdAt: Number(r.createdAt),
    updatedAt: Number(r.updatedAt),
  };
}

/** Wszystkie banery (panel): priorytet malejaco, potem najnowsze. */
export async function listBanners(): Promise<SiteBanner[]> {
  await ensureBannerTable();
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT * FROM "SiteBanner" ORDER BY "priority" DESC, "createdAt" DESC`;
  return rows.map(fromRow);
}

export async function getBanner(id: string): Promise<SiteBanner | null> {
  await ensureBannerTable();
  const rows = await prisma.$queryRaw<Row[]>`SELECT * FROM "SiteBanner" WHERE "id" = ${id} LIMIT 1`;
  return rows[0] ? fromRow(rows[0]) : null;
}

export async function createBanner(v: BannerInput, now = Date.now()): Promise<SiteBanner | "limit"> {
  await ensureBannerTable();
  const cnt = await prisma.$queryRaw<{ n: bigint | number }[]>`SELECT COUNT(*) AS n FROM "SiteBanner"`;
  if (Number(cnt[0]?.n ?? 0) >= MAX_BANNERS) return "limit";
  const id = randomUUID();
  await prisma.$executeRaw`
    INSERT INTO "SiteBanner" ("id", "textJson", "linkUrl", "linkLabelJson", "tone", "bg", "fg", "startsAt", "endsAt",
      "active", "priority", "dismissible", "couponCode", "pages", "version", "createdAt", "updatedAt")
    VALUES (${id}, ${JSON.stringify(v.text)}, ${v.linkUrl}, ${JSON.stringify(v.linkLabel)}, ${v.tone}, ${v.bg}, ${v.fg},
      ${v.startsAt}, ${v.endsAt}, ${v.active ? 1 : 0}, ${v.priority}, ${v.dismissible ? 1 : 0}, ${v.couponCode}, ${v.pages},
      1, ${now}, ${now})`;
  invalidateBannerCache();
  return (await getBanner(id))!;
}

/** Zapis zmian; wersja +1 (odrzucenie przez klienta dotyczy konkretnej wersji). */
export async function updateBanner(id: string, v: BannerInput, now = Date.now()): Promise<SiteBanner | null> {
  await ensureBannerTable();
  const n = await prisma.$executeRaw`
    UPDATE "SiteBanner" SET
      "textJson" = ${JSON.stringify(v.text)}, "linkUrl" = ${v.linkUrl}, "linkLabelJson" = ${JSON.stringify(v.linkLabel)},
      "tone" = ${v.tone}, "bg" = ${v.bg}, "fg" = ${v.fg}, "startsAt" = ${v.startsAt}, "endsAt" = ${v.endsAt},
      "active" = ${v.active ? 1 : 0}, "priority" = ${v.priority}, "dismissible" = ${v.dismissible ? 1 : 0},
      "couponCode" = ${v.couponCode}, "pages" = ${v.pages}, "version" = "version" + 1, "updatedAt" = ${now}
    WHERE "id" = ${id}`;
  invalidateBannerCache();
  return Number(n) > 0 ? getBanner(id) : null;
}

export async function deleteBanner(id: string): Promise<boolean> {
  await ensureBannerTable();
  const n = await prisma.$executeRaw`DELETE FROM "SiteBanner" WHERE "id" = ${id}`;
  invalidateBannerCache();
  return Number(n) > 0;
}

/** Widok dla panelu: + status i daty w czasie polskim. */
export function bannerAdminView(b: SiteBanner, now = Date.now()) {
  return {
    ...b,
    status: bannerStatus(b, now),
    startsAtLocal: b.startsAt == null ? "" : msToWarsawLocal(b.startsAt),
    endsAtLocal: b.endsAt == null ? "" : msToWarsawLocal(b.endsAt),
  };
}

// --- Strona publiczna ------------------------------------------------------

async function cachedActiveBanners(): Promise<SiteBanner[]> {
  const c = g.__kmBannerCache;
  if (c && Date.now() - c.at < BANNER_CACHE_MS) return c.list;
  await ensureBannerTable();
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT * FROM "SiteBanner" WHERE "active" = 1 ORDER BY "priority" DESC, "createdAt" DESC LIMIT ${MAX_BANNERS}`;
  const list = rows.map(fromRow);
  g.__kmBannerCache = { list, at: Date.now() };
  return list;
}

/** Tekst w jezyku strony: pl -> pl; en/de -> wlasny; inne -> en, potem pl. */
export function localizedBannerText(t: { pl?: string; en?: string; de?: string }, lang: Locale): string {
  if (lang === "pl") return t.pl ?? "";
  if (lang === "de" && t.de) return t.de;
  return t.en || t.pl || "";
}

export interface PublicBanner {
  id: string;
  key: string;              // klucz odrzucenia: id + wersja
  text: string;
  linkUrl: string;
  linkLabel: string;
  external: boolean;
  bg: string;               // kolor z palety/tonu (hex) — nigdy z danych klienta
  fg: string;
  dismissible: boolean;
  couponCode: string;
}

export function bannerColors(b: Pick<SiteBanner, "tone" | "bg" | "fg">): { bg: string; fg: string } {
  if (b.bg && b.fg && BANNER_PALETTE[b.bg] && BANNER_PALETTE[b.fg]) return { bg: BANNER_PALETTE[b.bg], fg: BANNER_PALETTE[b.fg] };
  return TONE_COLORS[b.tone] ?? TONE_COLORS.brand;
}

export function toPublicBanner(b: SiteBanner, lang: Locale): PublicBanner {
  const { bg, fg } = bannerColors(b);
  return {
    id: b.id,
    key: `${b.id}:${b.version}`,
    text: localizedBannerText(b.text, lang),
    linkUrl: b.linkUrl,
    linkLabel: b.linkUrl ? localizedBannerText(b.linkLabel, lang) : "",
    external: b.linkUrl.startsWith("https://"),
    bg, fg,
    dismissible: b.dismissible,
    couponCode: b.couponCode,
  };
}

/** Banery do pokazania teraz na danej stronie (najwyzej MAX_LIVE_ON_PAGE). Blad bazy = brak banerow. */
export async function getLiveBanners(opts: { lang: Locale; isHome: boolean; now?: number }): Promise<PublicBanner[]> {
  const now = opts.now ?? Date.now();
  let list: SiteBanner[];
  try {
    list = await cachedActiveBanners();
  } catch (e) {
    console.error("[siteBanners] read failed:", e);
    return [];
  }
  return list
    .filter((b) => bannerStatus(b, now) === "live" && (b.pages === "all" || opts.isHome))
    .slice(0, MAX_LIVE_ON_PAGE)
    .map((b) => toPublicBanner(b, opts.lang))
    .filter((b) => b.text);
}
