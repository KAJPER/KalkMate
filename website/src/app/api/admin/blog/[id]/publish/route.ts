import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";
import { getPostById, setPostStatus } from "@/lib/blog";
import { parseBlogInput } from "@/lib/blogInput";

// POST /api/admin/blog/:id/publish — zmiana statusu na 'published'.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authErr = await requireAdminAuth(req); if (authErr) return authErr;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ ok: false, error: "Nieprawidłowe id" }, { status: 400 });
  try {
    const existing = await getPostById(id);
    if (!existing) return NextResponse.json({ ok: false, error: "Nie ma takiego wpisu" }, { status: 404 });
    // Te same reguly co przy zapisie ze statusem 'published' (opis meta, min. tresc).
    const chk = parseBlogInput({ status: "published" }, existing);
    if (!chk.ok) return NextResponse.json({ ok: false, error: chk.error }, { status: 400 });
    const post = await setPostStatus(id, "published");
    return NextResponse.json({ ok: true, post });
  } catch (e) {
    console.error("[admin/blog/:id/publish]", e);
    return NextResponse.json({ ok: false, error: "Server error" }, { status: 500 });
  }
}
