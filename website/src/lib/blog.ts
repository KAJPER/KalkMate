// Blog (SEO) — wpisy w Markdown, pisane z natywnej aplikacji admina
// (tools/kalkmate-admin-rs, strona "Blog") przez /api/admin/blog.
//
// Tabela "BlogPost" NIE jest w prisma/schema.prisma i tworzona jest surowym SQL
// przy pierwszym uzyciu (ensureBlogTable) — wzorem Coupon (lib/coupons.ts) i
// FunnelEvent (lib/funnel.ts): produkcyjnej bazy nie ruszamy przez prisma migrate.
//
// Daty (publishedAt/createdAt/updatedAt) to ISO-8601 UTC jako TEXT — porownanie
// leksykograficzne = chronologiczne. status = 'draft' | 'published'. Wpis jest
// PUBLICZNY, gdy status='published' ORAZ publishedAt <= teraz (publishedAt w
// przyszlosci = zaplanowana publikacja, bez crona).
// tags = JSON-owa tablica stringow (np. ["matura","matematyka"]).

import { randomUUID } from "crypto";
import { prisma } from "@/lib/db";

export type BlogStatus = "draft" | "published";

export interface BlogPost {
  id: string;
  slug: string;
  title: string;
  description: string;
  content: string;
  coverImage: string | null;
  coverAlt: string | null;
  tags: string[];
  status: BlogStatus;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  author: string;
  locale: string;
  canonical: string | null;
  readingMinutes: number;
}

/** Wiersz z bazy (tags jako JSON-string). */
interface BlogRow extends Omit<BlogPost, "tags"> {
  tags: string | null;
}

export type BlogListItem = Omit<BlogPost, "content"> & { wordCount: number };

export const BLOG_LIMITS = {
  title: 200,
  description: 400,
  content: 200_000,
  slug: 90,
  coverUrl: 600,
  coverAlt: 250,
  tag: 40,
  tags: 10,
  author: 80,
  canonical: 600,
} as const;

export const DEFAULT_AUTHOR = "Zespół KalkMate";

let _ready = false;
export async function ensureBlogTable(): Promise<void> {
  if (_ready) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "BlogPost" (
      "id"             TEXT PRIMARY KEY,
      "slug"           TEXT NOT NULL UNIQUE,
      "title"          TEXT NOT NULL,
      "description"    TEXT NOT NULL DEFAULT '',
      "content"        TEXT NOT NULL DEFAULT '',
      "coverImage"     TEXT,
      "coverAlt"       TEXT,
      "tags"           TEXT NOT NULL DEFAULT '[]',
      "status"         TEXT NOT NULL DEFAULT 'draft',
      "publishedAt"    TEXT,
      "createdAt"      TEXT NOT NULL,
      "updatedAt"      TEXT NOT NULL,
      "author"         TEXT NOT NULL DEFAULT '${DEFAULT_AUTHOR}',
      "locale"         TEXT NOT NULL DEFAULT 'pl',
      "canonical"      TEXT,
      "readingMinutes" INTEGER NOT NULL DEFAULT 1
    )`);
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "BlogPost_status_publishedAt" ON "BlogPost" ("status", "publishedAt")`,
  );
  _ready = true;
}

// ---------------------------------------------------------------------------
// Pomocnicze (czyste)
// ---------------------------------------------------------------------------

const PL_MAP: Record<string, string> = { ł: "l", Ł: "l", đ: "d", ø: "o", ß: "ss", æ: "ae", œ: "oe" };

/** URL-safe slug: bez polskich znakow, a-z0-9 i "-", max BLOG_LIMITS.slug. */
export function slugify(input: string): string {
  const s = String(input || "")
    .replace(/[łŁđøßæœ]/g, (c) => PL_MAP[c] ?? c)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, BLOG_LIMITS.slug)
    .replace(/-+$/g, "");
  return s;
}

export function isValidSlug(s: string): boolean {
  return s.length > 0 && s.length <= BLOG_LIMITS.slug && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s);
}

export function normalizeTags(v: unknown): string[] {
  const arr = Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : [];
  const out: string[] = [];
  for (const t of arr) {
    if (typeof t !== "string") continue;
    const tag = t.replace(/\s+/g, " ").trim().slice(0, BLOG_LIMITS.tag);
    if (tag && !out.some((x) => x.toLowerCase() === tag.toLowerCase())) out.push(tag);
    if (out.length >= BLOG_LIMITS.tags) break;
  }
  return out;
}

/** Tag w URL: ten sam slugify, zeby /blog?tag=... byl przewidywalny. */
export function tagSlug(tag: string): string {
  return slugify(tag);
}

export function countWords(md: string): number {
  const text = md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`|~-]/g, " ");
  const m = text.match(/[\p{L}\p{N}]+/gu);
  return m ? m.length : 0;
}

/** Czas czytania w minutach (~200 slow/min), min. 1. */
export function readingMinutes(md: string): number {
  return Math.max(1, Math.round(countWords(md) / 200));
}

/** URL obrazka: https://... albo sciezka wzgledna "/..." (nie "//host"). */
export function isSafeImageUrl(u: string): boolean {
  if (u.length > BLOG_LIMITS.coverUrl) return false;
  if (u.startsWith("/") && !u.startsWith("//")) return !/[\s<>"\\]/.test(u);
  try {
    const url = new URL(u);
    return url.protocol === "https:";
  } catch {
    return false;
  }
}

export function isHttpsUrl(u: string): boolean {
  try {
    return new URL(u).protocol === "https:" && u.length <= BLOG_LIMITS.canonical;
  } catch {
    return false;
  }
}

function parseTags(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function fromRow(r: BlogRow): BlogPost {
  return { ...r, tags: parseTags(r.tags), readingMinutes: Number(r.readingMinutes) || 1 };
}

const COLS_LIST = `id, slug, title, description, coverImage, coverAlt, tags, status, publishedAt, createdAt, updatedAt, author, locale, canonical, readingMinutes`;

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

export async function adminListPosts(opts: { status?: BlogStatus | null; q?: string | null } = {}): Promise<BlogListItem[]> {
  await ensureBlogTable();
  const q = (opts.q || "").trim().slice(0, 100).toLowerCase();
  const like = `%${q.replace(/[\\%_]/g, (c) => "\\" + c)}%`;
  const rows = await prisma.$queryRawUnsafe<(Omit<BlogRow, "content"> & { len: number | bigint })[]>(
    `SELECT ${COLS_LIST}, length(content) AS len FROM "BlogPost"
     WHERE (? IS NULL OR status = ?)
       AND (? = '' OR lower(title) LIKE ? ESCAPE '\\' OR lower(slug) LIKE ? ESCAPE '\\')
     ORDER BY COALESCE(publishedAt, updatedAt) DESC, updatedAt DESC
     LIMIT 500`,
    opts.status ?? null,
    opts.status ?? null,
    q,
    like,
    like,
  );
  return rows.map((r) => {
    const { len, ...rest } = r;
    // ~6 znakow na slowo (PL) — tylko orientacyjnie dla listy.
    return { ...fromRow({ ...rest, content: "" }), wordCount: Math.round(Number(len) / 6) } as BlogListItem;
  });
}

export async function getPostById(id: string): Promise<BlogPost | null> {
  await ensureBlogTable();
  const rows = await prisma.$queryRaw<BlogRow[]>`SELECT * FROM "BlogPost" WHERE id = ${id} LIMIT 1`;
  return rows[0] ? fromRow(rows[0]) : null;
}

export async function slugExists(slug: string, exceptId?: string): Promise<boolean> {
  await ensureBlogTable();
  const rows = await prisma.$queryRaw<{ id: string }[]>`SELECT id FROM "BlogPost" WHERE slug = ${slug} LIMIT 1`;
  return rows.length > 0 && rows[0].id !== exceptId;
}

/** Pierwszy wolny slug: base, base-2, base-3... */
export async function uniqueSlug(base: string, exceptId?: string): Promise<string> {
  const root = base.slice(0, BLOG_LIMITS.slug - 5).replace(/-+$/g, "") || "wpis";
  let candidate = root;
  for (let i = 2; i < 200; i++) {
    if (!(await slugExists(candidate, exceptId))) return candidate;
    candidate = `${root}-${i}`;
  }
  return `${root}-${randomUUID().slice(0, 6)}`;
}

export interface BlogWrite {
  slug: string;
  title: string;
  description: string;
  content: string;
  coverImage: string | null;
  coverAlt: string | null;
  tags: string[];
  status: BlogStatus;
  publishedAt: string | null;
  author: string;
  locale: string;
  canonical: string | null;
}

export async function insertPost(w: BlogWrite): Promise<BlogPost> {
  await ensureBlogTable();
  const id = randomUUID();
  const now = new Date().toISOString();
  await prisma.$executeRaw`
    INSERT INTO "BlogPost" ("id","slug","title","description","content","coverImage","coverAlt","tags","status","publishedAt","createdAt","updatedAt","author","locale","canonical","readingMinutes")
    VALUES (${id}, ${w.slug}, ${w.title}, ${w.description}, ${w.content}, ${w.coverImage}, ${w.coverAlt}, ${JSON.stringify(w.tags)}, ${w.status}, ${w.publishedAt}, ${now}, ${now}, ${w.author}, ${w.locale}, ${w.canonical}, ${readingMinutes(w.content)})`;
  return (await getPostById(id))!;
}

export async function updatePost(id: string, w: BlogWrite): Promise<BlogPost | null> {
  await ensureBlogTable();
  const now = new Date().toISOString();
  const n = await prisma.$executeRaw`
    UPDATE "BlogPost" SET "slug"=${w.slug}, "title"=${w.title}, "description"=${w.description}, "content"=${w.content},
      "coverImage"=${w.coverImage}, "coverAlt"=${w.coverAlt}, "tags"=${JSON.stringify(w.tags)}, "status"=${w.status},
      "publishedAt"=${w.publishedAt}, "updatedAt"=${now}, "author"=${w.author}, "locale"=${w.locale},
      "canonical"=${w.canonical}, "readingMinutes"=${readingMinutes(w.content)}
    WHERE id = ${id}`;
  return n > 0 ? getPostById(id) : null;
}

export async function deletePost(id: string): Promise<boolean> {
  await ensureBlogTable();
  const n = await prisma.$executeRaw`DELETE FROM "BlogPost" WHERE id = ${id}`;
  return n > 0;
}

export async function setPostStatus(id: string, status: BlogStatus): Promise<BlogPost | null> {
  await ensureBlogTable();
  const now = new Date().toISOString();
  // publishedAt zostaje z pierwszej publikacji (ponowna publikacja go nie zmienia).
  const n =
    status === "published"
      ? await prisma.$executeRaw`UPDATE "BlogPost" SET status='published', publishedAt=COALESCE(publishedAt, ${now}), updatedAt=${now} WHERE id=${id}`
      : await prisma.$executeRaw`UPDATE "BlogPost" SET status='draft', updatedAt=${now} WHERE id=${id}`;
  return n > 0 ? getPostById(id) : null;
}

// ---------------------------------------------------------------------------
// Publiczne (tylko opublikowane, locale='pl')
// ---------------------------------------------------------------------------

export const BLOG_PAGE_SIZE = 9;
const PUBLIC = `status = 'published' AND locale = 'pl' AND publishedAt IS NOT NULL AND publishedAt <= ?`;

export interface PublicList {
  posts: BlogListItem[];
  total: number;
  page: number;
  pages: number;
}

export async function listPublished(opts: { tag?: string | null; page?: number } = {}): Promise<PublicList> {
  await ensureBlogTable();
  const now = new Date().toISOString();
  const tag = opts.tag ? tagSlug(opts.tag) : "";
  // Tagi trzymamy jako JSON; filtr po slugu taga robimy w JS (wpisow jest
  // kilkadziesiat/kilkaset, a LIKE po JSON-ie dawalby falszywe trafienia).
  const rows = await prisma.$queryRawUnsafe<BlogRow[]>(
    `SELECT ${COLS_LIST} FROM "BlogPost" WHERE ${PUBLIC} ORDER BY publishedAt DESC LIMIT 1000`,
    now,
  );
  let all = rows.map((r) => ({ ...fromRow({ ...r, content: "" }), wordCount: 0 }) as BlogListItem);
  if (tag) all = all.filter((p) => p.tags.some((t) => tagSlug(t) === tag));
  const total = all.length;
  const pages = Math.max(1, Math.ceil(total / BLOG_PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.floor(opts.page || 1)), pages);
  return { posts: all.slice((page - 1) * BLOG_PAGE_SIZE, page * BLOG_PAGE_SIZE), total, page, pages };
}

export async function getPublishedBySlug(slug: string): Promise<BlogPost | null> {
  if (!isValidSlug(slug)) return null;
  await ensureBlogTable();
  const now = new Date().toISOString();
  const rows = await prisma.$queryRawUnsafe<BlogRow[]>(
    `SELECT * FROM "BlogPost" WHERE slug = ? AND status = 'published' AND locale = 'pl' AND publishedAt IS NOT NULL AND publishedAt <= ? LIMIT 1`,
    slug,
    now,
  );
  return rows[0] ? fromRow(rows[0]) : null;
}

/** Wszystkie publiczne wpisy (bez tresci) — sitemap, RSS, tagi, powiazane. */
export async function allPublished(): Promise<BlogListItem[]> {
  await ensureBlogTable();
  const now = new Date().toISOString();
  const rows = await prisma.$queryRawUnsafe<BlogRow[]>(
    `SELECT ${COLS_LIST} FROM "BlogPost" WHERE ${PUBLIC} ORDER BY publishedAt DESC LIMIT 1000`,
    now,
  );
  return rows.map((r) => ({ ...fromRow({ ...r, content: "" }), wordCount: 0 }) as BlogListItem);
}

/** Tagi z liczbą wpisów, od najpopularniejszych. */
export function tagCounts(posts: BlogListItem[]): { tag: string; slug: string; count: number }[] {
  const m = new Map<string, { tag: string; slug: string; count: number }>();
  for (const p of posts) {
    for (const t of p.tags) {
      const slug = tagSlug(t);
      if (!slug) continue;
      const cur = m.get(slug);
      if (cur) cur.count++;
      else m.set(slug, { tag: t, slug, count: 1 });
    }
  }
  return [...m.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, "pl"));
}

/** Powiazane: najwiecej wspolnych tagow, potem najnowsze. */
export function relatedPosts(post: BlogPost, all: BlogListItem[], n = 3): BlogListItem[] {
  const mine = new Set(post.tags.map(tagSlug));
  return all
    .filter((p) => p.id !== post.id)
    .map((p) => ({ p, score: p.tags.reduce((s, t) => s + (mine.has(tagSlug(t)) ? 1 : 0), 0) }))
    .sort((a, b) => b.score - a.score || (b.p.publishedAt || "").localeCompare(a.p.publishedAt || ""))
    .slice(0, n)
    .map((x) => x.p);
}

/** Data po polsku: "14 grudnia 2026". */
export function formatPlDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleDateString("pl-PL", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Warsaw" });
}
