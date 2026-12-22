import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireAdminAuth } from "@/lib/admin-auth";
import { ensureRentalColumns, getRentalInfo, setDeviceRental } from "@/lib/deviceRental";
import { ensureDeviceSwitchColumns, liftDeviceSwitchLock, switchLockedUntil } from "@/lib/deviceSwitch";

// Pola urzadzenia zwracane do panelu: jawna lista kolumn w GET (DevicePageRow).
// deviceToken (sekret uwierzytelniajacy kalkulator) i unlockCode NIE wychodza
// poza serwer — dawniej lista zwracala je dla wszystkich urzadzen (audyt
// 2026-10-16). Z tokenu wychodzi tylko fakt posiadania (hasToken).

async function deviceHasColumn(name: string): Promise<boolean> {
  const cols = await prisma.$queryRawUnsafe<{ name: string }[]>(`PRAGMA table_info("Device")`);
  return cols.some((c) => c.name === name);
}

type DevicePageRow = {
  id: string; deviceId: string; userId: string | null; licenseCode: string | null;
  pairAccountId: string | null; pairChangedAt: string | null;
  firstSeen: number | bigint | string | null; lastSeen: number | bigint | string | null;
  requestCount: number | bigint | null; firmwareVersion: string | null; lastIp: string | null;
  rentalUntil: string | null; rentalLocked: number | bigint | null;
  hasToken: number | bigint; lockedUntil: string | number | bigint | null;
};

// DATETIME z SQLite (INTEGER ms albo tekst ISO / "YYYY-MM-DD HH:MM:SS" = UTC)
// -> Date, jak zwracala Prisma przy dawnym findMany.
function sqliteDate(v: number | bigint | string | null): Date | null {
  if (v == null) return null;
  if (typeof v !== "string") return new Date(Number(v));
  const iso = /^\d{4}-\d{2}-\d{2} \d/.test(v) ? v.replace(" ", "T") : v;
  return new Date(/T.*(Z|[+-]\d{2}:?\d{2})$/.test(iso) || !iso.includes("T") ? iso : `${iso}Z`);
}

// Aktywna blokada parowania (anty brute-force kodu odblokowania,
// /api/user/devices: failedPairs + lockedUntil — kolumny poza Prisma schema).
function pairLockedIso(v: string | number | bigint | null): string | null {
  if (v == null) return null;
  const ts = typeof v === "string" ? new Date(v).getTime() : Number(v);
  return Number.isFinite(ts) && ts > Date.now() ? new Date(ts).toISOString() : null;
}

// lastSeen bywa zapisany jako INTEGER ms albo tekst ISO (stare wiersze) —
// ORDER BY po surowej kolumnie mieszalby typy (SQLite sortuje INTEGER i TEXT
// osobnymi blokami). Normalizacja do ms w SQL.
const LAST_SEEN_MS = `(CASE WHEN typeof("lastSeen") IN ('integer', 'real') THEN "lastSeen" ELSE CAST((julianday("lastSeen") - 2440587.5) * 86400000 AS INTEGER) END)`;

// Lista jest stronicowana (perf 2026-12): wczesniej kazde odswiezenie (panel
// i kalkmate-admin-rs co 30 s) ciagnelo CALA tabele Device do pamieci, zeby
// policzyc statystyki i posortowac. Teraz statystyki = agregaty SQL dla calej
// bazy, lista = strona posortowana w SQL. Domyslny limit = maksimum, bo obaj
// klienci wolaja bez ?limit, a kalkmate-admin-rs filtruje/szuka LOKALNIE na
// otrzymanej liscie — mniejszy domyslny limit ukrylby urzadzenia. Odpowiedz
// ma total/hasMore; po przekroczeniu limitu klienci powinni przejsc na
// ?q= / ?limit=&offset= (do tego czasu lista jest ucinana do najnowszych).
const DEFAULT_DEVICE_LIMIT = 5000;
const MAX_DEVICE_LIMIT = 5000;

// Escapowanie wzorca LIKE (znak ucieczki "!") — wpisane % / _ to zwykle znaki.
function likeEscape(s: string): string {
  return s.replace(/[!%_]/g, (c) => `!${c}`);
}

// Wyszukiwanie (?q=): Device ID (MAC — tez z ":"/"-"/spacjami, bez wzgledu na
// wielkosc liter, czesciowo), ID konta (prefiks), e-mail konta (czesciowo),
// kod licencji (czesciowo). Zwraca zbior Device.id. Zapytanie parametryzowane
// (Prisma.sql) — wartosc q nigdy nie jest doklejana do SQL.
async function searchDeviceIds(qRaw: string): Promise<Set<string>> {
  const q = qRaw.trim().toLowerCase();
  const hex = q.replace(/[\s:.\-]/g, "");
  const like = `%${likeEscape(q)}%`;
  const prefix = `${likeEscape(q)}%`;
  // Same znaki hex (po zdjeciu separatorow) = szukaj po MAC bez separatorow.
  const macLike = /^[0-9a-f]+$/.test(hex) ? `%${likeEscape(hex)}%` : like;
  const rows = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT d."id" AS "id"
    FROM "Device" d
    LEFT JOIN "User" u ON u."id" = d."userId"
    WHERE LOWER(REPLACE(REPLACE(d."deviceId", ':', ''), '-', '')) LIKE ${macLike} ESCAPE '!'
       OR LOWER(d."deviceId") LIKE ${like} ESCAPE '!'
       OR LOWER(COALESCE(d."userId", '')) LIKE ${prefix} ESCAPE '!'
       OR LOWER(COALESCE(u."email", '')) LIKE ${like} ESCAPE '!'
       OR LOWER(COALESCE(d."licenseCode", '')) LIKE ${like} ESCAPE '!'
  `);
  return new Set(rows.map((r) => r.id));
}

// GET /api/admin/devices[?q=...&limit=&offset=] — lista urzadzen + dane
// sparowanego usera. stats = zawsze dla CALEJ bazy; devices = strona wyniku
// wyszukiwania (bez q: wszystkie), od ostatnio widzianych.
export async function GET(req: NextRequest) {
  const authErr = await requireAdminAuth(req); if (authErr) return authErr;
  try {
    const sp = new URL(req.url).searchParams;
    const q = (sp.get("q") || "").trim().slice(0, 100);
    const limit = Math.min(MAX_DEVICE_LIMIT, Math.max(1, parseInt(sp.get("limit") || "", 10) || DEFAULT_DEVICE_LIMIT));
    const offset = Math.max(0, parseInt(sp.get("offset") || "0", 10) || 0);

    await ensureRentalColumns();
    await ensureDeviceSwitchColumns();
    const cols = await prisma.$queryRawUnsafe<{ name: string }[]>(`PRAGMA table_info("Device")`);
    const hasHash = cols.some((c) => c.name === "deviceTokenHash");
    const hasLockedUntil = cols.some((c) => c.name === "lockedUntil");

    // Statystyki calej bazy w jednym zapytaniu (semantyka jak dawne filtry w JS:
    // sparowane = userId niepusty, najem = rentalUntil niepusty albo blokada).
    const now = Date.now();
    const tokenCond = hasHash ? `("deviceToken" IS NOT NULL OR "deviceTokenHash" IS NOT NULL)` : `"deviceToken" IS NOT NULL`;
    const [st] = await prisma.$queryRawUnsafe<Record<string, bigint | number | null>[]>(
      `SELECT COUNT(*) AS totalDevices,
              COALESCE(SUM("requestCount"), 0) AS totalRequests,
              COALESCE(SUM(CASE WHEN ${LAST_SEEN_MS} > ? THEN 1 ELSE 0 END), 0) AS activeNow,
              COALESCE(SUM(CASE WHEN ${LAST_SEEN_MS} > ? THEN 1 ELSE 0 END), 0) AS active24h,
              COALESCE(SUM(CASE WHEN "userId" IS NOT NULL AND "userId" <> '' THEN 1 ELSE 0 END), 0) AS pairedCount,
              COALESCE(SUM(CASE WHEN ${tokenCond} THEN 1 ELSE 0 END), 0) AS withTokenCount,
              COALESCE(SUM(CASE WHEN ("rentalUntil" IS NOT NULL AND "rentalUntil" <> '' AND "rentalUntil" <> 0) OR COALESCE("rentalLocked", 0) <> 0 THEN 1 ELSE 0 END), 0) AS rentalCount
       FROM "Device"`,
      now - 5 * 60 * 1000,
      now - 24 * 60 * 60 * 1000,
    );
    const n = (v: bigint | number | null | undefined) => Number(v ?? 0);

    const matched = q ? await searchDeviceIds(q) : null;
    const matchedIds = matched ? [...matched] : [];
    const whereSql = matched ? (matchedIds.length ? `WHERE "id" IN (${matchedIds.map(() => "?").join(",")})` : "WHERE 0") : "";
    const total = matched ? matchedIds.length : n(st?.totalDevices);
    // Strona listy jednym zapytaniem: pola publiczne + najem + fakt posiadania
    // tokenu + blokada parowania (bez wartosci tokenow/kodow — jak dawny select).
    const pageRows = await prisma.$queryRawUnsafe<DevicePageRow[]>(
      `SELECT "id", "deviceId", "userId", "licenseCode", "firstSeen", "lastSeen", "requestCount",
              "firmwareVersion", "lastIp", "rentalUntil", "rentalLocked",
              "pairAccountId", "pairChangedAt",
              ${tokenCond} AS hasToken, ${hasLockedUntil ? `"lockedUntil"` : "NULL"} AS lockedUntil
       FROM "Device" ${whereSql}
       ORDER BY ${LAST_SEEN_MS} DESC, "id" LIMIT ? OFFSET ?`,
      ...matchedIds, limit, offset,
    );

    // Pobierz userow w jednej kwerendzie (bez .include — schema serwerowa nie ma
    // relation Device.User w Prisma modelu, choc kolumna userId istnieje)
    const userIds = Array.from(
      new Set(pageRows.map((d) => d.userId).filter((x): x is string => !!x))
    );
    const users = userIds.length
      ? await prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, email: true, name: true },
        })
      : [];
    const userMap = new Map(users.map((u) => [u.id, u]));

    // Ksztalt i kolejnosc pol jak dawniej (Prisma select + wzbogacenie).
    const enriched = pageRows.map((d) => ({
      id: d.id,
      deviceId: d.deviceId,
      userId: d.userId,
      licenseCode: d.licenseCode,
      firstSeen: sqliteDate(d.firstSeen),
      lastSeen: sqliteDate(d.lastSeen),
      requestCount: Number(d.requestCount ?? 0),
      firmwareVersion: d.firmwareVersion,
      lastIp: d.lastIp,
      User: d.userId ? userMap.get(d.userId) ?? null : null,
      rentalUntil: d.rentalUntil ?? null,
      rentalLocked: !!Number(d.rentalLocked ?? 0),
      hasToken: !!Number(d.hasToken),
      pairLockedUntil: pairLockedIso(d.lockedUntil),
      // Do kiedy nie da sie przeniesc na inne konto (lib/deviceSwitch.ts); null = mozna.
      switchLockedUntil: switchLockedUntil(d.pairAccountId, d.pairChangedAt),
    }));
    return NextResponse.json({
      ok: true,
      q,
      stats: {
        totalDevices: n(st?.totalDevices),
        totalRequests: n(st?.totalRequests),
        activeNow: n(st?.activeNow),
        active24h: n(st?.active24h),
        pairedCount: n(st?.pairedCount),
        withTokenCount: n(st?.withTokenCount),
        rentalCount: n(st?.rentalCount),
      },
      devices: enriched,
      total,
      limit,
      offset,
      hasMore: offset + enriched.length < total,
    });
  } catch (e) {
    console.error("[admin/devices GET]", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

const PATCH_ACTIONS = new Set(["unpair", "rental", "reset_token", "unlock_switch"]);

// PATCH /api/admin/devices?deviceId=... (albo &action=unpair) — odepnij
// urzadzenie (zostaw rekord). Czysci userId + licenseCode zeby kalkulator mogl
// byc sparowany ponownie. Brak action = unpair (zgodnosc z panelem), NIEZNANA
// action = 400 (dawniej literowka w action po cichu odpinala urzadzenie).
//
// PATCH /api/admin/devices?deviceId=...&action=rental — ustaw/zmien najem.
// Body: { rentalUntil?: string|null (ISO), rentalLocked?: boolean }
// Pole pominiete w body = bez zmian (dawniej brak rentalLocked odblokowywal).
//
// PATCH /api/admin/devices?deviceId=...&action=reset_token — kasuje zapisany
// token urzadzenia (deviceToken + deviceTokenHash). Kalkulator dostanie nowy
// token przy nastepnym /register. Potwierdzenie po stronie panelu.
//
// PATCH /api/admin/devices?deviceId=...&action=unlock_switch — zdejmuje blokade
// zmiany konta (kupiony z drugiej reki, prezent): nastepne parowanie z innym
// kontem dozwolone od razu, potem znow 30 dni. Samo odpiecie jej NIE zdejmuje.
//
// Odpowiedz: { ok, deviceId, action, ... } — bez danych urzadzenia (tokenow).
export async function PATCH(req: NextRequest) {
  const authErr = await requireAdminAuth(req); if (authErr) return authErr;
  try {
    const url = new URL(req.url);
    const deviceId = (url.searchParams.get("deviceId") || "").trim().toUpperCase();
    const action = url.searchParams.get("action") || "unpair";
    if (!deviceId) {
      return NextResponse.json({ ok: false, error: "Brak deviceId" }, { status: 400 });
    }
    if (!PATCH_ACTIONS.has(action)) {
      return NextResponse.json({ ok: false, error: `Nieznana akcja: ${action}` }, { status: 400 });
    }

    const device = await prisma.device.findUnique({ where: { deviceId }, select: { id: true, deviceId: true } });
    if (!device) {
      return NextResponse.json({ ok: false, error: "Nie znaleziono" }, { status: 404 });
    }

    if (action === "rental") {
      const body = await req.json().catch(() => ({}));
      const current = await getRentalInfo(deviceId);

      let rentalUntil = current.rentalUntil;
      if (body?.rentalUntil !== undefined) {
        if (body.rentalUntil === null || body.rentalUntil === "") {
          rentalUntil = null;
        } else if (typeof body.rentalUntil === "string") {
          const d = new Date(body.rentalUntil);
          if (Number.isNaN(d.getTime())) {
            return NextResponse.json({ ok: false, error: "Nieprawidlowa data konca najmu (oczekiwany ISO, np. 2027-05-15T23:59:59Z)" }, { status: 400 });
          }
          rentalUntil = d.toISOString();
        } else {
          return NextResponse.json({ ok: false, error: "Nieprawidlowa data konca najmu" }, { status: 400 });
        }
      }

      let rentalLocked = current.rentalLocked;
      if (body?.rentalLocked !== undefined) {
        if (typeof body.rentalLocked !== "boolean") {
          return NextResponse.json({ ok: false, error: "rentalLocked musi byc true/false" }, { status: 400 });
        }
        rentalLocked = body.rentalLocked;
      }

      await setDeviceRental(deviceId, rentalUntil, rentalLocked);
      return NextResponse.json({ ok: true, action: "rental", deviceId, rentalUntil, rentalLocked });
    }

    if (action === "reset_token") {
      if (await deviceHasColumn("deviceTokenHash")) {
        await prisma.$executeRaw`UPDATE "Device" SET "deviceToken" = NULL, "deviceTokenHash" = NULL WHERE "id" = ${device.id}`;
      } else {
        await prisma.$executeRaw`UPDATE "Device" SET "deviceToken" = NULL WHERE "id" = ${device.id}`;
      }
      console.info(`[admin/devices] token urzadzenia ${deviceId} zresetowany przez admina`);
      return NextResponse.json({ ok: true, action: "token_reset", deviceId });
    }

    if (action === "unlock_switch") {
      await liftDeviceSwitchLock(deviceId);
      console.info(`[admin/devices] blokada zmiany konta ${deviceId} zdjeta przez admina`);
      return NextResponse.json({ ok: true, action: "switch_unlocked", deviceId });
    }

    await prisma.device.update({
      where: { id: device.id },
      data: { userId: null, licenseCode: null },
    });

    return NextResponse.json({ ok: true, action: "unpaired", deviceId });
  } catch (e) {
    console.error("[admin/devices PATCH]", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

// DELETE /api/admin/devices?deviceId=... — usun urzadzenie z bazy
// Kaskadowo usuwa DeviceSolve (relacja onDelete: Cascade w schemacie)
export async function DELETE(req: NextRequest) {
  const authErr = await requireAdminAuth(req); if (authErr) return authErr;
  try {
    const url = new URL(req.url);
    const deviceId = (url.searchParams.get("deviceId") || "").trim().toUpperCase();
    if (!deviceId) {
      return NextResponse.json({ ok: false, error: "Brak deviceId" }, { status: 400 });
    }

    const device = await prisma.device.findUnique({ where: { deviceId }, select: { id: true } });
    if (!device) {
      return NextResponse.json({ ok: false, error: "Nie znaleziono" }, { status: 404 });
    }

    await prisma.device.delete({ where: { id: device.id } });

    return NextResponse.json({ ok: true, deletedDeviceId: deviceId });
  } catch (e) {
    console.error("[admin/devices DELETE]", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
