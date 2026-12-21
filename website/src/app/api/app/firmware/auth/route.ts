import { NextRequest, NextResponse } from "next/server";
import { authorizeAppDownload, firmwareFileInfo, isFreshDownload, parseRange } from "@/lib/firmwareTicket";

// GET /api/app/firmware/auth?t=<bilet>&v=<X.Y.Z>
// Cel auth_request edge-nginx dla GET /api/app/firmware/v<X.Y.Z>.bin
// (konfiguracja: website/docs/ble-firmware-download.md). nginx podaje plik
// sam (Content-Length, Range, 206/416), bo Next.js >= 16.4.5 wycina
// Content-Length z odpowiedzi route handlerow.
//
// auth_request rozumie tylko 2xx (wpusc) oraz 401/403 (odmow) — kazdy inny
// kod to blad 500 po stronie nginx. Dlatego:
//   200 — bilet OK; naglowki X-Fw-Sha256 / X-Fw-Size (gdy plik istnieje)
//          nginx przepisuje do odpowiedzi (auth_request_set);
//   403 — odmowa; X-Fw-Deny: ticket|rate|unavailable mowi nginx, jaki kod
//          oddac klientowi (403 / 429 / 503).
// Brak pliku nie jest tu bledem — nginx sam odda 404 z try_files.
// Naglowek Range oryginalnego zadania (subrequest go dziedziczy) decyduje,
// czy to nowe pobranie (limit 10/bilet/dobe) czy wznowienie.

function deny(kind: "ticket" | "rate" | "unavailable") {
  return new NextResponse(null, { status: 403, headers: { "X-Fw-Deny": kind, "Cache-Control": "no-store" } });
}

export async function GET(request: NextRequest) {
  try {
    const sp = new URL(request.url).searchParams;
    const version = sp.get("v");
    const token = sp.get("t");
    const head = (request.headers.get("x-original-method") || "GET").toUpperCase() === "HEAD";

    const info = version && /^\d+\.\d+\.\d+$/.test(version) ? await firmwareFileInfo(version) : null;
    const range = info ? parseRange(request.headers.get("range"), info.size) : ({ kind: "full" } as const);
    const auth = authorizeAppDownload(request, version, token, !head && isFreshDownload(range));
    if (!auth.ok) {
      if (auth.status === 429) return deny("rate");
      if (auth.status === 503) return deny("unavailable");
      return deny("ticket");
    }
    const headers: Record<string, string> = { "Cache-Control": "no-store", "X-Fw-Device": auth.payload.d };
    if (info) {
      headers["X-Fw-Sha256"] = info.sha256;
      headers["X-Fw-Size"] = String(info.size);
    }
    return new NextResponse(null, { status: 200, headers });
  } catch (e) {
    console.error("[app/firmware/auth]", e);
    return deny("unavailable");
  }
}
