// Sign in with Apple dla aplikacji iOS (wymog App Store 4.8 — www ma logowanie
// Google). Aplikacja dostaje od iOS identity token (JWT podpisany przez Apple)
// i wysyla go do POST /api/mobile/auth/apple. Tu:
//   1. weryfikacja podpisu RS256 kluczem z JWKS Apple (https://appleid.apple.com/auth/keys,
//      cache 6 h, odswiezany, gdy pojawi sie nieznany `kid`),
//   2. iss = https://appleid.apple.com, aud = bundle ID aplikacji (APPLE_CLIENT_IDS,
//      domyslnie pl.kalkmate.app), exp/iat, nonce (sha256 z losowej wartosci aplikacji),
//   3. konto: najpierw po powiazaniu Account(provider "apple", sub), potem po e-mailu —
//      TYLKO gdy Apple potwierdza adres (email_verified). „Ukryj moj e-mail” = adres
//      @privaterelay.appleid.com: zakladamy osobne konto na ten adres (Apple przekazuje
//      poczte, jesli domena nadawcy jest zarejestrowana w Apple Developer).
// Opcjonalnie (APPLE_TEAM_ID + APPLE_KEY_ID + APPLE_PRIVATE_KEY): wymiana
// authorization code na refresh token i odwolanie go przy usuwaniu konta
// (Apple wymaga revoke przy usunieciu konta z aplikacji).

import { createHash, createPrivateKey, createPublicKey, randomUUID, sign as cryptoSign, verify as cryptoVerify, type JsonWebKey } from "crypto"
import { prisma } from "./db"
import { SIGNUP_TOKENS } from "./tokenGrants"
import { linkGuestOrders } from "./guestOrders"

export const APPLE_ISSUER = "https://appleid.apple.com"
const JWKS_URL = "https://appleid.apple.com/auth/keys"
const JWKS_TTL_MS = 6 * 60 * 60_000
const CLOCK_SKEW_S = 120
// Jak EMAIL_RE w lib/auth.ts (bez importu — auth.ts importuje ten modul).
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function appleClientIds(): string[] {
  const raw = process.env.APPLE_CLIENT_IDS || "pl.kalkmate.app"
  return raw.split(",").map((s) => s.trim()).filter(Boolean)
}

type AppleJwk = JsonWebKey & { kid?: string; alg?: string }
let _jwks: { keys: AppleJwk[]; at: number } | null = null

/** Tylko dla testow — czysci cache kluczy. */
export function resetAppleJwksCache(): void {
  _jwks = null
}

async function appleKeys(force = false): Promise<AppleJwk[]> {
  if (!force && _jwks && Date.now() - _jwks.at < JWKS_TTL_MS) return _jwks.keys
  const res = await fetch(JWKS_URL, { cache: "no-store" })
  if (!res.ok) throw new Error(`Apple JWKS HTTP ${res.status}`)
  const body = (await res.json()) as { keys?: AppleJwk[] }
  const keys = Array.isArray(body?.keys) ? body.keys : []
  _jwks = { keys, at: Date.now() }
  return keys
}

function b64urlJson(part: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(Buffer.from(part, "base64url").toString("utf8"))
    return v && typeof v === "object" ? (v as Record<string, unknown>) : null
  } catch {
    return null
  }
}

export interface AppleClaims {
  sub: string
  email: string | null
  emailVerified: boolean
  isPrivateEmail: boolean
}

export type AppleVerifyResult = { ok: true; claims: AppleClaims } | { ok: false; error: string }

const truthy = (v: unknown) => v === true || v === "true"

/** Weryfikacja identity tokenu Apple. `nonce` = surowa wartosc z aplikacji (w tokenie jest jej sha256). */
export async function verifyAppleIdentityToken(token: string, nonce?: string | null): Promise<AppleVerifyResult> {
  const parts = typeof token === "string" ? token.split(".") : []
  if (parts.length !== 3 || token.length > 8192) return { ok: false, error: "Nieprawidłowy token Apple" }
  const header = b64urlJson(parts[0])
  const payload = b64urlJson(parts[1])
  if (!header || !payload) return { ok: false, error: "Nieprawidłowy token Apple" }
  if (header.alg !== "RS256" || typeof header.kid !== "string") return { ok: false, error: "Nieobsługiwany token Apple" }

  let keys: AppleJwk[]
  try {
    keys = await appleKeys()
    if (!keys.some((k) => k.kid === header.kid)) keys = await appleKeys(true)
  } catch (e) {
    console.error("[apple] JWKS fetch failed:", e)
    return { ok: false, error: "Nie udało się połączyć z Apple. Spróbuj ponownie." }
  }
  const jwk = keys.find((k) => k.kid === header.kid)
  if (!jwk) return { ok: false, error: "Nieznany klucz Apple" }

  let valid = false
  try {
    const key = createPublicKey({ key: jwk, format: "jwk" })
    valid = cryptoVerify("RSA-SHA256", Buffer.from(`${parts[0]}.${parts[1]}`), key, Buffer.from(parts[2], "base64url"))
  } catch {
    valid = false
  }
  if (!valid) return { ok: false, error: "Nieprawidłowy podpis tokenu Apple" }

  const now = Math.floor(Date.now() / 1000)
  if (payload.iss !== APPLE_ISSUER) return { ok: false, error: "Nieprawidłowy wystawca tokenu" }
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud]
  if (!aud.some((a) => typeof a === "string" && appleClientIds().includes(a))) {
    return { ok: false, error: "Token wystawiony dla innej aplikacji" }
  }
  if (typeof payload.exp !== "number" || payload.exp + CLOCK_SKEW_S < now) return { ok: false, error: "Token Apple wygasł" }
  if (typeof payload.iat === "number" && payload.iat - CLOCK_SKEW_S > now) return { ok: false, error: "Nieprawidłowy czas tokenu" }
  if (typeof payload.sub !== "string" || !payload.sub) return { ok: false, error: "Brak identyfikatora użytkownika" }
  if (nonce) {
    const want = createHash("sha256").update(nonce).digest("hex")
    if (payload.nonce !== want && payload.nonce !== nonce) return { ok: false, error: "Nieprawidłowy nonce" }
  } else if (payload.nonce !== undefined) {
    return { ok: false, error: "Brak nonce" }
  }

  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : ""
  return {
    ok: true,
    claims: {
      sub: payload.sub,
      email: email && EMAIL_RE.test(email) ? email : null,
      emailVerified: truthy(payload.email_verified),
      isPrivateEmail: truthy(payload.is_private_email) || email.endsWith("@privaterelay.appleid.com"),
    },
  }
}

// ---------------------------------------------------------------------------
// Klient REST Apple (wymiana kodu / odwolanie) — tylko gdy skonfigurowany klucz
// ---------------------------------------------------------------------------
function appleRestConfig(): { teamId: string; keyId: string; privateKey: string; clientId: string } | null {
  const teamId = process.env.APPLE_TEAM_ID
  const keyId = process.env.APPLE_KEY_ID
  const privateKey = process.env.APPLE_PRIVATE_KEY?.replace(/\\n/g, "\n")
  if (!teamId || !keyId || !privateKey) return null
  return { teamId, keyId, privateKey, clientId: appleClientIds()[0] }
}

function appleClientSecret(cfg: NonNullable<ReturnType<typeof appleRestConfig>>): string {
  const now = Math.floor(Date.now() / 1000)
  const h = Buffer.from(JSON.stringify({ alg: "ES256", kid: cfg.keyId })).toString("base64url")
  const p = Buffer.from(
    JSON.stringify({ iss: cfg.teamId, iat: now, exp: now + 300, aud: APPLE_ISSUER, sub: cfg.clientId }),
  ).toString("base64url")
  const sig = cryptoSign("sha256", Buffer.from(`${h}.${p}`), {
    key: createPrivateKey(cfg.privateKey),
    dsaEncoding: "ieee-p1363",
  })
  return `${h}.${p}.${sig.toString("base64url")}`
}

/** Wymiana authorization code (jednorazowy, 5 min) na refresh token Apple. null = brak konfiguracji/blad. */
export async function exchangeAppleAuthorizationCode(code: string): Promise<string | null> {
  const cfg = appleRestConfig()
  if (!cfg || !code || code.length > 2048) return null
  try {
    const res = await fetch(`${APPLE_ISSUER}/auth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: cfg.clientId,
        client_secret: appleClientSecret(cfg),
        code,
        grant_type: "authorization_code",
      }),
    })
    if (!res.ok) {
      console.warn("[apple] code exchange HTTP", res.status)
      return null
    }
    const body = (await res.json()) as { refresh_token?: unknown }
    return typeof body.refresh_token === "string" ? body.refresh_token : null
  } catch (e) {
    console.warn("[apple] code exchange failed:", e instanceof Error ? e.message : e)
    return null
  }
}

/** Odwolanie tokenow Apple uzytkownika (usuniecie konta). Best effort. */
export async function revokeAppleTokensForUser(userId: string): Promise<void> {
  const accounts = await prisma.account.findMany({
    where: { userId, provider: "apple" },
    select: { refresh_token: true },
  })
  const cfg = appleRestConfig()
  if (!cfg) return
  for (const a of accounts) {
    if (!a.refresh_token) continue
    const res = await fetch(`${APPLE_ISSUER}/auth/revoke`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: cfg.clientId,
        client_secret: appleClientSecret(cfg),
        token: a.refresh_token,
        token_type_hint: "refresh_token",
      }),
    })
    if (!res.ok) console.warn("[apple] revoke HTTP", res.status)
  }
}

// ---------------------------------------------------------------------------
// Logowanie / rejestracja kontem Apple
// ---------------------------------------------------------------------------
export type AppleSignInResult =
  | { ok: true; userId: string; email: string; created: boolean }
  | { ok: false; status: number; reason: string; error: string }

export async function signInWithApple(input: {
  identityToken: unknown
  nonce?: unknown
  authorizationCode?: unknown
  fullName?: unknown
}): Promise<AppleSignInResult> {
  const token = typeof input.identityToken === "string" ? input.identityToken : ""
  const nonce = typeof input.nonce === "string" && input.nonce ? input.nonce : null
  if (!token) return { ok: false, status: 400, reason: "missing", error: "Brak tokenu Apple" }
  if (!nonce) return { ok: false, status: 400, reason: "missing", error: "Brak nonce" }

  const v = await verifyAppleIdentityToken(token, nonce)
  if (!v.ok) return { ok: false, status: 401, reason: "invalid_token", error: v.error }
  const { sub, email, emailVerified } = v.claims
  const name = typeof input.fullName === "string" ? input.fullName.trim().slice(0, 100) || null : null

  // 1. Konto juz powiazane z tym Apple ID.
  const linked = await prisma.account.findUnique({
    where: { provider_providerAccountId: { provider: "apple", providerAccountId: sub } },
    select: { id: true, userId: true },
  })
  let userId: string | null = linked?.userId ?? null
  let created = false

  if (!userId) {
    // 2. Powiazanie po e-mailu — tylko z adresem potwierdzonym przez Apple.
    if (!email) {
      return {
        ok: false,
        status: 400,
        reason: "no_email",
        error: "Apple nie przekazało adresu e-mail. W Ustawieniach iPhone'a → Apple ID → Zaloguj się przez Apple usuń KalkMate i spróbuj ponownie.",
      }
    }
    if (!emailVerified) {
      return { ok: false, status: 403, reason: "email_not_verified", error: "Apple nie potwierdziło adresu e-mail." }
    }
    let user = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true, password: true, emailVerified: true } })
    if (!user) {
      const u = await prisma.user.create({ data: { email, name, emailVerified: new Date() } })
      try {
        await prisma.$executeRaw`UPDATE "User" SET "tokenBalance" = ${SIGNUP_TOKENS} WHERE "id" = ${u.id}`
      } catch {}
      user = { id: u.id, email: u.email, password: null, emailVerified: u.emailVerified }
      created = true
    } else if (!user.emailVerified) {
      // Jak przy Google (lib/auth.ts): haslo ustawione bez potwierdzenia adresu
      // mogl ustawic ktos obcy — kasujemy je, zanim oznaczymy adres jako potwierdzony.
      const hadPassword = !!user.password
      await prisma.user.update({
        where: { id: user.id },
        data: { emailVerified: new Date(), ...(hadPassword ? { password: null } : {}) },
      })
      if (hadPassword) {
        const { bumpSessionVersion } = await import("./auth")
        await bumpSessionVersion(user.id).catch(() => {})
      }
    }
    userId = user.id
    await linkGuestOrders(user.id, user.email).catch((e) => console.error("[apple] order link failed:", e))
    try {
      await prisma.account.create({
        data: { id: randomUUID(), userId: user.id, type: "oauth", provider: "apple", providerAccountId: sub },
      })
    } catch (e) {
      // Rownolegle logowanie utworzylo juz powiazanie.
      const again = await prisma.account.findUnique({
        where: { provider_providerAccountId: { provider: "apple", providerAccountId: sub } },
        select: { userId: true },
      })
      if (!again) throw e
      userId = again.userId
    }
  }

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, name: true } })
  if (!user) return { ok: false, status: 401, reason: "invalid_token", error: "Konto nie istnieje" }
  if (name && !user.name) await prisma.user.update({ where: { id: user.id }, data: { name } }).catch(() => {})

  // Refresh token Apple (do odwolania przy usuwaniu konta) — jesli skonfigurowano klucz.
  const code = typeof input.authorizationCode === "string" ? input.authorizationCode : ""
  if (code) {
    const refresh = await exchangeAppleAuthorizationCode(code)
    if (refresh) {
      await prisma.account
        .updateMany({ where: { provider: "apple", providerAccountId: sub }, data: { refresh_token: refresh } })
        .catch(() => {})
    }
  }
  return { ok: true, userId: user.id, email: user.email, created }
}
