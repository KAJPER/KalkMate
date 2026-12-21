import { NextRequest, NextResponse } from "next/server";
import { createReadStream } from "fs";
import { Readable } from "stream";
import {
  authorizeAppDownload,
  firmwareFileInfo,
  isFreshDownload,
  parseRange,
  ticketId,
} from "@/lib/firmwareTicket";

// GET|HEAD /api/app/firmware/v<X.Y.Z>.bin?t=<bilet>
// Pobranie firmware przez aplikacje mobilna KalkMate (aktualizacja
// kalkulatora przez telefon — docs/ble-protocol.md 11.2 i 17.2). Bilet wydaje
// POST /api/device/firmware/ticket (wola kalkulator). Bez x-api-key.
//
// UWAGA: na produkcji plik podaje edge-nginx (jak dla urzadzen), a ten route
// jest zapasem (lokalnie / bez nginx). Powod: Next.js >= 16.4.5 wycina
// Content-Length z odpowiedzi route handlerow (send-response.js,
// FORBIDDEN_HEADERS) -> Transfer-Encoding: chunked. Telefon poradzi sobie
// z chunked (rozmiar zna z biletu, a przy 206 z Content-Range), ale pelne
// naglowki daje dopiero nginx — konfiguracja: website/docs/ble-firmware-download.md
// (auth_request -> GET /api/app/firmware/auth).
//
// Odpowiedz: application/octet-stream, ETag "<sha256>", Accept-Ranges: bytes,
// Range (jeden zakres) -> 206 + Content-Range, poza plikiem -> 416,
// If-Range rozny od ETag -> caly plik. Cache-Control: no-store.

const FILE_RE = /^v(\d+\.\d+\.\d+)\.bin$/;

function plain(status: number, text: string, extra: Record<string, string> = {}) {
  return new NextResponse(text, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...extra },
  });
}

async function handle(request: NextRequest, params: Promise<{ file: string }>, head: boolean) {
  const { file } = await params;
  const version = FILE_RE.exec(file)?.[1] ?? null;
  const token = new URL(request.url).searchParams.get("t");

  const info = version ? await firmwareFileInfo(version) : null;
  // Range oceniamy przed limitem (wznowienie nie zuzywa limitu pobran na bilet).
  const etag = info ? `"${info.sha256}"` : "";
  const ifRange = request.headers.get("if-range");
  const rangeHeader = ifRange && ifRange.trim() !== etag ? null : request.headers.get("range");
  const range = info ? parseRange(rangeHeader, info.size) : ({ kind: "full" } as const);

  const auth = authorizeAppDownload(request, version, token, !head && isFreshDownload(range));
  if (!auth.ok) {
    if (auth.status !== 404) console.warn(`[app/firmware] odmowa ${auth.status} (${auth.reason}) file=${file.slice(0, 40)}`);
    return plain(auth.status, auth.error);
  }
  if (!info) return plain(404, "Not found");

  const common: Record<string, string> = {
    "Content-Type": "application/octet-stream",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition": `attachment; filename="v${info.version}.bin"`,
    "Accept-Ranges": "bytes",
    ETag: etag,
    "X-Fw-Sha256": info.sha256,
  };

  if (range.kind === "unsatisfiable") {
    return plain(416, "Range not satisfiable", { "Content-Range": `bytes */${info.size}`, "Accept-Ranges": "bytes" });
  }

  const start = range.kind === "partial" ? range.start : 0;
  const end = range.kind === "partial" ? range.end : info.size - 1;
  const length = info.size === 0 ? 0 : end - start + 1;
  const headers: Record<string, string> = {
    ...common,
    // Next >= 16.4.5 i tak go wytnie (patrz komentarz wyzej) — zostawiamy dla
    // innych srodowisk/testow; rozmiar niesie tez X-Fw-Size i Content-Range.
    "Content-Length": String(length),
    "X-Fw-Size": String(info.size),
  };
  if (range.kind === "partial") headers["Content-Range"] = `bytes ${start}-${end}/${info.size}`;
  const status = range.kind === "partial" ? 206 : 200;

  if (!head && start === 0) {
    console.log(`[app/firmware] dl: device=${auth.payload.d} v=${info.version} t=${ticketId(token as string)} ${status}`);
  }
  if (head || length === 0) return new NextResponse(null, { status, headers });

  const stream = Readable.toWeb(createReadStream(info.path, { start, end })) as ReadableStream<Uint8Array>;
  return new NextResponse(stream, { status, headers });
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ file: string }> }) {
  try {
    return await handle(request, params, false);
  } catch (e) {
    console.error("[app/firmware]", e);
    return plain(500, "Server error");
  }
}

export async function HEAD(request: NextRequest, { params }: { params: Promise<{ file: string }> }) {
  try {
    return await handle(request, params, true);
  } catch (e) {
    console.error("[app/firmware HEAD]", e);
    return plain(500, "Server error");
  }
}
