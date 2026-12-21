import { NextRequest, NextResponse } from "next/server";
import { readFile } from "fs/promises";
import path from "path";
import { prisma } from "@/lib/db";
import { verifyDeviceAuth } from "@/lib/device-auth";
import { rateLimit } from "@/lib/rate-limit";
import { parseTransport, recordDeviceTransport } from "@/lib/deviceTransport";
import {
  compareVersions,
  ensureOtaChannelColumn,
  firmwareDir,
  parseChannel,
  resolveRelease,
} from "@/lib/firmwareChannels";
import {
  TICKET_TTL_S,
  appDownloadUrl,
  deviceBaseUrlForHost,
  firmwareFileInfo,
  signTicket,
  ticketSecret,
} from "@/lib/firmwareTicket";

// POST /api/device/firmware/ticket — bilet pobrania firmware dla aplikacji
// mobilnej (aktualizacja przez telefon, docs/ble-protocol.md 11.2 i 17.2).
// Wola KALKULATOR (fw >= 3.0.0; Wi-Fi albo tunel przez telefon), na zadanie
// aplikacji (`fw.ticket`). Aplikacja dostaje url z biletem i pobiera .bin
// bez zadnych sekretow (GET /api/app/firmware/v<X.Y.Z>.bin?t=).
//
// Auth: x-api-key + x-device-id + x-device-token WYMAGANY zawsze (niezaleznie
// od DEVICE_AUTH_STRICT — bilet jest nowa funkcja, stary firmware go nie zna).
// Naglowki: x-fw-version, x-fw-channel (stable|beta; ?channel= tez dziala).
// Body puste.
//
// Logika wydania jak firmware/check: resolveRelease(kanal), "downgrade" przy
// powrocie z bety na stable, zapis firmwareVersion i otaChannel (gdy kanal
// przyslany). Dodatkowo "newer" = czy to aktualizacja dla tego urzadzenia.
//
// Odpowiedzi: 200 {ok, version, channel, downgrade, newer, notes, size,
// sha256, sig, url, expiresAt}; 401 auth; 404 brak .bin; 409 brak .sig;
// 429 (30/h per deviceId); 503 FW_TICKET_SECRET nie ustawiony.
// Komunikaty error ASCII (< 64 znaki) — trafiaja na OLED / do aplikacji.

const FW_VERSION_RE = /^[0-9A-Za-z.+_-]{1,32}$/;

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyDeviceAuth(request);
    if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
    if (!auth.hasToken) return json({ ok: false, error: "Device token required" }, 401);
    const deviceId = auth.deviceId;

    const rl = rateLimit(`fwticket:${deviceId}`, 30, 60 * 60_000);
    if (!rl.ok) return json({ ok: false, error: "Too many requests" }, 429);

    const secret = ticketSecret();
    if (!secret) {
      console.error("[firmware/ticket] FW_TICKET_SECRET nie ustawiony (>= 32 B) — bilety wylaczone");
      return json({ ok: false, error: "Bilety wylaczone" }, 503);
    }

    const url = new URL(request.url);
    const { channel, explicit } = parseChannel(url.searchParams.get("channel"), request.headers.get("x-fw-channel"));
    const clientFwRaw = (request.headers.get("x-fw-version") || "").trim();
    const clientFw = FW_VERSION_RE.test(clientFwRaw) ? clientFwRaw : "";

    const release = await resolveRelease(channel);

    // Zapis stanu urzadzenia jak w firmware/check (blad nie blokuje biletu).
    try {
      if (clientFw) {
        await prisma.device.update({ where: { deviceId }, data: { firmwareVersion: clientFw, lastSeen: new Date() } });
      }
      if (explicit) {
        await ensureOtaChannelColumn();
        await prisma.$executeRaw`UPDATE "Device" SET "otaChannel" = ${channel} WHERE "deviceId" = ${deviceId}`;
      }
      await recordDeviceTransport(deviceId, parseTransport(request));
    } catch (e) {
      console.error("[firmware/ticket] device update fail:", e);
    }

    const info = await firmwareFileInfo(release.version);
    if (!info) {
      console.error(`[firmware/ticket] brak pliku v${release.version}.bin`);
      return json({ ok: false, error: "Brak pliku firmware" }, 404);
    }
    let sig = "";
    try {
      sig = (await readFile(path.join(firmwareDir(), `v${release.version}.sig`))).toString("base64");
    } catch {
      // brak .sig
    }
    if (!sig) return json({ ok: false, error: "Brak podpisu" }, 409);

    // Powrot z bety (jak firmware/check): stabilna nizsza niz biezaca wersja.
    const downgrade =
      release.channel === "stable" && channel === "stable" && !!clientFw && compareVersions(clientFw, release.version) > 0;
    const cmp = clientFw ? compareVersions(release.version, clientFw) : 1;
    const newer = cmp !== 0 && (cmp > 0 || downgrade);

    const expiresAt = Math.floor(Date.now() / 1000) + TICKET_TTL_S;
    const ticket = signTicket({ d: deviceId, v: release.version, e: expiresAt }, secret);
    const base = deviceBaseUrlForHost(request.headers.get("host"));

    console.log(`[firmware/ticket] device=${deviceId} v=${release.version} ch=${release.channel} fw=${clientFw || "-"}`);
    return json({
      ok: true,
      version: release.version,
      channel: release.channel,
      downgrade,
      newer,
      notes: release.notes,
      size: info.size,
      sha256: info.sha256,
      sig,
      url: appDownloadUrl(base, release.version, ticket),
      expiresAt,
    });
  } catch (e) {
    console.error("[firmware/ticket]", e);
    return json({ ok: false, error: "Server error" }, 500);
  }
}
