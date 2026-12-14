// Walidacja body /api/admin/blog (POST/PUT/PATCH) — limity rozmiarow, slug,
// tagi, URL-e. Zwraca gotowy BlogWrite albo blad (po polsku, do UI admina).

import {
  BLOG_LIMITS,
  DEFAULT_AUTHOR,
  isHttpsUrl,
  isSafeImageUrl,
  isValidSlug,
  normalizeTags,
  slugify,
  type BlogPost,
  type BlogStatus,
  type BlogWrite,
} from "@/lib/blog";

/** Maks. rozmiar body JSON (tresc 200k znakow UTF-8 to do ~800 kB). */
export const BLOG_MAX_BODY_BYTES = 1_000_000;

export type ParseResult = { ok: true; value: BlogWrite; slugProvided: boolean } | { ok: false; error: string };

function str(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}

// Usuwa znaki sterujace (poza \n \t) i znormalizowane konce linii.
function clean(s: string): string {
  return s.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
}

/**
 * Laczy body z istniejacym wpisem (PUT/PATCH = czesciowa aktualizacja; przy
 * tworzeniu `existing` = null i brakujace pola dostaja domyslne).
 */
export function parseBlogInput(body: unknown, existing: BlogPost | null): ParseResult {
  if (!body || typeof body !== "object") return { ok: false, error: "Nieprawidłowe dane." };
  const b = body as Record<string, unknown>;

  const title = clean(str(b.title) ?? existing?.title ?? "").replace(/\s+/g, " ").trim();
  if (!title) return { ok: false, error: "Tytuł jest wymagany." };
  if (title.length > BLOG_LIMITS.title) return { ok: false, error: `Tytuł: maks. ${BLOG_LIMITS.title} znaków.` };

  const description = clean(str(b.description) ?? existing?.description ?? "").replace(/\s+/g, " ").trim();
  if (description.length > BLOG_LIMITS.description) {
    return { ok: false, error: `Opis meta: maks. ${BLOG_LIMITS.description} znaków.` };
  }

  const content = clean(str(b.content) ?? existing?.content ?? "");
  if (content.length > BLOG_LIMITS.content) {
    return { ok: false, error: `Treść: maks. ${BLOG_LIMITS.content} znaków.` };
  }

  const slugProvided = typeof b.slug === "string" && b.slug.trim() !== "";
  let slug = slugProvided ? slugify(b.slug as string) : existing?.slug ?? slugify(title);
  if (!slug) slug = "wpis";
  if (!isValidSlug(slug)) return { ok: false, error: "Nieprawidłowy slug (a-z, 0-9 i myślniki)." };

  let coverImage = b.coverImage === undefined ? existing?.coverImage ?? null : str(b.coverImage)?.trim() || null;
  if (coverImage && !isSafeImageUrl(coverImage)) {
    return { ok: false, error: "Okładka: podaj adres https://… albo ścieżkę /…" };
  }
  if (!coverImage) coverImage = null;
  let coverAlt = b.coverAlt === undefined ? existing?.coverAlt ?? null : str(b.coverAlt)?.replace(/\s+/g, " ").trim() || null;
  if (coverAlt && coverAlt.length > BLOG_LIMITS.coverAlt) coverAlt = coverAlt.slice(0, BLOG_LIMITS.coverAlt);

  const tags = b.tags === undefined ? existing?.tags ?? [] : normalizeTags(b.tags);

  const status: BlogStatus =
    b.status === "published" || b.status === "draft" ? b.status : existing?.status ?? "draft";

  let publishedAt: string | null = existing?.publishedAt ?? null;
  if (b.publishedAt !== undefined) {
    if (b.publishedAt === null || b.publishedAt === "") publishedAt = null;
    else {
      const d = typeof b.publishedAt === "string" ? new Date(b.publishedAt) : null;
      if (!d || isNaN(d.getTime())) return { ok: false, error: "Nieprawidłowa data publikacji (ISO-8601)." };
      publishedAt = d.toISOString();
    }
  }
  if (status === "published") {
    if (!description) return { ok: false, error: "Do publikacji potrzebny jest opis meta." };
    if (content.trim().length < 200) return { ok: false, error: "Do publikacji treść musi mieć min. 200 znaków." };
    if (!publishedAt) publishedAt = new Date().toISOString();
  }

  const author = (str(b.author) ?? existing?.author ?? DEFAULT_AUTHOR).replace(/\s+/g, " ").trim().slice(0, BLOG_LIMITS.author) || DEFAULT_AUTHOR;

  const locale = b.locale === undefined ? existing?.locale ?? "pl" : str(b.locale) ?? "pl";
  if (!/^[a-z]{2}$/.test(locale)) return { ok: false, error: "Nieprawidłowy język (np. pl)." };

  let canonical = b.canonical === undefined ? existing?.canonical ?? null : str(b.canonical)?.trim() || null;
  if (canonical && !isHttpsUrl(canonical)) return { ok: false, error: "Canonical: podaj pełny adres https://…" };
  if (!canonical) canonical = null;

  return {
    ok: true,
    slugProvided,
    value: { slug, title, description, content, coverImage, coverAlt, tags, status, publishedAt, author, locale, canonical },
  };
}

/** Czyta JSON z limitem rozmiaru; null = za duze / zly JSON. */
export async function readJsonLimited(req: Request): Promise<unknown | null> {
  const len = Number(req.headers.get("content-length") || 0);
  if (len > BLOG_MAX_BODY_BYTES) return null;
  try {
    const text = await req.text();
    if (text.length > BLOG_MAX_BODY_BYTES) return null;
    return JSON.parse(text);
  } catch {
    return null;
  }
}
