import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";
import { deletePost, getPostById, slugExists, updatePost } from "@/lib/blog";
import { parseBlogInput, readJsonLimited } from "@/lib/blogInput";

type Ctx = { params: Promise<{ id: string }> };

const validId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

// GET    /api/admin/blog/:id — pelny wpis (z trescia)
// PUT/PATCH                  — aktualizacja (pola pominiete w body zostaja bez zmian)
// DELETE                     — usun na stale
export async function GET(req: NextRequest, { params }: Ctx) {
  const authErr = await requireAdminAuth(req); if (authErr) return authErr;
  const { id } = await params;
  if (!validId(id)) return NextResponse.json({ ok: false, error: "Nieprawidłowe id" }, { status: 400 });
  try {
    const post = await getPostById(id);
    if (!post) return NextResponse.json({ ok: false, error: "Nie ma takiego wpisu" }, { status: 404 });
    return NextResponse.json({ ok: true, post });
  } catch (e) {
    console.error("[admin/blog/:id GET]", e);
    return NextResponse.json({ ok: false, error: "Server error" }, { status: 500 });
  }
}

async function update(req: NextRequest, { params }: Ctx) {
  const authErr = await requireAdminAuth(req); if (authErr) return authErr;
  const { id } = await params;
  if (!validId(id)) return NextResponse.json({ ok: false, error: "Nieprawidłowe id" }, { status: 400 });
  try {
    const existing = await getPostById(id);
    if (!existing) return NextResponse.json({ ok: false, error: "Nie ma takiego wpisu" }, { status: 404 });
    const body = await readJsonLimited(req);
    if (body === null) return NextResponse.json({ ok: false, error: "Nieprawidłowy lub zbyt duży JSON." }, { status: 400 });
    const parsed = parseBlogInput(body, existing);
    if (!parsed.ok) return NextResponse.json({ ok: false, error: parsed.error }, { status: 400 });
    if (parsed.value.slug !== existing.slug && (await slugExists(parsed.value.slug, id))) {
      return NextResponse.json({ ok: false, error: "Ten slug jest już zajęty.", reason: "slug_taken" }, { status: 409 });
    }
    try {
      const post = await updatePost(id, parsed.value);
      if (!post) return NextResponse.json({ ok: false, error: "Nie ma takiego wpisu" }, { status: 404 });
      return NextResponse.json({ ok: true, post });
    } catch (e) {
      if (/UNIQUE|constraint/i.test((e as Error).message)) {
        return NextResponse.json({ ok: false, error: "Ten slug jest już zajęty.", reason: "slug_taken" }, { status: 409 });
      }
      throw e;
    }
  } catch (e) {
    console.error("[admin/blog/:id PUT]", e);
    return NextResponse.json({ ok: false, error: "Server error" }, { status: 500 });
  }
}
export const PUT = update;
export const PATCH = update;

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const authErr = await requireAdminAuth(req); if (authErr) return authErr;
  const { id } = await params;
  if (!validId(id)) return NextResponse.json({ ok: false, error: "Nieprawidłowe id" }, { status: 400 });
  try {
    const ok = await deletePost(id);
    if (!ok) return NextResponse.json({ ok: false, error: "Nie ma takiego wpisu" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[admin/blog/:id DELETE]", e);
    return NextResponse.json({ ok: false, error: "Server error" }, { status: 500 });
  }
}
