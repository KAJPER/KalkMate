import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { canUserAccessCapture, isSafeFilename, readCapture } from "@/lib/captures";
import { mjson, withMobileUser } from "@/lib/mobileApi";

// GET /api/mobile/captures/<plik> — JPEG zdjecia zadania (pole `photo` z /api/mobile/solves).
// Dostep jak w panelu www: tylko zdjecia nalezace do zalogowanego konta.
export async function GET(req: NextRequest, { params }: { params: Promise<{ filename: string }> }) {
  return withMobileUser(req, async (u) => {
    const { filename } = await params;
    const notFound = () => mjson({ ok: false, code: "not_found", error: "Nie ma już tego zdjęcia." }, 404);
    if (!isSafeFilename(filename)) return notFound();
    const allowed = await canUserAccessCapture(u.id, filename, async (deviceId) =>
      !!(await prisma.device.findFirst({ where: { userId: u.id, deviceId }, select: { id: true } })));
    if (!allowed) return notFound(); // cudze i nieistniejace wygladaja tak samo
    const buf = await readCapture(filename);
    if (!buf) return notFound();
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "image/jpeg",
        "Content-Length": String(buf.length),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  });
}
