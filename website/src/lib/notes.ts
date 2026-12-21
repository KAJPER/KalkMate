// Wspolna logika notatek uzytkownika — uzywana przez panel (api/user/notes)
// i przez kalkulator (api/device/notes, zapis z fw >= 3.0.0, np. z aplikacji
// mobilnej przez BLE — docs/ble-protocol.md rozdz. 12.2 i 17.3). Jedno zrodlo
// limitow, zeby oba API sie nie rozjechaly.
//
// Limity licza dlugosc stringow JS (jednostki UTF-16) — tak samo licza
// kalkulator i aplikacje (`t` <= 60, `c` <= 4000). "Bajty" lacznie to suma
// dlugosci tytulow i tresci (historyczna semantyka panelu).
//
// Komunikaty `error` sa ASCII i krotkie (< 64 znaki) — trafiaja na OLED
// kalkulatora i do aplikacji telefonu.

import { prisma } from "@/lib/db";

export const NOTE_MAX_TITLE_LEN = 60;
export const NOTE_MAX_CONTENT_LEN = 4000;
export const NOTE_MAX_PER_USER = 50;
export const NOTE_MAX_TOTAL_BYTES = 50 * 1024; // 50 KB lacznie

export interface NoteRow {
  id: string;
  userId: string;
  title: string;
  content: string;
  position: number;
  createdAt: Date;
  updatedAt: Date;
}

export type NoteResult<T> = { ok: true; value: T } | { ok: false; status: number; error: string };

// Tryb walidacji za dlugich pol:
//  "truncate" — przycina (zachowanie panelu od poczatku, nie zmieniamy),
//  "reject"   — 400 (kalkulator/aplikacja i tak pilnuja limitow; ciche
//               uciecie tresci notatki edytowanej na telefonie byloby gorsze).
export type OverlongMode = "truncate" | "reject";

const ERR_LIMIT_COUNT = `Limit ${NOTE_MAX_PER_USER} notatek osiagniety`;
const ERR_LIMIT_BYTES = `Limit ${NOTE_MAX_TOTAL_BYTES / 1024} KB lacznie osiagniety`;
const ERR_NOT_FOUND = "Nie znaleziono";

function fail<T>(status: number, error: string): NoteResult<T> {
  return { ok: false, status, error };
}

function fitField(
  raw: unknown,
  max: number,
  mode: OverlongMode,
  label: "Tytul" | "Tresc",
): { ok: true; value: string } | { ok: false; error: string } {
  const s = raw == null ? "" : String(raw);
  if (s.length <= max) return { ok: true, value: s };
  if (mode === "truncate") return { ok: true, value: s.slice(0, max) };
  return { ok: false, error: `${label} za dluga (max ${max})` };
}

const sizeOf = (n: { title: string; content: string }) => n.title.length + n.content.length;

export async function listNotes(userId: string): Promise<NoteRow[]> {
  return prisma.note.findMany({
    where: { userId },
    orderBy: [{ position: "asc" }, { updatedAt: "desc" }],
  });
}

export async function createNote(
  userId: string,
  input: { title?: unknown; content?: unknown },
  mode: OverlongMode = "truncate",
): Promise<NoteResult<NoteRow>> {
  const t = fitField(input.title || "", NOTE_MAX_TITLE_LEN, mode, "Tytul");
  if (!t.ok) return fail(400, t.error);
  const c = fitField(input.content || "", NOTE_MAX_CONTENT_LEN, mode, "Tresc");
  if (!c.ok) return fail(400, c.error);
  const title = t.value;
  const content = c.value;

  const existing = await prisma.note.findMany({
    where: { userId },
    select: { title: true, content: true, position: true },
  });
  if (existing.length >= NOTE_MAX_PER_USER) return fail(400, ERR_LIMIT_COUNT);
  const totalBytes = existing.reduce((s, n) => s + sizeOf(n), 0);
  if (totalBytes + title.length + content.length > NOTE_MAX_TOTAL_BYTES) return fail(400, ERR_LIMIT_BYTES);

  const maxPos = existing.reduce((m, n) => Math.max(m, n.position), -1);
  const note = await prisma.note.create({
    data: { userId, title, content, position: maxPos + 1 },
  });
  return { ok: true, value: note };
}

export async function updateNote(
  userId: string,
  idRaw: unknown,
  input: { title?: unknown; content?: unknown; position?: unknown },
  mode: OverlongMode = "truncate",
  opts: { allowPosition?: boolean } = {},
): Promise<NoteResult<NoteRow>> {
  const id = typeof idRaw === "string" ? idRaw : idRaw == null ? "" : String(idRaw);
  if (!id) return fail(404, ERR_NOT_FOUND);
  const note = await prisma.note.findUnique({ where: { id } });
  if (!note || note.userId !== userId) return fail(404, ERR_NOT_FOUND);

  const updates: { title?: string; content?: string; position?: number } = {};
  if (typeof input.title === "string") {
    const t = fitField(input.title, NOTE_MAX_TITLE_LEN, mode, "Tytul");
    if (!t.ok) return fail(400, t.error);
    updates.title = t.value;
  }
  if (typeof input.content === "string") {
    const c = fitField(input.content, NOTE_MAX_CONTENT_LEN, mode, "Tresc");
    if (!c.ok) return fail(400, c.error);
    updates.content = c.value;
  }
  if (opts.allowPosition !== false && typeof input.position === "number" && Number.isFinite(input.position)) {
    updates.position = input.position;
  }

  if ("content" in updates || "title" in updates) {
    const others = await prisma.note.findMany({
      where: { userId, NOT: { id } },
      select: { title: true, content: true },
    });
    const otherBytes = others.reduce((s, n) => s + sizeOf(n), 0);
    const newSize = (updates.title ?? note.title).length + (updates.content ?? note.content).length;
    if (otherBytes + newSize > NOTE_MAX_TOTAL_BYTES) return fail(400, ERR_LIMIT_BYTES);
  }

  const updated = await prisma.note.update({ where: { id }, data: updates });
  return { ok: true, value: updated };
}

export async function deleteNote(userId: string, idRaw: unknown): Promise<NoteResult<true>> {
  const id = typeof idRaw === "string" ? idRaw : "";
  if (!id) return fail(404, ERR_NOT_FOUND);
  const note = await prisma.note.findUnique({ where: { id }, select: { userId: true } });
  if (!note || note.userId !== userId) return fail(404, ERR_NOT_FOUND);
  await prisma.note.delete({ where: { id } });
  return { ok: true, value: true };
}

// Ksztalt notatki w odpowiedziach API urzadzenia (jak GET /api/device/notes).
export function deviceNoteView(n: NoteRow) {
  return { id: n.id, title: n.title, content: n.content, position: n.position, updatedAt: n.updatedAt };
}
