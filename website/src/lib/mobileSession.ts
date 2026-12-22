// Sesje aplikacji mobilnej (iOS) — tokeny Bearer zamiast cookie NextAuth.
//
// Para tokenow przy logowaniu:
//   access  "kma_…" (32 losowe bajty, base64url) — waznosc 1 h, naglowek Authorization: Bearer,
//   refresh "kmr_…" (32 losowe bajty)              — waznosc 60 dni, jednorazowy (rotacja przy
//                                                    kazdym POST /api/mobile/auth/refresh).
// W bazie tylko sha256 tokenow (tabela "MobileSession", raw SQL, tworzona leniwie
// jak Coupon w lib/coupons.ts). Ponowne uzycie juz wymienionego refresh tokenu
// (kradziez) = odwolanie calej sesji — poza krotkim oknem na zgubiona odpowiedz:
//
// Okno REFRESH_REPLAY_MS: telefon na slabym zasiegu (albo ubity w tle) nie dostaje
// odpowiedzi z nowa para i ponawia STARYM tokenem. Przez 60 s od rotacji taki token
// zwraca TE SAMA pare, ktora juz wydalismy (rownolegle odswiezenia tez dostaja te
// sama). Pary nie trzymamy w bazie: nowe tokeny = HMAC(rotationSalt, stary refresh),
// a bez starego refresh tokenu (w bazie tylko sha256) z samej soli nic nie wynika.
// Tylko bezposrednio poprzedni token; powtorka nie przedluza okna ani sesji.
// Koszt: kto ukradl stary refresh token i uzyje go w tych 60 s, dostanie wazna pare
// bez natychmiastowego alarmu. Wykryjemy go przy nastepnej rotacji — on i telefon maja
// ten sam refresh token, wiec uzycie go przez drugiego po oknie odwola sesje.
//
// Odwolanie: kazda sesja pamieta User.sessionVersion z chwili wydania. Reset /
// zmiana hasla i usuniecie konta podbijaja sessionVersion (lib/auth.ts), wiec
// tokeny aplikacji przestaja dzialac razem z sesjami www. Wylogowanie w aplikacji
// kasuje wiersz sesji.

import { createHash, createHmac, randomBytes, randomUUID } from "crypto"
import type { NextRequest } from "next/server"
import { prisma } from "./db"
import { ensureSessionVersionColumn, getSessionVersion } from "./auth"

export const ACCESS_TTL_MS = 60 * 60_000
export const REFRESH_TTL_MS = 60 * 24 * 60 * 60_000
/** Jak dlugo po rotacji poprzedni refresh token zwraca wydana juz pare. */
export const REFRESH_REPLAY_MS = 60_000
const TOUCH_EVERY_MS = 10 * 60_000
const MAX_SESSIONS_PER_USER = 20

async function hasSessionColumn(name: string): Promise<boolean> {
  const cols = await prisma.$queryRawUnsafe<{ name: string }[]>(`PRAGMA table_info("MobileSession")`)
  return cols.some((c) => c.name === name)
}

let _ready = false
export async function ensureMobileSessionTable(): Promise<void> {
  if (_ready) return
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "MobileSession" (
      "id"               TEXT PRIMARY KEY,
      "userId"           TEXT NOT NULL,
      "accessHash"       TEXT NOT NULL UNIQUE,
      "refreshHash"      TEXT NOT NULL UNIQUE,
      "prevRefreshHash"  TEXT,
      "sessionVersion"   INTEGER NOT NULL DEFAULT 0,
      "method"           TEXT NOT NULL DEFAULT 'password',
      "deviceName"       TEXT,
      "createdAt"        TEXT NOT NULL,
      "lastUsedAt"       TEXT NOT NULL,
      "accessExpiresAt"  TEXT NOT NULL,
      "refreshExpiresAt" TEXT NOT NULL,
      "rotatedAt"        TEXT,
      "rotationSalt"     TEXT
    )
  `)
  // Tabela sprzed okna REFRESH_REPLAY_MS (NULL w starych wierszach = okna nie ma).
  for (const col of ["rotatedAt", "rotationSalt"]) {
    if (await hasSessionColumn(col)) continue
    try {
      await prisma.$executeRawUnsafe(`ALTER TABLE "MobileSession" ADD COLUMN "${col}" TEXT`)
    } catch (e) {
      if (!(await hasSessionColumn(col))) throw e // inaczej: rownolegle zadanie juz dodalo kolumne
    }
  }
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "MobileSession_userId" ON "MobileSession" ("userId")`)
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "MobileSession_prev" ON "MobileSession" ("prevRefreshHash")`)
  _ready = true
}

const sha = (t: string) => createHash("sha256").update(t).digest("hex")
const newToken = (prefix: string) => `${prefix}${randomBytes(32).toString("base64url")}`
/** Token z rotacji — odtwarzalny tylko ze starego refresh tokenu (patrz gora pliku). */
const rotatedToken = (prefix: "kma_" | "kmr_", salt: string, oldRefresh: string) =>
  `${prefix}${createHmac("sha256", salt).update(`${prefix}|${oldRefresh}`).digest("base64url")}`
const TOKEN_RE = /^km[ar]_[A-Za-z0-9_-]{43}$/

export interface MobileTokens {
  accessToken: string
  refreshToken: string
  tokenType: "Bearer"
  expiresIn: number
  refreshExpiresIn: number
}

function tokensPayload(access: string, refresh: string): MobileTokens {
  return {
    accessToken: access,
    refreshToken: refresh,
    tokenType: "Bearer",
    expiresIn: Math.floor(ACCESS_TTL_MS / 1000),
    refreshExpiresIn: Math.floor(REFRESH_TTL_MS / 1000),
  }
}

export function sanitizeDeviceName(v: unknown): string | null {
  if (typeof v !== "string") return null
  const s = v.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 80)
  return s || null
}

/** Nowa sesja po udanym logowaniu (haslo / Apple). */
export async function issueMobileSession(
  userId: string,
  meta: { method: "password" | "apple" | "google"; deviceName?: string | null },
): Promise<MobileTokens> {
  await ensureMobileSessionTable()
  await ensureSessionVersionColumn()
  const sv = (await getSessionVersion(userId)) ?? 0
  const access = newToken("kma_")
  const refresh = newToken("kmr_")
  const now = Date.now()
  await prisma.$executeRaw`
    INSERT INTO "MobileSession" ("id", "userId", "accessHash", "refreshHash", "sessionVersion", "method", "deviceName",
                                 "createdAt", "lastUsedAt", "accessExpiresAt", "refreshExpiresAt")
    VALUES (${randomUUID()}, ${userId}, ${sha(access)}, ${sha(refresh)}, ${sv}, ${meta.method}, ${meta.deviceName ?? null},
            ${new Date(now).toISOString()}, ${new Date(now).toISOString()},
            ${new Date(now + ACCESS_TTL_MS).toISOString()}, ${new Date(now + REFRESH_TTL_MS).toISOString()})
  `
  // Limit sesji na konto (najstarsze wypadaja) + sprzatanie wygaslych.
  await prisma.$executeRaw`
    DELETE FROM "MobileSession" WHERE "userId" = ${userId} AND "id" NOT IN (
      SELECT "id" FROM "MobileSession" WHERE "userId" = ${userId} ORDER BY "lastUsedAt" DESC LIMIT ${MAX_SESSIONS_PER_USER}
    )
  `
  await prisma.$executeRaw`DELETE FROM "MobileSession" WHERE "refreshExpiresAt" < ${new Date(now).toISOString()}`
  return tokensPayload(access, refresh)
}

interface SessionRow {
  id: string
  userId: string
  sessionVersion: number | bigint
  lastUsedAt: string
  accessExpiresAt: string
  refreshExpiresAt: string
}

export interface MobileUser {
  sessionId: string
  id: string
  email: string
}

function bearer(req: Request | NextRequest): string | null {
  const h = req.headers.get("authorization") || ""
  const m = /^Bearer\s+(\S+)$/i.exec(h.trim())
  return m && TOKEN_RE.test(m[1]) && m[1].startsWith("kma_") ? m[1] : null
}

/** Uzytkownik z naglowka Authorization: Bearer kma_… (null = brak/niewazny token). */
export async function authenticateMobile(req: Request | NextRequest): Promise<MobileUser | null> {
  const token = bearer(req)
  if (!token) return null
  await ensureMobileSessionTable()
  await ensureSessionVersionColumn()
  const rows = await prisma.$queryRaw<(SessionRow & { email: string; userSv: number | bigint | null })[]>`
    SELECT s."id", s."userId", s."sessionVersion", s."lastUsedAt", s."accessExpiresAt", s."refreshExpiresAt",
           u."email" AS "email", u."sessionVersion" AS "userSv"
    FROM "MobileSession" s JOIN "User" u ON u."id" = s."userId"
    WHERE s."accessHash" = ${sha(token)} LIMIT 1
  `
  const r = rows[0]
  if (!r) return null
  const now = Date.now()
  if (new Date(r.accessExpiresAt).getTime() <= now) return null
  if (Number(r.userSv ?? 0) !== Number(r.sessionVersion)) {
    // Haslo zmienione / sesje odwolane — sesja aplikacji tez.
    await prisma.$executeRaw`DELETE FROM "MobileSession" WHERE "id" = ${r.id}`
    return null
  }
  if (now - new Date(r.lastUsedAt).getTime() > TOUCH_EVERY_MS) {
    await prisma.$executeRaw`UPDATE "MobileSession" SET "lastUsedAt" = ${new Date(now).toISOString()} WHERE "id" = ${r.id}`.catch(
      () => {},
    )
  }
  return { sessionId: r.id, id: r.userId, email: r.email }
}

export type RefreshResult = { ok: true; tokens: MobileTokens } | { ok: false; error: string }

/** Wymiana refresh tokenu na nowa pare (rotacja). */
export async function refreshMobileSession(refreshToken: unknown): Promise<RefreshResult> {
  const fail = { ok: false as const, error: "Sesja wygasła. Zaloguj się ponownie." }
  if (typeof refreshToken !== "string" || !TOKEN_RE.test(refreshToken) || !refreshToken.startsWith("kmr_")) return fail
  await ensureMobileSessionTable()
  await ensureSessionVersionColumn()
  const h = sha(refreshToken)
  const rows = await prisma.$queryRaw<(SessionRow & { userSv: number | bigint | null })[]>`
    SELECT s."id", s."userId", s."sessionVersion", s."lastUsedAt", s."accessExpiresAt", s."refreshExpiresAt",
           u."sessionVersion" AS "userSv"
    FROM "MobileSession" s JOIN "User" u ON u."id" = s."userId"
    WHERE s."refreshHash" = ${h} LIMIT 1
  `
  const r = rows[0]
  if (!r) {
    const again = await replayRotation(refreshToken, h)
    if (again) return again
    // Token juz wymieniony = ktos ma jego kopie. Odwolujemy cala sesje.
    const reused = await prisma.$executeRaw`DELETE FROM "MobileSession" WHERE "prevRefreshHash" = ${h}`
    if (reused) console.warn("[mobile] refresh token reuse — session revoked")
    return fail
  }
  const now = Date.now()
  if (new Date(r.refreshExpiresAt).getTime() <= now || Number(r.userSv ?? 0) !== Number(r.sessionVersion)) {
    await prisma.$executeRaw`DELETE FROM "MobileSession" WHERE "id" = ${r.id}`
    return fail
  }
  const salt = randomBytes(32).toString("base64url")
  const access = rotatedToken("kma_", salt, refreshToken)
  const refresh = rotatedToken("kmr_", salt, refreshToken)
  // Atomowo: tylko jesli refresh token nadal ten sam (przegrane rownolegle
  // odswiezenie dostaje nizej pare zwyciezcy).
  const changed = await prisma.$executeRaw`
    UPDATE "MobileSession"
    SET "accessHash" = ${sha(access)}, "refreshHash" = ${sha(refresh)}, "prevRefreshHash" = ${h},
        "rotatedAt" = ${new Date(now).toISOString()}, "rotationSalt" = ${salt},
        "lastUsedAt" = ${new Date(now).toISOString()},
        "accessExpiresAt" = ${new Date(now + ACCESS_TTL_MS).toISOString()},
        "refreshExpiresAt" = ${new Date(now + REFRESH_TTL_MS).toISOString()}
    WHERE "id" = ${r.id} AND "refreshHash" = ${h}
  `
  if (changed !== 1) return (await replayRotation(refreshToken, h)) ?? fail
  return { ok: true, tokens: tokensPayload(access, refresh) }
}

/**
 * Bezposrednio poprzedni refresh token w oknie REFRESH_REPLAY_MS: ta sama para, bez
 * zmian w bazie. null = poza oknem, sesja odwolana / wygasla albo token nieznany.
 */
async function replayRotation(refreshToken: string, h: string): Promise<RefreshResult | null> {
  const rows = await prisma.$queryRaw<
    (SessionRow & { userSv: number | bigint | null; accessHash: string; refreshHash: string; rotatedAt: string | null; rotationSalt: string | null })[]
  >`
    SELECT s.*, u."sessionVersion" AS "userSv"
    FROM "MobileSession" s JOIN "User" u ON u."id" = s."userId"
    WHERE s."prevRefreshHash" = ${h} LIMIT 1
  `
  const r = rows[0]
  if (!r?.rotatedAt || !r.rotationSalt) return null
  const now = Date.now()
  const age = now - new Date(r.rotatedAt).getTime()
  if (!(age >= 0 && age <= REFRESH_REPLAY_MS)) return null
  if (new Date(r.refreshExpiresAt).getTime() <= now || Number(r.userSv ?? 0) !== Number(r.sessionVersion)) return null
  const access = rotatedToken("kma_", r.rotationSalt, refreshToken)
  const refresh = rotatedToken("kmr_", r.rotationSalt, refreshToken)
  if (sha(access) !== r.accessHash || sha(refresh) !== r.refreshHash) return null
  const left = (iso: string) => Math.floor((new Date(iso).getTime() - now) / 1000)
  return {
    ok: true,
    tokens: { ...tokensPayload(access, refresh), expiresIn: left(r.accessExpiresAt), refreshExpiresIn: left(r.refreshExpiresAt) },
  }
}

// Telefony do powiadomien push (lib/customerPush.ts) sa powiazane z sesja —
// wylogowanie usuwa je od razu. Tabela moze jeszcze nie istniec (best effort).
async function dropPushDevices(where: { sessionIds?: string[]; userId?: string }): Promise<void> {
  try {
    for (const id of where.sessionIds ?? []) {
      await prisma.$executeRaw`DELETE FROM "CustomerPushDevice" WHERE "sessionId" = ${id}`
    }
    if (where.userId) await prisma.$executeRaw`DELETE FROM "CustomerPushDevice" WHERE "userId" = ${where.userId}`
  } catch {
    // brak tabeli CustomerPushDevice = nikt jeszcze nie rejestrowal telefonu
  }
}

/** Wylogowanie jednej sesji (po access albo refresh tokenie). */
export async function revokeMobileSession(by: { sessionId?: string; refreshToken?: unknown }): Promise<void> {
  await ensureMobileSessionTable()
  const ids: string[] = []
  if (by.sessionId) {
    ids.push(by.sessionId)
    await prisma.$executeRaw`DELETE FROM "MobileSession" WHERE "id" = ${by.sessionId}`
  }
  if (typeof by.refreshToken === "string" && TOKEN_RE.test(by.refreshToken)) {
    const h = sha(by.refreshToken)
    // Takze token sprzed ostatniej rotacji: wylogowanie minelo sie z odswiezeniem,
    // a aplikacja nie zna jeszcze nowej pary.
    const rows = await prisma.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "MobileSession" WHERE "refreshHash" = ${h} OR "prevRefreshHash" = ${h}`
    ids.push(...rows.map((r) => r.id))
    await prisma.$executeRaw`DELETE FROM "MobileSession" WHERE "refreshHash" = ${h} OR "prevRefreshHash" = ${h}`
  }
  await dropPushDevices({ sessionIds: ids })
}

export async function revokeAllMobileSessions(userId: string): Promise<void> {
  await ensureMobileSessionTable()
  await prisma.$executeRaw`DELETE FROM "MobileSession" WHERE "userId" = ${userId}`
  await dropPushDevices({ userId })
}
