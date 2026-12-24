import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { clientIp } from "@/lib/rate-limit";
import { findOwnedDevice, listUserDevices, pairUserDevice, renameUserDevice, unpairUserDevice } from "@/lib/userDevices";

// Logika (parowanie z limitami prob, odpinanie, lista) w lib/userDevices.ts —
// wspolna z aplikacja mobilna (/api/mobile/devices).

async function getUser() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) return null;
  return await prisma.user.findUnique({ where: { email: session.user.email } });
}

// GET /api/user/devices — lista sparowanych urzadzen + status licencji konta
export async function GET() {
  const user = await getUser();
  if (!user) return NextResponse.json({ ok: false, error: "Nie zalogowany" }, { status: 401 });
  return NextResponse.json({ ok: true, ...(await listUserDevices(user.id)) });
}

// POST /api/user/devices — sparuj device (body: { deviceId, unlockCode })
// Wymaga: unlockCode pasuje do zapisanego przez kalkulator (POST /api/device/register).
export async function POST(req: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ ok: false, error: "Nie zalogowany" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const r = await pairUserDevice(user.id, body?.deviceId, body?.unlockCode, clientIp(req));
  if (!r.ok) {
    return NextResponse.json({ ok: false, ...(r.code ? { code: r.code } : {}), ...(r.availableAt ? { availableAt: r.availableAt } : {}), error: r.error }, { status: r.status });
  }
  return NextResponse.json({ ok: true, device: r.device, action: r.action, tokensGranted: r.tokensGranted, ...(r.tokenBalance !== undefined ? { tokenBalance: r.tokenBalance } : {}) });
}

// PATCH /api/user/devices?deviceId=... — zmien ustawienia urzadzenia
// Body: { name: string } — nazwa w panelu ("" = domyslna) albo { promptMode: "matura" | "raw" }
// "matura" (default) — system prompt pod zadania CKE
// "raw" — bez ograniczenia do przedmiotow maturalnych (np. elektronika)
export async function PATCH(req: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ ok: false, error: "Nie zalogowany" }, { status: 401 });

  const url = new URL(req.url);
  const deviceId = (url.searchParams.get("deviceId") || "").trim().toUpperCase();
  if (!deviceId) return NextResponse.json({ ok: false, error: "Brak deviceId" }, { status: 400 });

  const body = await req.json().catch(() => ({}));
  if (body?.name !== undefined) {
    const r = await renameUserDevice(user.id, deviceId, body.name);
    return r.ok
      ? NextResponse.json({ ok: true, name: r.name })
      : NextResponse.json({ ok: false, error: r.error }, { status: r.status });
  }
  const promptMode = String(body?.promptMode || "").trim().toLowerCase();
  if (promptMode !== "matura" && promptMode !== "raw") {
    return NextResponse.json(
      { ok: false, error: "Nieprawidlowy promptMode (matura/raw)" },
      { status: 400 }
    );
  }

  const device = await findOwnedDevice(user.id, deviceId);
  if (!device) {
    return NextResponse.json({ ok: false, error: "Nie znaleziono" }, { status: 404 });
  }

  // promptMode nie ma w Prisma schemie wiec raw SQL. "matura" zapisujemy
  // jako NULL zeby pozbyc sie szumu (NULL = default).
  const stored = promptMode === "raw" ? "raw" : null;
  await prisma.$executeRaw`
    UPDATE "Device" SET "promptMode" = ${stored} WHERE "id" = ${device.id}
  `;

  return NextResponse.json({ ok: true, promptMode });
}

// DELETE /api/user/devices?deviceId=... — odepnij urzadzenie
export async function DELETE(req: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ ok: false, error: "Nie zalogowany" }, { status: 401 });
  const url = new URL(req.url);
  const r = await unpairUserDevice(user.id, url.searchParams.get("deviceId"));
  if (!r.ok) return NextResponse.json({ ok: false, error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true });
}
