import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAdminIdentity, requireAdminAuth } from "@/lib/admin-auth";
import { bumpSessionVersion, deleteUserAccount, normalizeEmail, EMAIL_RE } from "@/lib/auth";

// Limity recznego doladowania. Kolumna User.tokenBalance to INTEGER, a Prisma
// odczytuje ja jako INT — saldo > ~2,1 mld wywala KAZDY odczyt (panel AI,
// statystyki, /api/device/solve). 2026-12-17: literowka (biliard tokenow)
// zablokowala konto i strone statystyk, a blad 500 zachecal do ponownego klikania.
const MAX_ADMIN_TOPUP = 1_000_000_000;   // na jedna operacje (+/-)
const MAX_TOKEN_BALANCE = 2_000_000_000; // gorna granica salda

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authErr = await requireAdminAuth(request); if (authErr) return authErr;
  try {
    const { id } = await params;
    const body = await request.json();
    const { action, data } = body;

    if (action === "updateSubscription") {
      // Model tokenowy (2026-10): subskrypcje wycofane — status Subscription
      // nie wplywa juz na dostep do AI. Uzyj "addTokens".
      return NextResponse.json(
        { error: "Subskrypcje zostały wycofane — dostęp do AI działa na tokenach. Użyj doładowania tokenów." },
        { status: 410 }
      );
    }

    if (action === "updateUser") {
      // Update user details. E-mail malymi literami (tak zapisuje rejestracja
      // i szuka logowanie). Odpowiedz bez hasha hasla.
      const email = data?.email !== undefined ? normalizeEmail(data.email) : undefined;
      if (email !== undefined && !EMAIL_RE.test(email)) {
        return NextResponse.json({ error: "Nieprawidłowy adres email" }, { status: 400 });
      }
      // Zmiana e-maila = mozliwe przejecie konta (potem "nie pamietam hasla" na nowy adres).
      // Tylko wlasciciel panelu; po zmianie wylogowujemy wszystkie sesje klienta.
      let emailChanged = false;
      if (email !== undefined) {
        const current = await prisma.user.findUnique({ where: { id }, select: { email: true } });
        emailChanged = !!current && current.email !== email;
        if (emailChanged && (await getAdminIdentity(request))?.moderator) {
          return NextResponse.json({ error: "Zmianę e-maila klienta może zrobić tylko właściciel panelu" }, { status: 403 });
        }
      }
      try {
        const updated = await prisma.user.update({
          where: { id },
          data: {
            ...(data.name !== undefined && { name: data.name }),
            ...(email !== undefined && { email }),
          },
          select: { id: true, email: true, name: true, emailVerified: true, image: true, createdAt: true, updatedAt: true },
        });
        if (emailChanged) await bumpSessionVersion(id);
        return NextResponse.json({ success: true, user: updated });
      } catch (e: unknown) {
        if ((e as { code?: string } | null)?.code === "P2002") {
          return NextResponse.json({ error: "Ten email jest już używany przez inne konto" }, { status: 409 });
        }
        throw e;
      }
    }

    if (action === "addTokens") {
      // Reczne doladowanie/korekta tokenow AI przez admina (np. reklamacja,
      // niedoliczona platnosc). tokenBalance nie jest w Prisma schemie.
      const tokens = Number(data?.tokens);
      if (!Number.isSafeInteger(tokens) || tokens === 0) {
        return NextResponse.json({ error: "Nieprawidłowa liczba tokenów" }, { status: 400 });
      }
      if (Math.abs(tokens) > MAX_ADMIN_TOPUP) {
        return NextResponse.json(
          { error: `Za duża liczba — jednorazowo maks. ${MAX_ADMIN_TOPUP.toLocaleString("pl-PL")} tokenów.` },
          { status: 400 }
        );
      }
      // Odczyt przez CAST AS TEXT: dziala nawet, gdyby w bazie zostalo za duze saldo.
      const before = await prisma.$queryRaw<{ b: string | null }[]>`
        SELECT CAST(COALESCE("tokenBalance", 0) AS TEXT) AS "b" FROM "User" WHERE "id" = ${id} LIMIT 1
      `;
      if (!before.length) return NextResponse.json({ error: "Nie ma takiego użytkownika" }, { status: 404 });
      if (tokens > 0 && Number(before[0].b ?? 0) + tokens > MAX_TOKEN_BALANCE) {
        return NextResponse.json(
          { error: `Saldo przekroczyłoby limit ${MAX_TOKEN_BALANCE.toLocaleString("pl-PL")} tokenów.` },
          { status: 400 }
        );
      }
      await prisma.$executeRaw`
        UPDATE "User" SET "tokenBalance" = MIN(${MAX_TOKEN_BALANCE}, MAX(0, COALESCE("tokenBalance", 0) + ${tokens})) WHERE "id" = ${id}
      `;
      const rows = await prisma.$queryRaw<{ b: string | null }[]>`
        SELECT CAST(COALESCE("tokenBalance", 0) AS TEXT) AS "b" FROM "User" WHERE "id" = ${id} LIMIT 1
      `;
      return NextResponse.json({ success: true, tokenBalance: Number(rows[0]?.b ?? 0) });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (error) {
    console.error("Failed to update user:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authErr = await requireAdminAuth(request); if (authErr) return authErr;
  try {
    const { id } = await params;

    // Wczesniej prisma.user.delete — Order.userId ma w bazie ON DELETE
    // CASCADE, wiec usuniecie konta kasowalo tez OPLACONE zamowienia (dane
    // ksiegowe). deleteUserAccount odpina zamowienia (zostaja), czysci tokeny,
    // zgody, jezyk newslettera i historie z kalkulatora (lib/auth.ts).
    const result = await deleteUserAccount(id);
    if (!result.ok) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to delete user:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
