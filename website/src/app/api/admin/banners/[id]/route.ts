import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";
import { bannerAdminView, deleteBanner, getBanner, updateBanner, validateBannerInput } from "@/lib/siteBanners";
import { readBannerBody } from "../body";

// GET / PATCH / DELETE /api/admin/banners/[id] — jeden baner (lib/siteBanners.ts).
// PATCH: pola jak w POST; brakujace zostaja (np. { active: false } = wylacz).

type Ctx = { params: Promise<{ id: string }> };

function badId(id: string): boolean {
  return !/^[0-9a-f-]{36}$/i.test(id);
}

export async function GET(request: NextRequest, { params }: Ctx) {
  const authErr = await requireAdminAuth(request); if (authErr) return authErr;
  const { id } = await params;
  if (badId(id)) return NextResponse.json({ error: "Nie ma takiego banera." }, { status: 404 });
  const b = await getBanner(id);
  if (!b) return NextResponse.json({ error: "Nie ma takiego banera." }, { status: 404 });
  return NextResponse.json({ banner: bannerAdminView(b) });
}

export async function PATCH(request: NextRequest, { params }: Ctx) {
  const authErr = await requireAdminAuth(request); if (authErr) return authErr;
  const { id } = await params;
  if (badId(id)) return NextResponse.json({ error: "Nie ma takiego banera." }, { status: 404 });
  const body = await readBannerBody(request);
  if (body instanceof NextResponse) return body;
  try {
    const existing = await getBanner(id);
    if (!existing) return NextResponse.json({ error: "Nie ma takiego banera." }, { status: 404 });
    const v = validateBannerInput(body, existing);
    if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
    const updated = await updateBanner(id, v.value);
    if (!updated) return NextResponse.json({ error: "Nie ma takiego banera." }, { status: 404 });
    return NextResponse.json({ banner: bannerAdminView(updated) });
  } catch (e) {
    console.error("[admin/banners PATCH]", e);
    return NextResponse.json({ error: "Nie udało się zapisać banera." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: Ctx) {
  const authErr = await requireAdminAuth(request); if (authErr) return authErr;
  const { id } = await params;
  if (badId(id)) return NextResponse.json({ error: "Nie ma takiego banera." }, { status: 404 });
  try {
    const ok = await deleteBanner(id);
    if (!ok) return NextResponse.json({ error: "Nie ma takiego banera." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[admin/banners DELETE]", e);
    return NextResponse.json({ error: "Nie udało się usunąć banera." }, { status: 500 });
  }
}
