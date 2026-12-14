import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";
import { adminListPosts, insertPost, slugExists, slugify, uniqueSlug, type BlogStatus } from "@/lib/blog";
import { parseBlogInput, readJsonLimited } from "@/lib/blogInput";

// GET  /api/admin/blog?status=draft|published&q=...  — lista (bez tresci)
// POST /api/admin/blog                               — utworz wpis
// Body POST: { title, slug?, description?, content?, coverImage?, coverAlt?, tags?: string[],
//              status?: 'draft'|'published', publishedAt?: ISO, author?, locale?, canonical? }
// Slug pusty -> z tytulu; zajety (wygenerowany) -> -2, -3...; zajety (podany jawnie) -> 409.
export async function GET(req: NextRequest) {
  const authErr = await requireAdminAuth(req); if (authErr) return authErr;
  try {
    const s = req.nextUrl.searchParams.get("status");
    const status: BlogStatus | null = s === "draft" || s === "published" ? s : null;
    const posts = await adminListPosts({ status, q: req.nextUrl.searchParams.get("q") });
    return NextResponse.json({ ok: true, posts });
  } catch (e) {
    console.error("[admin/blog GET]", e);
    return NextResponse.json({ ok: false, error: "Server error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const authErr = await requireAdminAuth(req); if (authErr) return authErr;
  try {
    const body = await readJsonLimited(req);
    if (body === null) return NextResponse.json({ ok: false, error: "Nieprawidłowy lub zbyt duży JSON." }, { status: 400 });
    const parsed = parseBlogInput(body, null);
    if (!parsed.ok) return NextResponse.json({ ok: false, error: parsed.error }, { status: 400 });
    const w = parsed.value;
    if (parsed.slugProvided) {
      if (await slugExists(w.slug)) {
        return NextResponse.json({ ok: false, error: "Ten slug jest już zajęty.", reason: "slug_taken" }, { status: 409 });
      }
    } else {
      w.slug = await uniqueSlug(slugify(w.title) || "wpis");
    }
    try {
      const post = await insertPost(w);
      return NextResponse.json({ ok: true, post });
    } catch (e) {
      // wyscig: UNIQUE(slug) zlapany przez baze
      if (/UNIQUE|constraint/i.test((e as Error).message)) {
        return NextResponse.json({ ok: false, error: "Ten slug jest już zajęty.", reason: "slug_taken" }, { status: 409 });
      }
      throw e;
    }
  } catch (e) {
    console.error("[admin/blog POST]", e);
    return NextResponse.json({ ok: false, error: "Server error" }, { status: 500 });
  }
}
