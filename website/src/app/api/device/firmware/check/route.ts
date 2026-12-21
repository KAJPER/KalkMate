import { NextRequest, NextResponse } from "next/server";
import { readFile } from "fs/promises";
import path from "path";
import { prisma } from "@/lib/db";
import { checkDeviceApiKey, verifyDeviceAuth } from "@/lib/device-auth";
import {
  compareVersions,
  ensureOtaChannelColumn,
  firmwareDir,
  getStableRelease,
  parseChannel,
  resolveRelease,
} from "@/lib/firmwareChannels";

// Endpoint: GET /api/device/firmware/check?current=<wersja>&channel=stable|beta
// Zwraca info o najnowszym firmware + base64-podpis ECDSA P-256 (od v1.4.1)
//
// Kanaly OTA (lib/firmwareChannels.ts): kanal z ?channel= albo naglowka
// x-fw-channel (inne wartosci / brak = stable).
//   beta   -> wersja beta z panelu admina, jesli wyzsza od stabilnej i jest
//             jej v<X.Y.Z>.bin; inaczej stabilna.
//   stable -> stabilna; gdy current klienta > stabilna (urzadzenie wraca z
//             bety) dodatkowo "downgrade": true.
// Pole "channel" = kanal faktycznie zwroconej wersji. Stary firmware ignoruje
// nowe pola (downgrade/channel) — reszta odpowiedzi bez zmian.
//
// UWAGA: ten route jest tez celem auth_request edge-nginx przy pobieraniu .bin
// (patrz download/[version]/route.ts) — odpowiada 200 dla kazdego poprawnego
// x-api-key niezaleznie od pobieranej wersji, wiec beta-binarka przechodzi.
// Naglowek x-hw-variant jest ignorowany — jedyny wspierany sprzet to ESP32-S3
// (brak naglowka / dowolna wartosc = "s3").

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://kalkmate.pl";
// fw >= 2.1.0 laczy sie przez api.kalkmate.pl — URL pobierania pod tym samym
// hostem. Tylko ta lista (nigdy echo dowolnego Host). Stary firmware przyjmuje
// wylacznie prefiks https://kalkmate.pl/ (ota_update.h), wiec reszta -> APP_URL.
const DEVICE_API_HOSTS: Record<string, string> = {
  "api.kalkmate.pl": "https://api.kalkmate.pl",
};
// Jak w /api/device/register.
const FW_VERSION_RE = /^[0-9A-Za-z.+_-]{1,32}$/;

function baseUrlForHost(host: string | null): string {
  const h = (host || "").toLowerCase().split(":")[0];
  return DEVICE_API_HOSTS[h] ?? APP_URL;
}

async function loadSignature(dir: string, version: string): Promise<string> {
  // Sprobuj zaladowac podpis ECDSA (jezeli istnieje) i wyslac jako base64.
  // Firmware v1.4.1+ weryfikuje podpis przed instalacja OTA.
  try {
    const sigBuf = await readFile(path.join(dir, `v${version}.sig`));
    return sigBuf.toString("base64");
  } catch {
    // Brak pliku .sig - moze byc legacy version (przed signed OTA). Klient
    // bez x-fw-version >= 1.4.1 i tak nie weryfikuje, wiec OK.
    return "";
  }
}

export async function GET(request: NextRequest) {
  // Weryfikacja API key urzadzenia (taka sama jak w solve)
  if (!checkDeviceApiKey(request)) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 }
    );
  }

  const url = new URL(request.url);
  const current = url.searchParams.get("current") || "";
  const clientFw = request.headers.get("x-fw-version") || "";
  const { channel, explicit: channelExplicit } = parseChannel(
    url.searchParams.get("channel"),
    request.headers.get("x-fw-channel"),
  );

  // Routing URL pobierania zależny od wersji klienta:
  //   < 1.4.0  -> legacy public URL (klient nie umial wysylac auth headerow)
  //   >= 1.4.0 -> nowy auth-gated download endpoint (firmware-private/)
  const fwParts = clientFw.split(".").map((n) => parseInt(n, 10) || 0);
  const isLegacyClient =
    fwParts.length < 3 ||
    fwParts[0] < 1 ||
    (fwParts[0] === 1 && fwParts[1] < 4);

  // Legacy (< 1.4.0) nie zna kanalow — zawsze stabilna z publicznego URL.
  const release = isLegacyClient ? { ...getStableRelease(), channel: "stable" as const } : await resolveRelease(channel);

  const base = baseUrlForHost(request.headers.get("host"));
  const binUrl = isLegacyClient
    ? `${base}/firmware/v${release.version}.bin`
    : `${base}/api/device/firmware/download/${release.version}`;

  // Wersja firmware na zywo (admin widzi adopcje). Check z fw <= 2.0.x nie
  // wysyla x-device-token — verifyDeviceAuth przepusci wtedy tylko rekordy
  // bez tokenu; reszta i tak raportuje wersje w /register i /solve.
  // Blad auth NIE blokuje OTA (binarka jest podpisana).
  // Kanal zapisujemy TYLKO gdy klient go przyslal: stary firmware (bez
  // kanalu = NULL = stable) i auth_request nginx bez naglowka nie nadpisuja
  // wyboru urzadzenia.
  const reported = (clientFw || current).trim();
  const reportValid = !!reported && FW_VERSION_RE.test(reported);
  if (reportValid || channelExplicit) {
    verifyDeviceAuth(request)
      .then(async (auth) => {
        if (!auth.ok || !auth.known) return;
        if (reportValid) {
          await prisma.device.update({
            where: { deviceId: auth.deviceId },
            data: { firmwareVersion: reported, lastSeen: new Date() },
          });
        }
        if (channelExplicit) {
          await ensureOtaChannelColumn();
          await prisma.$executeRaw`
            UPDATE "Device" SET "otaChannel" = ${channel} WHERE "deviceId" = ${auth.deviceId}`;
        }
      })
      .catch((e) => console.error("[firmware/check] fw version/channel update fail:", e));
  }

  const signatureB64 = await loadSignature(firmwareDir(), release.version);

  // Powrot z bety: stabilna nizsza niz to, co klient ma — firmware musi wiedziec,
  // ze to swiadomy downgrade (inaczej "wersja nizsza = brak aktualizacji").
  const downgrade =
    release.channel === "stable" && channel === "stable" && compareVersions((current || clientFw).trim(), release.version) > 0;

  return NextResponse.json({
    ok: true,
    version: release.version,
    url: binUrl,
    notes: release.notes,
    sig: signatureB64,           // ECDSA P-256 podpis bin (raw DER, base64)
    current,
    channel: release.channel,    // kanal zwroconej wersji (stable|beta)
    ...(downgrade ? { downgrade: true } : {}),
  });
}
