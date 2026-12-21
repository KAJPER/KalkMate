import { NextRequest } from "next/server";
import { mobileProfile, updateProfileName } from "@/lib/mobileAccount";
import { mjson, withMobileUser } from "@/lib/mobileApi";

// GET /api/mobile/me — profil: e-mail, imie, saldo tokenow, sposoby logowania.
export async function GET(req: NextRequest) {
  return withMobileUser(req, async (u) => {
    const profile = await mobileProfile(u.id);
    if (!profile) return mjson({ ok: false, code: "unauthorized", error: "Konto nie istnieje" }, 401);
    return mjson({ ok: true, user: profile });
  });
}

// PATCH /api/mobile/me — { name }
export async function PATCH(req: NextRequest) {
  return withMobileUser(req, async (u) => {
    const body = await req.json().catch(() => null);
    const r = await updateProfileName(u.id, body?.name);
    if (!r.ok) return mjson({ ok: false, error: r.error }, 400);
    return mjson({ ok: true, user: await mobileProfile(u.id) });
  });
}
