import { createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";

/** Losowy token (base64url) z prefiksem, np. "kmcp_at_…". */
export function randomToken(prefix: string, bytes = 32): string {
  return `${prefix}${randomBytes(bytes).toString("base64url")}`;
}

export function randomId(bytes = 16): string {
  return randomBytes(bytes).toString("base64url");
}

/** W bazie trzymamy wylacznie skroty tokenow/kodow — wyciek bazy nie daje dostepu. */
export function sha256Hex(s: string): string {
  return createHash("sha256").update(s).digest("hex");
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

// RFC 7636: code_verifier = 43..128 znakow [A-Z a-z 0-9 - . _ ~]
const VERIFIER_RE = /^[A-Za-z0-9\-._~]{43,128}$/;
const CHALLENGE_RE = /^[A-Za-z0-9\-_]{43}$/; // base64url(sha256) bez paddingu

export function isValidCodeChallenge(c: string): boolean {
  return CHALLENGE_RE.test(c);
}

/** PKCE S256: base64url(sha256(verifier)) === challenge. Tylko S256 (plain odrzucamy). */
export function verifyPkceS256(verifier: string, challenge: string): boolean {
  if (!VERIFIER_RE.test(verifier) || !CHALLENGE_RE.test(challenge)) return false;
  const computed = createHash("sha256").update(verifier).digest("base64url");
  return safeEqual(computed, challenge);
}

function signingKey(purpose: string): string {
  const secret = process.env.ADMIN_SESSION_TOKEN;
  if (!secret) throw new Error("ADMIN_SESSION_TOKEN not configured");
  return createHmac("sha256", secret).update(`kalkmate-mcp:${purpose}`).digest("hex");
}

/** Podpisany, przezroczysty dla klienta ladunek (formularz zgody). */
export function signPayload(purpose: string, payload: unknown): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = createHmac("sha256", signingKey(purpose)).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function verifyPayload<T>(purpose: string, token: string | null | undefined): T | null {
  if (!token || token.length > 8000) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = createHmac("sha256", signingKey(purpose)).update(body).digest("base64url");
  if (!safeEqual(expected, sig)) return null;
  try {
    return JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T;
  } catch {
    return null;
  }
}
