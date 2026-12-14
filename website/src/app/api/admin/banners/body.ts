import { NextRequest, NextResponse } from "next/server";

// Wspolne dla /api/admin/banners i /api/admin/banners/[id]: limit rozmiaru + JSON-obiekt.
const MAX_BODY = 8_000;

export async function readBannerBody(request: NextRequest): Promise<Record<string, unknown> | NextResponse> {
  const raw = await request.text();
  if (raw.length > MAX_BODY) return NextResponse.json({ error: "Za duże dane." }, { status: 413 });
  try {
    const body = JSON.parse(raw);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("x");
    return body as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Nieprawidłowy JSON." }, { status: 400 });
  }
}
