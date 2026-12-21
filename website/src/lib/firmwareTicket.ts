// Bilet pobrania firmware dla aplikacji mobilnej KalkMate (aktualizacja
// kalkulatora przez telefon — docs/ble-protocol.md rozdz. 11.2 i 17.2).
//
// Przeplyw: aplikacja prosi kalkulator o `fw.ticket` -> kalkulator (Wi-Fi albo
// tunel przez telefon, uwierzytelniony tokenem urzadzenia) wola
// POST /api/device/firmware/ticket -> dostaje url z biletem -> aplikacja
// pobiera GET /api/app/firmware/v<X.Y.Z>.bin?t=<bilet> zwyklym klientem HTTP
// (bez x-api-key, bez zadnych sekretow w aplikacji).
//
// Bilet: base64url(JSON {d: deviceId, v: wersja, e: exp (Unix s)}) + "." +
// base64url(HMAC-SHA256(FW_TICKET_SECRET, czesc1)). Waznosc 24 h. Bilet daje
// tylko prawo pobrania JEDNEJ wersji binarki (ktora i tak jest podpisana
// ECDSA i weryfikowana przez kalkulator) — nie jest dowodem tozsamosci.

import type { NextRequest } from "next/server";
import { createHash, createHmac, timingSafeEqual } from "crypto";
import { createReadStream } from "fs";
import { stat } from "fs/promises";
import path from "path";
import { binPath, firmwareDir, isStrictVersion } from "@/lib/firmwareChannels";
import { normalizeDeviceId } from "@/lib/device-auth";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const TICKET_TTL_S = 24 * 60 * 60;
const MIN_SECRET_BYTES = 32;

// === Sekret ===

// FW_TICKET_SECRET: >= 32 bajty losowe (np. `openssl rand -hex 32`). Brak albo
// za krotki = funkcja wylaczona (null) — bilet nie zostanie wydany (503).
export function ticketSecret(): Buffer | null {
  const raw = process.env.FW_TICKET_SECRET || "";
  const buf = Buffer.from(raw, "utf8");
  return buf.length >= MIN_SECRET_BYTES ? buf : null;
}

// === Kodowanie ===

export interface TicketPayload {
  d: string; // Device ID (12 hex)
  v: string; // wersja X.Y.Z
  e: number; // wygasniecie, Unix s
}

const b64url = (b: Buffer) => b.toString("base64url");

function mac(secret: Buffer, part: string): Buffer {
  return createHmac("sha256", secret).update(part, "utf8").digest();
}

export function signTicket(p: TicketPayload, secret: Buffer): string {
  const part = b64url(Buffer.from(JSON.stringify({ d: p.d, v: p.v, e: p.e }), "utf8"));
  return `${part}.${b64url(mac(secret, part))}`;
}

export type TicketCheck =
  | { ok: true; payload: TicketPayload }
  | { ok: false; reason: "format" | "signature" | "expired" | "payload" };

const TICKET_RE = /^[A-Za-z0-9_-]{8,256}\.[A-Za-z0-9_-]{43}$/;

// Weryfikacja w stalym czasie (timingSafeEqual na 32 B HMAC). Najpierw podpis,
// potem tresc — tresc niepodpisana nigdy nie jest interpretowana.
export function verifyTicket(token: string | null | undefined, secret: Buffer, nowS = Math.floor(Date.now() / 1000)): TicketCheck {
  if (typeof token !== "string" || !TICKET_RE.test(token)) return { ok: false, reason: "format" };
  const [part, sig] = token.split(".");
  const got = Buffer.from(sig, "base64url");
  const want = mac(secret, part);
  if (got.length !== want.length || !timingSafeEqual(got, want)) return { ok: false, reason: "signature" };
  let p: unknown;
  try {
    p = JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
  } catch {
    return { ok: false, reason: "payload" };
  }
  const o = p as Partial<TicketPayload> | null;
  if (!o || typeof o !== "object" || !normalizeDeviceId(o.d) || !isStrictVersion(o.v) || typeof o.e !== "number" || !Number.isFinite(o.e)) {
    return { ok: false, reason: "payload" };
  }
  if (o.e <= nowS) return { ok: false, reason: "expired" };
  return { ok: true, payload: { d: o.d as string, v: o.v as string, e: o.e } };
}

// Skrot biletu do kluczy limitow / logow (nie logujemy samego biletu).
export function ticketId(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex").slice(0, 16);
}

// === Plik binarki: rozmiar + SHA-256 (cache per wersja) ===

export interface FirmwareFileInfo {
  version: string;
  path: string;
  size: number;
  sha256: string; // 64 hex
  mtimeMs: number;
}

const _infoCache = new Map<string, FirmwareFileInfo>();

// Sciezka v<X.Y.Z>.bin tylko dla poprawnej wersji i wewnatrz firmwareDir()
// (anty path-traversal jak w download/[version]).
export function safeBinPath(version: string): string | null {
  if (!/^\d+\.\d+\.\d+$/.test(version) || !isStrictVersion(version)) return null;
  const p = path.resolve(binPath(version));
  return p.startsWith(path.resolve(firmwareDir()) + path.sep) ? p : null;
}

function sha256File(p: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = createHash("sha256");
    createReadStream(p)
      .on("data", (c) => h.update(c))
      .on("error", reject)
      .on("end", () => resolve(h.digest("hex")));
  });
}

// null = brak pliku. Cache uniewaznia zmiana rozmiaru/mtime (np. podmiana
// binarki tej samej wersji na serwerze — nie powinno sie zdarzac, ale wtedy
// ETag/sha256 musza sie zmienic).
export async function firmwareFileInfo(version: string): Promise<FirmwareFileInfo | null> {
  const p = safeBinPath(version);
  if (!p) return null;
  let st;
  try {
    st = await stat(p);
  } catch {
    return null;
  }
  if (!st.isFile()) return null;
  const hit = _infoCache.get(version);
  if (hit && hit.path === p && hit.size === st.size && hit.mtimeMs === st.mtimeMs) return hit;
  const info: FirmwareFileInfo = { version, path: p, size: st.size, sha256: await sha256File(p), mtimeMs: st.mtimeMs };
  _infoCache.set(version, info);
  return info;
}

// === Range (RFC 9110, tylko jeden zakres "bytes=") ===

export type RangeResult =
  | { kind: "full" }
  | { kind: "partial"; start: number; end: number } // end wlacznie
  | { kind: "unsatisfiable" };

// Wiele zakresow / inne jednostki / bledna skladnia = caly plik (wolno
// zignorowac Range). Zakres poza plikiem = 416.
export function parseRange(header: string | null, size: number): RangeResult {
  if (!header) return { kind: "full" };
  const m = /^\s*bytes\s*=\s*(\d*)\s*-\s*(\d*)\s*$/i.exec(header);
  if (!m || (m[1] === "" && m[2] === "")) return { kind: "full" };
  if (m[1] === "") {
    // sufiks: ostatnie N bajtow
    const nBytes = Number(m[2]);
    if (!Number.isSafeInteger(nBytes) || nBytes <= 0 || size === 0) return { kind: "unsatisfiable" };
    return { kind: "partial", start: Math.max(0, size - nBytes), end: size - 1 };
  }
  const start = Number(m[1]);
  const end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
  if (!Number.isSafeInteger(start) || start >= size) return { kind: "unsatisfiable" };
  if (!Number.isSafeInteger(end) || end < start) return { kind: "full" };
  return { kind: "partial", start, end };
}

// Czy zadanie jest "nowym pobraniem" (od poczatku pliku) — do limitu
// pobran na bilet; wznowienia (Range od offsetu > 0) licza sie tylko do
// limitu godzinowego.
export function isFreshDownload(range: RangeResult): boolean {
  if (range.kind === "full") return true;
  return range.kind === "partial" && range.start === 0;
}

// === Adres pobrania ===

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://kalkmate.pl";
// Hosty API urzadzen (fw >= 2.1.0 laczy sie przez api.kalkmate.pl). Tylko ta
// lista — nigdy echo dowolnego Host. Wspolne z firmware/check.
const DEVICE_API_HOSTS: Record<string, string> = {
  "api.kalkmate.pl": "https://api.kalkmate.pl",
};

export function deviceBaseUrlForHost(host: string | null): string {
  const h = (host || "").toLowerCase().split(":")[0];
  return DEVICE_API_HOSTS[h] ?? APP_URL;
}

export function appDownloadUrl(base: string, version: string, ticket: string): string {
  return `${base}/api/app/firmware/v${version}.bin?t=${encodeURIComponent(ticket)}`;
}

// === Autoryzacja pobrania przez aplikacje ===
//
// Wspolna dla GET /api/app/firmware/v<X.Y.Z>.bin (Next — zapas / lokalnie) i
// GET /api/app/firmware/auth (cel auth_request edge-nginx — produkcja, bo
// Next wycina Content-Length; patrz website/docs/ble-firmware-download.md).
//
// Limity (docs/ble-protocol.md 17.2):
//  - zadanie bez poprawnego biletu: 120/h per IP (anty zgadywanie),
//  - z poprawnym biletem: 120/h per Device ID z biletu (nie per IP — telefony
//    w sieciach komorkowych za CGNAT) + 10 "nowych pobran" (od bajtu 0) na
//    bilet na dobe; wznowienia (Range od offsetu > 0) licza sie tylko do
//    limitu godzinowego, zeby zerwane pobieranie w tle dalo sie dokonczyc.

export const APP_FW_HOURLY = 120;
export const APP_FW_PER_TICKET_DAILY = 10;

export type AppDownloadAuth =
  | { ok: true; payload: TicketPayload }
  | { ok: false; status: 403 | 404 | 429 | 503; error: string; reason: string };

export function authorizeAppDownload(
  req: NextRequest,
  version: string | null,
  token: string | null,
  fresh: boolean,
): AppDownloadAuth {
  const secret = ticketSecret();
  if (!secret) return { ok: false, status: 503, error: "Unavailable", reason: "no-secret" };

  const denyFromIp = (reason: string, status: 403 | 404 = 403, error = "Forbidden"): AppDownloadAuth => {
    const rl = rateLimit(`appfw:ip:${clientIp(req)}`, APP_FW_HOURLY, 60 * 60_000);
    if (!rl.ok) return { ok: false, status: 429, error: "Too many requests", reason: "ip-limit" };
    return { ok: false, status, error, reason };
  };

  if (!version || !safeBinPath(version)) return denyFromIp("version", 404, "Not found");
  const chk = verifyTicket(token, secret);
  if (!chk.ok) return denyFromIp(chk.reason);
  if (chk.payload.v !== version) return denyFromIp("version-mismatch");

  const hourly = rateLimit(`appfw:d:${chk.payload.d}`, APP_FW_HOURLY, 60 * 60_000);
  if (!hourly.ok) return { ok: false, status: 429, error: "Too many requests", reason: "device-limit" };
  if (fresh) {
    const perTicket = rateLimit(`appfw:t:${ticketId(token as string)}`, APP_FW_PER_TICKET_DAILY, 24 * 60 * 60_000);
    if (!perTicket.ok) return { ok: false, status: 429, error: "Too many requests", reason: "ticket-limit" };
  }
  return { ok: true, payload: chk.payload };
}
