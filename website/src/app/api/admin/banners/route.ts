import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";
import {
  BANNER_PAGES, BANNER_PALETTE, BANNER_TONES, MAX_BANNERS, MAX_LABEL, MAX_TEXT, TONE_COLORS,
  bannerAdminView, createBanner, listBanners, validateBannerInput,
} from "@/lib/siteBanners";
import { readBannerBody } from "./body";

// Banery promocyjne na gorze strony (lib/siteBanners.ts).
// Moderatorzy: brak reguly w lib/admin-permissions.ts = brak dostepu (tylko wlasciciel).
// GET  -> { banners: [...], tones, palette, toneColors, pages, limits }
// POST { text:{pl,en?,de?}, linkUrl?, linkLabel?, tone?, bg?, fg?, startsAtLocal?|startsAt?,
//        endsAtLocal?|endsAt?, active?, priority?, dismissible?, couponCode?, pages? } -> { banner }

export async function GET(request: NextRequest) {
  const authErr = await requireAdminAuth(request); if (authErr) return authErr;
  try {
    const now = Date.now();
    const banners = (await listBanners()).map((b) => bannerAdminView(b, now));
    return NextResponse.json({
      banners,
      tones: BANNER_TONES,
      palette: BANNER_PALETTE,
      toneColors: TONE_COLORS,
      pages: BANNER_PAGES,
      limits: { text: MAX_TEXT, label: MAX_LABEL, banners: MAX_BANNERS },
      now,
    });
  } catch (e) {
    console.error("[admin/banners GET]", e);
    return NextResponse.json({ error: "Błąd serwera." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const authErr = await requireAdminAuth(request); if (authErr) return authErr;
  const body = await readBannerBody(request);
  if (body instanceof NextResponse) return body;
  const v = validateBannerInput(body);
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
  try {
    const created = await createBanner(v.value);
    if (created === "limit") return NextResponse.json({ error: `Najwyżej ${MAX_BANNERS} banerów — usuń stare.` }, { status: 409 });
    return NextResponse.json({ banner: bannerAdminView(created) }, { status: 201 });
  } catch (e) {
    console.error("[admin/banners POST]", e);
    return NextResponse.json({ error: "Nie udało się zapisać banera." }, { status: 500 });
  }
}
