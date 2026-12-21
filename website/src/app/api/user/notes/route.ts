import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { createNote, deleteNote, listNotes, updateNote } from "@/lib/notes";

// Limity i walidacja wspolne z /api/device/notes — patrz lib/notes.ts.

async function getUser() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) return null;
  return await prisma.user.findUnique({ where: { email: session.user.email } });
}

// GET /api/user/notes — lista wszystkich notatek
export async function GET() {
  const user = await getUser();
  if (!user) return NextResponse.json({ ok: false, error: "Nie zalogowany" }, { status: 401 });

  if (!prisma.note) return NextResponse.json({ ok: true, notes: [] });

  const notes = await listNotes(user.id);
  return NextResponse.json({ ok: true, notes });
}

// POST /api/user/notes — utworzenie notatki
// Body: { title, content }
export async function POST(req: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ ok: false, error: "Nie zalogowany" }, { status: 401 });

  const body = await req.json();
  const r = await createNote(user.id, { title: body?.title, content: body?.content }, "truncate");
  if (!r.ok) return NextResponse.json({ ok: false, error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true, note: r.value });
}

// PUT /api/user/notes — update
// Body: { id, title?, content?, position? }
export async function PUT(req: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ ok: false, error: "Nie zalogowany" }, { status: 401 });

  const body = await req.json();
  const r = await updateNote(user.id, String(body?.id || ""), body ?? {}, "truncate");
  if (!r.ok) return NextResponse.json({ ok: false, error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true, note: r.value });
}

// DELETE /api/user/notes?id=...
export async function DELETE(req: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ ok: false, error: "Nie zalogowany" }, { status: 401 });

  const url = new URL(req.url);
  const id = url.searchParams.get("id");
  if (!id) return NextResponse.json({ ok: false, error: "Brak id" }, { status: 400 });

  const r = await deleteNote(user.id, id);
  if (!r.ok) return NextResponse.json({ ok: false, error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true });
}
