import { NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { deleteUserAccount } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { revokeAllMobileSessions } from "@/lib/mobileSession";
import { mjson, withMobileUser } from "@/lib/mobileApi";

// DELETE /api/mobile/account — usuniecie konta z aplikacji (App Store 5.1.1(v)).
// Ten sam zakres co w panelu www (lib/auth.ts deleteUserAccount): konto, notatki,
// sprawdziany, rozmowy, historia z kalkulatora, zgody; zamowienia zostaja
// (obowiazek ksiegowy), odpiete od konta. Konto Apple: odwolanie tokenow u Apple.
// Body: { password } — konta z haslem; { confirm: "USUŃ KONTO" } — konta bez hasla (Apple/Google).
const DELETE_CONFIRM_PHRASE = "USUŃ KONTO";
const normalizePhrase = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toUpperCase();

export async function DELETE(req: NextRequest) {
  return withMobileUser(req, async (u) => {
    const user = await prisma.user.findUnique({ where: { id: u.id }, select: { id: true, password: true } });
    if (!user) return mjson({ ok: false, code: "unauthorized", error: "Konto nie istnieje" }, 401);

    const rl = rateLimit(`delete-account:${user.id}`, 5, 15 * 60_000);
    if (!rl.ok) return mjson({ ok: false, error: `Za dużo prób. Spróbuj za ${Math.ceil(rl.resetMs / 60000)} min.` }, 429);

    const body = await req.json().catch(() => ({}));
    if (user.password) {
      const password = typeof body?.password === "string" ? body.password : "";
      if (!password || !(await bcrypt.compare(password.slice(0, 200), user.password))) {
        return mjson({ ok: false, code: "wrong_password", error: "Hasło jest nieprawidłowe" }, 403);
      }
    } else {
      const confirm = typeof body?.confirm === "string" ? body.confirm : "";
      if (normalizePhrase(confirm) !== normalizePhrase(DELETE_CONFIRM_PHRASE)) {
        return mjson(
          { ok: false, code: "confirm_required", error: `Aby usunąć konto, wpisz: ${DELETE_CONFIRM_PHRASE}`, confirmPhrase: DELETE_CONFIRM_PHRASE },
          400,
        );
      }
    }

    const result = await deleteUserAccount(user.id);
    if (!result.ok) return mjson({ ok: false, error: "Nie znaleziono konta" }, 404);
    await revokeAllMobileSessions(user.id).catch(() => {});
    return mjson({ ok: true, deleted: true });
  });
}
