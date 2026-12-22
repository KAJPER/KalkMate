import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";
import { normalizeDeviceId } from "@/lib/device-auth";
import { linkBoxLicense, listBoxLicenses, unlinkBoxLicense } from "@/lib/boxLicense";

// Licencja z pudelka <-> kalkulator (lib/boxLicense.ts). Wola to programator
// w aplikacji admina po udanym programowaniu sztuki z zamowienia.

type Params = { params: Promise<{ id: string }> };

const parseUnit = (v: unknown): number | null => {
  const n = typeof v === "string" && v.trim() ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n < 1000 ? n : null;
};
const bad = (error: string) => NextResponse.json({ ok: false, code: "bad_request", error }, { status: 400 });

// GET — powiazania wszystkich sztuk zamowienia
export async function GET(req: NextRequest, { params }: Params) {
  const authErr = await requireAdminAuth(req); if (authErr) return authErr;
  return NextResponse.json({ ok: true, links: await listBoxLicenses((await params).id) });
}

// POST { deviceId, unit (od 0), code? } — code tylko dla kodu z wydrukowanej kartki
export async function POST(req: NextRequest, { params }: Params) {
  const authErr = await requireAdminAuth(req); if (authErr) return authErr;
  const body = await req.json().catch(() => null);
  // Programator podaje MAC takze z dwukropkami.
  const deviceId = normalizeDeviceId(typeof body?.deviceId === "string" ? body.deviceId.replace(/[:-]/g, "") : null);
  if (!deviceId) return bad("Nieprawidłowy Device ID");
  const unit = parseUnit(body?.unit);
  if (unit === null) return bad("Nieprawidłowy numer sztuki");
  if (body?.code != null && (typeof body.code !== "string" || body.code.length > 64)) return bad("Nieprawidłowy kod licencji");
  try {
    const r = await linkBoxLicense({ orderId: (await params).id, unit, deviceId, rawCode: body?.code ?? undefined });
    if (r.ok) return NextResponse.json(r);
    return NextResponse.json({ ok: false, code: r.code, error: r.error }, { status: r.status });
  } catch (e) {
    console.error("[admin/orders/box-license]", e);
    return NextResponse.json({ ok: false, code: "server_error", error: "Nie udało się powiązać licencji — spróbuj ponownie." }, { status: 500 });
  }
}

// DELETE ?unit=0 — cofniecie pomylki
export async function DELETE(req: NextRequest, { params }: Params) {
  const authErr = await requireAdminAuth(req); if (authErr) return authErr;
  const unit = parseUnit(new URL(req.url).searchParams.get("unit"));
  if (unit === null) return bad("Nieprawidłowy numer sztuki");
  const r = await unlinkBoxLicense((await params).id, unit);
  if (r === "ok") return NextResponse.json({ ok: true });
  return r === "not_found"
    ? NextResponse.json({ ok: false, code: "not_found", error: "Ta sztuka nie ma powiązanej licencji" }, { status: 404 })
    : NextResponse.json({ ok: false, code: "already_used", error: "Tokeny zostały już odebrane — nie można odpiąć" }, { status: 409 });
}
