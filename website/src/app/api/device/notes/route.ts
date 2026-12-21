import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { verifyDeviceAuth, checkDeviceApiKey, isDeviceAuthStrict } from "@/lib/device-auth";
import { rateLimit } from "@/lib/rate-limit";
import { parseTransport, recordDeviceTransport } from "@/lib/deviceTransport";
import { createNote, deleteNote, deviceNoteView, updateNote } from "@/lib/notes";

// GET /api/device/notes
// Headers: x-api-key + (x-device-id + x-device-token [paired] LUB x-license-key [legacy])
// Bez zmian dla starego firmware (fw < 3.0.0 zna tylko GET). Pole "id" notatki
// firmware >= 3.0.0 zapisuje w /notes.json jako "i" (docs/ble-protocol.md 12.2).
export async function GET(request: NextRequest) {
  try {
    if (!checkDeviceApiKey(request)) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    let userId: string | null = null;
    let deviceHasToken = false;

    const deviceIdHeader = request.headers.get("x-device-id");
    if (deviceIdHeader) {
      const auth = await verifyDeviceAuth(request);
      if (!auth.ok) {
        return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
      }
      const dev = await prisma.device.findUnique({
        where: { deviceId: auth.deviceId },
        select: { userId: true },
      });
      if (dev?.userId) userId = dev.userId;
      deviceHasToken = auth.hasToken;
    }

    // Fallback: license header (legacy — nie wymaga tokenu urządzenia).
    // Audyt 2026-10-16: tylko dla urzadzen BEZ tokenu w bazie i tylko w trybie
    // przejsciowym (DEVICE_AUTH_STRICT !== "1") — inaczej sam (publiczny)
    // api key + kod licencji dawal dostep do notatek wlasciciela licencji.
    if (!userId && !deviceHasToken && !isDeviceAuthStrict()) {
      const licenseKey = request.headers.get("x-license-key")?.trim().toLowerCase();
      if (licenseKey) {
        const license = await prisma.license.findUnique({ where: { code: licenseKey } });
        if (license?.claimedByUserId) userId = license.claimedByUserId;
      }
    }

    if (!userId) {
      return NextResponse.json({ ok: true, notes: [], userClaimed: false });
    }

    const notes = await prisma.note.findMany({
      where: { userId },
      orderBy: [{ position: "asc" }, { updatedAt: "desc" }],
      select: { id: true, title: true, content: true, position: true, updatedAt: true },
    });

    return NextResponse.json({ ok: true, notes, userClaimed: true });
  } catch (e) {
    console.error("[device/notes]", e);
    return NextResponse.json({ ok: false, error: "Server error" }, { status: 500 });
  }
}

// === Zapis notatek przez urzadzenie (fw >= 3.0.0) =========================
// docs/ble-protocol.md 12.2 i 17.3 — edycja notatek z aplikacji mobilnej
// (BLE -> kalkulator -> Wi-Fi albo tunel przez telefon -> tutaj).
//
//   POST   {title, content}          -> {ok, note:{id,title,content,position,updatedAt}}
//   PUT    {id, title?, content?}    -> {ok, note}
//   DELETE ?id=                      -> {ok}
//
// Auth: verifyDeviceAuth z tokenem urzadzenia WYMAGANYM zawsze (bez fallbacku
// x-license-key i bez trybu przejsciowego). Urzadzenie bez konta -> 409 —
// kalkulator edytuje wtedy plik lokalnie (mode "local").
// Limity jak panel (lib/notes.ts: tytul 60, tresc 4000, 50 notatek, 50 KB);
// za dlugie pola -> 400 (nie przycinamy po cichu). Bledy ASCII < 64 znaki.

const MAX_WRITE_BODY_BYTES = 16 * 1024; // 4000 jednostek UTF-16 -> <= 12 KB UTF-8 + JSON
const NOT_CLAIMED = "Urzadzenie niepolaczone z kontem";

type WriteCtx = { ok: true; deviceId: string; userId: string } | { ok: false; res: NextResponse };

function err(status: number, error: string) {
  return NextResponse.json({ ok: false, error }, { status });
}

async function authorizeWrite(request: NextRequest): Promise<WriteCtx> {
  const auth = await verifyDeviceAuth(request);
  if (!auth.ok) return { ok: false, res: err(auth.status, auth.error) };
  if (!auth.hasToken) return { ok: false, res: err(401, "Device token required") };
  const rl = rateLimit(`devnotes:w:${auth.deviceId}`, 60, 10 * 60_000);
  if (!rl.ok) return { ok: false, res: err(429, "Too many requests") };
  recordDeviceTransport(auth.deviceId, parseTransport(request)).catch((e) =>
    console.error("[device/notes] transport update fail:", e));
  if (!auth.userId) return { ok: false, res: err(409, NOT_CLAIMED) };
  return { ok: true, deviceId: auth.deviceId, userId: auth.userId };
}

async function readBody(request: NextRequest): Promise<Record<string, unknown> | NextResponse> {
  const len = Number(request.headers.get("content-length") || 0);
  if (len > MAX_WRITE_BODY_BYTES) return err(413, "Body too large");
  const text = await request.text().catch(() => "");
  if (Buffer.byteLength(text, "utf8") > MAX_WRITE_BODY_BYTES) return err(413, "Body too large");
  try {
    const v = JSON.parse(text);
    if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch {
    // ponizej
  }
  return err(400, "Bad JSON");
}

const isOptString = (v: unknown) => v === undefined || v === null || typeof v === "string";

export async function POST(request: NextRequest) {
  try {
    const ctx = await authorizeWrite(request);
    if (!ctx.ok) return ctx.res;
    const body = await readBody(request);
    if (body instanceof NextResponse) return body;
    if (!isOptString(body.title) || !isOptString(body.content)) return err(400, "Bad title/content");
    const r = await createNote(ctx.userId, { title: body.title ?? "", content: body.content ?? "" }, "reject");
    if (!r.ok) return err(r.status, r.error);
    return NextResponse.json({ ok: true, note: deviceNoteView(r.value) });
  } catch (e) {
    console.error("[device/notes POST]", e);
    return err(500, "Server error");
  }
}

export async function PUT(request: NextRequest) {
  try {
    const ctx = await authorizeWrite(request);
    if (!ctx.ok) return ctx.res;
    const body = await readBody(request);
    if (body instanceof NextResponse) return body;
    if (typeof body.id !== "string" || !body.id) return err(400, "Brak id");
    if (!isOptString(body.title) || !isOptString(body.content)) return err(400, "Bad title/content");
    const r = await updateNote(
      ctx.userId,
      body.id,
      { title: body.title ?? undefined, content: body.content ?? undefined },
      "reject",
      { allowPosition: false },
    );
    if (!r.ok) return err(r.status, r.error);
    return NextResponse.json({ ok: true, note: deviceNoteView(r.value) });
  } catch (e) {
    console.error("[device/notes PUT]", e);
    return err(500, "Server error");
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const ctx = await authorizeWrite(request);
    if (!ctx.ok) return ctx.res;
    const id = new URL(request.url).searchParams.get("id");
    if (!id) return err(400, "Brak id");
    const r = await deleteNote(ctx.userId, id);
    if (!r.ok) return err(r.status, r.error);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[device/notes DELETE]", e);
    return err(500, "Server error");
  }
}
