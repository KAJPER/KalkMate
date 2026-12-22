// Wysylka powiadomien push na Androida przez Firebase Cloud Messaging (HTTP v1)
// — aplikacja klienta mobile/android (pl.kalkmate.app). Bez firebase-admin:
// fetch + token OAuth2 z klucza konta uslugi (JWT RS256, node:crypto).
//
// Konfiguracja (env, opis krok po kroku: docs/fcm-push.md):
//   FCM_SERVICE_ACCOUNT_PATH — sciezka do pliku JSON z kluczem konta uslugi
//   FCM_SERVICE_ACCOUNT      — albo tresc tego pliku (JSON lub base64)
//
// Bez konfiguracji wszystko jest no-op (jeden log) — jak lib/apns.ts.
//
// Modul nie zna bazy: `shouldDeleteToken` mowi wywolujacemu (lib/customerPush.ts),
// ze token jest martwy. NIGDY nie logujemy tokenow, klucza ani tresci bledow,
// ktore moglyby je zawierac (JSON.parse cytuje w komunikacie fragment wejscia).

import fs from "node:fs";
import { createPrivateKey, sign, type KeyObject } from "node:crypto";

export const FCM_OAUTH_URL = "https://oauth2.googleapis.com/token";
export const FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
export const fcmSendUrl = (projectId: string) => `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`;

const REQUEST_TIMEOUT_MS = 10_000;
const MAX_ATTEMPTS = 3;
/** Dluzszego Retry-After nie czekamy (wysylka idzie w tle procesu www) — koniec prob. */
const MAX_RETRY_DELAY_MS = 10_000;
/** Token OAuth wymieniamy tyle przed wygasnieciem (wazny ok. 1 h). */
const TOKEN_REFRESH_MARGIN_MS = 5 * 60_000;

interface FcmConfig {
  key: KeyObject;
  clientEmail: string;
  projectId: string;
}

let _config: FcmConfig | null | undefined;

function off(msg: string): null {
  console.warn(`[fcm] ${msg} — powiadomienia na Androida wylaczone`);
  return (_config = null);
}

function parseServiceAccount(raw: string): Record<string, unknown> | null {
  const src = raw.trim();
  const json = src.startsWith("{") ? src : Buffer.from(src, "base64").toString("utf8").trim();
  // Drugi wariant: loader .env zamienil "\n" w kluczu na prawdziwe nowe linie.
  for (const candidate of [json, json.replace(/\r?\n/g, "\\n")]) {
    try {
      const v = JSON.parse(candidate) as unknown;
      if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
    } catch { /* bez komunikatu — moglby zawierac fragment klucza */ }
  }
  return null;
}

function loadConfig(): FcmConfig | null {
  if (_config !== undefined) return _config;
  let raw = (process.env.FCM_SERVICE_ACCOUNT || "").trim();
  const path = (process.env.FCM_SERVICE_ACCOUNT_PATH || "").trim();
  if (path) {
    try {
      raw = fs.readFileSync(path, "utf8");
    } catch (e) {
      return off(`nie mozna odczytac FCM_SERVICE_ACCOUNT_PATH (${(e as NodeJS.ErrnoException).code ?? "blad"})`);
    }
  }
  if (!raw) return off("brak FCM_SERVICE_ACCOUNT_PATH / FCM_SERVICE_ACCOUNT");
  const sa = parseServiceAccount(raw);
  if (!sa) return off("klucz konta uslugi nie jest poprawnym JSON");
  const { project_id: projectId, client_email: clientEmail, private_key: pem } = sa;
  if (typeof projectId !== "string" || !/^[a-z0-9:.-]+$/i.test(projectId) || typeof clientEmail !== "string" || !clientEmail || typeof pem !== "string") {
    return off("w kluczu konta uslugi brakuje project_id, client_email lub private_key");
  }
  try {
    const key = createPrivateKey(pem.replace(/\\n/g, "\n"));
    if (key.asymmetricKeyType !== "rsa") return off("private_key konta uslugi nie jest kluczem RSA");
    return (_config = { key, clientEmail, projectId });
  } catch {
    return off("niepoprawny private_key konta uslugi");
  }
}

/** Czy FCM jest skonfigurowane (poprawny klucz konta uslugi). */
export function fcmConfigured(): boolean {
  return loadConfig() !== null;
}

/** Token rejestracji FCM: wielkosc liter ma znaczenie — nigdy nie zmieniac. */
export function isValidFcmToken(token: unknown): token is string {
  return typeof token === "string" && /^[A-Za-z0-9_:.-]{32,4096}$/.test(token);
}

// --- HTTP z ponawianiem --------------------------------------------------------

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function retryAfterMs(res: Response): number | null {
  const h = res.headers.get("retry-after");
  if (!h) return null;
  if (/^\d+$/.test(h.trim())) return Number(h) * 1000;
  const at = Date.parse(h);
  return Number.isNaN(at) ? null : Math.max(0, at - Date.now());
}

const CONNECT_ERRORS = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT"]);

type HttpResult =
  | { status: number; body: unknown }
  /** Blad sieci; connected=false — zadanie na pewno nie dotarlo do serwera. */
  | { status: 0; reason: "timeout" | "network"; connected: boolean };

/**
 * POST z ponawianiem 429/5xx (Retry-After, w granicach MAX_RETRY_DELAY_MS).
 * Po zerwaniu juz nawiazanego polaczenia ponawiamy tylko, gdy `idempotent`
 * — inaczej grozi to podwojnym powiadomieniem.
 */
async function post(url: string, init: { headers: Record<string, string>; body: string }, opts: { idempotent: boolean; attempts: number }): Promise<HttpResult> {
  for (let attempt = 1; ; attempt++) {
    let result: HttpResult;
    let retry: boolean;
    let wait: number | null = null;
    try {
      const res = await fetch(url, { method: "POST", ...init, cache: "no-store", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
      wait = retryAfterMs(res);
      result = { status: res.status, body: await res.json().catch(() => null) };
      retry = res.status === 429 || res.status >= 500;
    } catch (e) {
      const err = e as Error & { cause?: { code?: string } };
      const connected = !CONNECT_ERRORS.has(err.cause?.code ?? "");
      result = { status: 0, reason: err.name === "TimeoutError" ? "timeout" : "network", connected };
      retry = opts.idempotent || !connected;
    }
    if (!retry || attempt >= opts.attempts) return result;
    const delay = wait ?? 1000 * 2 ** (attempt - 1) + Math.random() * 250;
    if (delay > MAX_RETRY_DELAY_MS) return result;
    await sleep(delay);
  }
}

// --- Token OAuth2 (JWT bearer) --------------------------------------------------

const b64url = (v: Buffer | string) => Buffer.from(v).toString("base64url");

function buildAssertion(cfg: FcmConfig, nowMs: number): string {
  const iat = Math.floor(nowMs / 1000);
  const input = `${b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64url(JSON.stringify({
    iss: cfg.clientEmail, scope: FCM_SCOPE, aud: FCM_OAUTH_URL, iat, exp: iat + 3600,
  }))}`;
  return `${input}.${b64url(sign("RSA-SHA256", Buffer.from(input), cfg.key))}`;
}

let _access: { token: string; expiresAt: number } | null = null;
let _refreshing: Promise<string | null> | null = null;

async function fetchAccessToken(cfg: FcmConfig, attempts: number): Promise<string | null> {
  const r = await post(FCM_OAUTH_URL, {
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: buildAssertion(cfg, Date.now()),
    }).toString(),
  }, { idempotent: true, attempts });
  const body = ("body" in r ? r.body : null) as { access_token?: unknown; expires_in?: unknown; error?: unknown } | null;
  if (r.status === 200 && typeof body?.access_token === "string" && body.access_token) {
    _access = { token: body.access_token, expiresAt: Date.now() + (Number(body.expires_in) || 3600) * 1000 };
    return _access.token;
  }
  const code = typeof body?.error === "string" ? body.error.slice(0, 60) : "reason" in r ? r.reason : "";
  console.error(`[fcm] nie udalo sie pobrac tokenu OAuth: ${r.status} ${code}`);
  return null;
}

/** Token dostepu z pamieci; rownolegle wysylki czekaja na jedno wspolne odswiezenie. */
async function accessToken(cfg: FcmConfig, attempts: number): Promise<string | null> {
  if (_access && Date.now() < _access.expiresAt - TOKEN_REFRESH_MARGIN_MS) return _access.token;
  _refreshing ??= fetchAccessToken(cfg, attempts).finally(() => { _refreshing = null; });
  return _refreshing;
}

// --- Wysylka ---------------------------------------------------------------------

export interface FcmMessage {
  /** Wiadomosc tylko z danymi — powiadomienie buduje aplikacja. Wartosci: teksty. */
  data: Record<string, string>;
  priority: "HIGH" | "NORMAL";
  ttlSec: number;
  collapseKey?: string;
}

export interface FcmSendResult {
  ok: boolean;
  status: number; // 0 = blad sieci / brak tokenu OAuth / brak konfiguracji
  reason?: string;
  /** Token martwy (UNREGISTERED albo INVALID_ARGUMENT dotyczacy tokenu) — usun go. */
  shouldDeleteToken: boolean;
  /** Google na pewno nie przyjelo wiadomosci z przyczyn chwilowych — mozna wyslac pozniej. */
  undelivered: boolean;
}

interface FcmError {
  status?: string;
  message?: string;
  details?: { errorCode?: string; fieldViolations?: { field?: string }[] }[];
}

/** Kod bledu FCM + czy token jest martwy. Samo 404 to za malo (np. zly projekt). */
export function classifyFcmError(body: unknown): { reason: string; deadToken: boolean } {
  const err = ((body as { error?: FcmError } | null)?.error ?? {}) as FcmError;
  const details = Array.isArray(err.details) ? err.details : [];
  const reason = String(details.find((d) => d?.errorCode)?.errorCode ?? err.status ?? "unknown").slice(0, 60);
  if (reason === "UNREGISTERED") return { reason, deadToken: true };
  const aboutToken =
    details.some((d) => Array.isArray(d?.fieldViolations) && d.fieldViolations.some((v) => v?.field === "message.token")) ||
    /registration token is not a valid/i.test(String(err.message ?? ""));
  return { reason, deadToken: reason === "INVALID_ARGUMENT" && aboutToken };
}

/** Nie rzuca wyjatkow. attempts: 1 = bez ponawiania (wysylka w trakcie zadania HTTP). */
export async function sendFcm(token: string, msg: FcmMessage, opts: { attempts?: number } = {}): Promise<FcmSendResult> {
  const fail = (status: number, reason: string, extra: Partial<FcmSendResult> = {}): FcmSendResult =>
    ({ ok: false, status, reason, shouldDeleteToken: false, undelivered: false, ...extra });
  const cfg = loadConfig();
  if (!cfg) return fail(0, "not_configured", { undelivered: true });
  const attempts = opts.attempts ?? MAX_ATTEMPTS;
  const body = JSON.stringify({
    message: {
      token,
      data: msg.data,
      android: {
        priority: msg.priority,
        ttl: `${msg.ttlSec}s`,
        ...(msg.collapseKey ? { collapse_key: msg.collapseKey } : {}),
      },
    },
  });
  for (let round = 0; ; round++) {
    const access = await accessToken(cfg, attempts);
    if (!access) return fail(0, "auth_failed", { undelivered: true });
    const r = await post(fcmSendUrl(cfg.projectId), {
      headers: { authorization: `Bearer ${access}`, "content-type": "application/json" }, body,
    }, { idempotent: false, attempts });
    if ("reason" in r) return fail(0, r.reason, { undelivered: !r.connected });
    if (r.status === 200) return { ok: true, status: 200, shouldDeleteToken: false, undelivered: false };
    if (r.status === 401) {
      // Token uniewazniony przed czasem: raz pobierz nowy (chyba ze ktos juz to zrobil).
      if (_access?.token === access) _access = null;
      if (round === 0) continue;
    }
    const { reason, deadToken } = classifyFcmError(r.body);
    return fail(r.status, reason, {
      shouldDeleteToken: deadToken,
      undelivered: r.status === 401 || r.status === 429 || r.status === 503,
    });
  }
}

/** Tylko testy: wyczysc cache konfiguracji i tokenu OAuth. */
export function __resetFcmForTests(): void {
  _config = undefined;
  _access = null;
  _refreshing = null;
}
