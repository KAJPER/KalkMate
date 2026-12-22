// Logowanie Google w aplikacji Android (Credential Manager → POST /api/mobile/auth/google).
// Aplikacja dostaje od Google token ID (JWT RS256). Tu:
//   1. podpis: klucz z JWKS Google (cache 6 h, odswiezany przy nieznanym `kid`). Serwer
//      produkcyjny moze nie miec wyjscia do www.googleapis.com — TYLKO gdy pobranie kluczy
//      sie nie uda, podpis sprawdza samo Google (oauth2.googleapis.com/tokeninfo),
//   2. iss, aud (GOOGLE_MOBILE_CLIENT_IDS, domyslnie GOOGLE_CLIENT_ID), exp/iat i nonce
//      (w tokenie jest sha256 z losowej wartosci aplikacji) — zawsze u nas,
//   3. konto: wspolne reguly lib/oauthLink.ts (sub, potem e-mail potwierdzony przez Google).

import { createHash, createPublicKey, verify as cryptoVerify, type JsonWebKey } from "crypto"
import { prisma } from "./db"
import { findOAuthUser, linkOAuthUser } from "./oauthLink"

const ISSUERS = ["https://accounts.google.com", "accounts.google.com"]
const JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs"
const TOKENINFO_URL = "https://oauth2.googleapis.com/tokeninfo"
const JWKS_TTL_MS = 6 * 60 * 60_000
const JWKS_RETRY_MS = 10 * 60_000
const JWKS_MIN_REFRESH_MS = 60_000
const TIMEOUT_MS = 4_000
const CLOCK_SKEW_S = 120
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function googleMobileClientIds(): string[] {
  const raw = process.env.GOOGLE_MOBILE_CLIENT_IDS || process.env.GOOGLE_CLIENT_ID || ""
  return raw.split(",").map((s) => s.trim()).filter(Boolean)
}

type GoogleJwk = JsonWebKey & { kid?: string }
let _jwks: { keys: GoogleJwk[]; at: number } | null = null
let _jwksFailedAt = 0

/** Tylko dla testow — czysci cache kluczy. */
export function resetGoogleJwksCache(): void {
  _jwks = null
  _jwksFailedAt = 0
}

/** Klucze Google albo null, gdy nie da sie ich pobrac (blokada wyjscia, awaria). */
async function googleKeys(kid: string): Promise<GoogleJwk[] | null> {
  const age = _jwks ? Date.now() - _jwks.at : Infinity
  // Nieznany kid odswieza klucze najwyzej raz na minute (inaczej dowolny token = zapytanie do Google).
  if (_jwks && age < JWKS_TTL_MS && (_jwks.keys.some((k) => k.kid === kid) || age < JWKS_MIN_REFRESH_MS)) return _jwks.keys
  if (Date.now() - _jwksFailedAt < JWKS_RETRY_MS) return null
  try {
    const res = await fetch(JWKS_URL, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const body = (await res.json()) as { keys?: GoogleJwk[] }
    if (!Array.isArray(body?.keys) || body.keys.length === 0) throw new Error("no keys")
    _jwks = { keys: body.keys, at: Date.now() }
    return _jwks.keys
  } catch (e) {
    console.warn("[google] JWKS fetch failed, using tokeninfo:", e instanceof Error ? e.message : e)
    _jwksFailedAt = Date.now()
    return null
  }
}

/** Podpis sprawdzony przez Google. null = Google niedostepne. */
async function verifiedByGoogle(token: string, payload: Record<string, unknown>): Promise<boolean | null> {
  try {
    const res = await fetch(`${TOKENINFO_URL}?id_token=${encodeURIComponent(token)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (res.status >= 500 || res.status === 429) return null
    if (!res.ok) return false
    const info = (await res.json()) as Record<string, unknown>
    return info.sub === payload.sub && info.aud === payload.aud
  } catch (e) {
    console.error("[google] tokeninfo failed:", e instanceof Error ? e.name : "error")
    return null
  }
}

function b64urlJson(part: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(Buffer.from(part, "base64url").toString("utf8"))
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null
  } catch {
    return null
  }
}

export interface GoogleClaims {
  sub: string
  email: string | null
  emailVerified: boolean
  name: string | null
  picture: string | null
}

export type GoogleVerifyResult = { ok: true; claims: GoogleClaims } | { ok: false; status: number; reason: string; error: string }

const invalid = (error: string): GoogleVerifyResult => ({ ok: false, status: 401, reason: "invalid_token", error })

/** `nonce` = surowa wartosc z aplikacji; w tokenie musi byc jej sha256 (hex). */
export async function verifyGoogleIdToken(token: string, nonce: string): Promise<GoogleVerifyResult> {
  const clientIds = googleMobileClientIds()
  if (clientIds.length === 0) {
    return { ok: false, status: 503, reason: "not_configured", error: "Logowanie Google w aplikacji jest wyłączone." }
  }
  const parts = token.split(".")
  if (parts.length !== 3 || token.length > 8192) return invalid("Nieprawidłowy token Google")
  const header = b64urlJson(parts[0])
  const payload = b64urlJson(parts[1])
  if (!header || !payload) return invalid("Nieprawidłowy token Google")
  if (header.alg !== "RS256" || typeof header.kid !== "string") return invalid("Nieobsługiwany token Google")

  // Tanie sprawdzenia przed siecia — cudzy lub stary token nie wywoluje zapytan do Google.
  const now = Math.floor(Date.now() / 1000)
  if (!ISSUERS.includes(String(payload.iss))) return invalid("Nieprawidłowy wystawca tokenu")
  if (typeof payload.aud !== "string" || !clientIds.includes(payload.aud)) return invalid("Token wystawiony dla innej aplikacji")
  if (typeof payload.exp !== "number" || payload.exp + CLOCK_SKEW_S < now) return invalid("Token Google wygasł")
  if (typeof payload.iat !== "number" || payload.iat - CLOCK_SKEW_S > now) return invalid("Nieprawidłowy czas tokenu")
  if (typeof payload.sub !== "string" || !payload.sub) return invalid("Brak identyfikatora użytkownika")
  if (payload.nonce !== createHash("sha256").update(nonce).digest("hex")) return invalid("Nieprawidłowy nonce")

  const keys = await googleKeys(header.kid)
  let valid: boolean | null = false
  if (keys) {
    const jwk = keys.find((k) => k.kid === header.kid)
    if (!jwk) return invalid("Nieznany klucz Google")
    try {
      valid = cryptoVerify(
        "RSA-SHA256",
        Buffer.from(`${parts[0]}.${parts[1]}`),
        createPublicKey({ key: jwk, format: "jwk" }),
        Buffer.from(parts[2], "base64url"),
      )
    } catch {
      valid = false
    }
  } else {
    valid = await verifiedByGoogle(token, payload)
  }
  if (valid === null) {
    return { ok: false, status: 503, reason: "unavailable", error: "Nie udało się połączyć z Google. Spróbuj ponownie." }
  }
  if (!valid) return invalid("Nieprawidłowy podpis tokenu Google")

  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : ""
  const picture = typeof payload.picture === "string" && payload.picture.startsWith("https://") ? payload.picture.slice(0, 500) : null
  return {
    ok: true,
    claims: {
      sub: payload.sub,
      email: email && email.length <= 254 && EMAIL_RE.test(email) ? email : null,
      emailVerified: payload.email_verified === true || payload.email_verified === "true",
      name: typeof payload.name === "string" ? payload.name.trim().slice(0, 100) || null : null,
      picture,
    },
  }
}

export type GoogleSignInResult =
  | { ok: true; userId: string; created: boolean }
  | { ok: false; status: number; reason: string; error: string }

export async function signInWithGoogle(input: { idToken: unknown; nonce: unknown }): Promise<GoogleSignInResult> {
  const token = typeof input.idToken === "string" ? input.idToken : ""
  const nonce = typeof input.nonce === "string" && input.nonce.length <= 512 ? input.nonce : ""
  if (!token) return { ok: false, status: 400, reason: "missing", error: "Brak tokenu Google" }
  if (!nonce) return { ok: false, status: 400, reason: "missing", error: "Brak nonce" }

  const v = await verifyGoogleIdToken(token, nonce)
  if (!v.ok) return v
  const { sub, email, emailVerified, name, picture } = v.claims
  // Jak na www (lib/auth.ts): bez potwierdzonego adresu konto Google w ogole nie loguje.
  if (!emailVerified) return { ok: false, status: 403, reason: "email_not_verified", error: "Google nie potwierdziło adresu e-mail." }

  const linked = await findOAuthUser("google", sub)
  if (linked) {
    const exists = await prisma.user.findUnique({ where: { id: linked }, select: { id: true } })
    return exists ? { ok: true, userId: exists.id, created: false } : { ok: false, status: 401, reason: "invalid_token", error: "Konto nie istnieje" }
  }
  if (!email) return { ok: false, status: 400, reason: "no_email", error: "Google nie przekazało adresu e-mail." }
  return { ok: true, ...(await linkOAuthUser({ provider: "google", sub, verifiedEmail: email, name, image: picture })) }
}
