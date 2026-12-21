import { NextRequest, NextResponse } from "next/server";
import { getAdminIdentity, requireAdminAuth } from "@/lib/admin-auth";
import { apnsConfigured, apnsDefaultEnv, isValidDeviceToken } from "@/lib/apns";
import {
  PUSH_EVENT_LABELS, PUSH_EVENT_TYPES, adminUserKey, listPushDevices, registerPushDevice,
  unregisterPushDevice, updatePushDeviceEvents,
} from "@/lib/adminPush";

// Rejestracja telefonu z aplikacji admina (ios/) do powiadomien push (APNs).
// Wszystko w kontekscie zalogowanej osoby (wlasciciel albo moderator) —
// cudzych urzadzen nie widac i nie da sie ich zmienic.
//
//   GET    -> { configured, defaultEnv, eventTypes: [{type, label}], devices: [...] }
//   POST   { token, label?, env?: "sandbox"|"production", events?: string[] } -> { device }
//          (ponowna rejestracja bez events zachowuje dotychczasowe ustawienia)
//   PATCH  { token, events: string[] } -> { device }
//   DELETE { token } albo ?token=... -> { removed }

async function who(request: NextRequest): Promise<{ user: string } | NextResponse> {
  const authErr = await requireAdminAuth(request);
  if (authErr) return authErr;
  const identity = await getAdminIdentity(request);
  if (!identity) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return { user: adminUserKey(identity) };
}

function badToken() {
  return NextResponse.json({ error: "Nieprawidłowy token urządzenia (hex z APNs)" }, { status: 400 });
}

export async function GET(request: NextRequest) {
  const w = await who(request);
  if (w instanceof NextResponse) return w;
  const devices = await listPushDevices(w.user);
  return NextResponse.json({
    configured: apnsConfigured(),
    defaultEnv: apnsDefaultEnv(),
    eventTypes: PUSH_EVENT_TYPES.map((type) => ({ type, label: PUSH_EVENT_LABELS[type] })),
    devices,
  });
}

export async function POST(request: NextRequest) {
  const w = await who(request);
  if (w instanceof NextResponse) return w;
  const body = await request.json().catch(() => ({}));
  if (!isValidDeviceToken(body?.token)) return badToken();
  const device = await registerPushDevice({
    token: body.token, label: body.label, env: body.env, events: body.events, platform: body.platform, adminUser: w.user,
  });
  return NextResponse.json({ ok: true, configured: apnsConfigured(), device });
}

export async function PATCH(request: NextRequest) {
  const w = await who(request);
  if (w instanceof NextResponse) return w;
  const body = await request.json().catch(() => ({}));
  if (!isValidDeviceToken(body?.token)) return badToken();
  if (!Array.isArray(body?.events)) return NextResponse.json({ error: "Brak listy events" }, { status: 400 });
  const device = await updatePushDeviceEvents(body.token, w.user, body.events);
  if (!device) return NextResponse.json({ error: "Nie znaleziono urządzenia" }, { status: 404 });
  return NextResponse.json({ ok: true, device });
}

export async function DELETE(request: NextRequest) {
  const w = await who(request);
  if (w instanceof NextResponse) return w;
  const body = await request.json().catch(() => ({}));
  const token = typeof body?.token === "string" ? body.token : request.nextUrl.searchParams.get("token");
  if (!isValidDeviceToken(token)) return badToken();
  const removed = await unregisterPushDevice(token, w.user);
  return NextResponse.json({ ok: true, removed });
}
