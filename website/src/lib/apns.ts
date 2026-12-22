// Wysylka powiadomien push przez Apple Push Notification service (APNs) —
// natywna aplikacja admina na iPhone (ios/). Bez zewnetrznych bibliotek:
// HTTP/2 z node:http2 + token JWT ES256 podpisany kluczem .p8 (crypto.sign).
//
// Konfiguracja (env, opis: docs/apns-push.md):
//   APNS_KEY_PATH  — sciezka do pliku AuthKey_XXXXXXXXXX.p8
//   APNS_KEY       — albo tresc klucza PEM (-----BEGIN PRIVATE KEY----- ...);
//                    "\n" w jednej linii zamieniamy na nowe linie
//   APNS_KEY_ID    — Key ID (10 znakow) z Apple Developer
//   APNS_TEAM_ID   — Team ID (10 znakow)
//   APNS_BUNDLE_ID — bundle id aplikacji admina (apns-topic), domyslnie pl.kalkmate.admin
//   APNS_CUSTOMER_BUNDLE_ID — bundle id aplikacji klienta (mobile/ios), domyslnie
//                    pl.kalkmate.app (lib/customerPush.ts). Klucz .p8 jest per zespol,
//                    wiec ten sam klucz obsluguje obie aplikacje — topic per wysylka.
//   APNS_ENV       — production | sandbox: domyslne srodowisko dla urzadzen,
//                    ktore nie podaly swojego (aplikacja z Xcode = sandbox,
//                    TestFlight / App Store = production)
//
// Bez kompletu zmiennych wszystko jest no-op (jeden log przy pierwszym uzyciu)
// — strona dziala normalnie, po prostu nie ma pushy.
//
// Ten modul nie zna bazy: wynik `shouldDeleteToken` mowi wywolujacemu
// (lib/adminPush.ts, lib/customerPush.ts), ze token jest martwy i trzeba go usunac.

import http2 from "node:http2";
import fs from "node:fs";
import { createPrivateKey, sign, type KeyObject } from "node:crypto";

export type ApnsEnv = "production" | "sandbox";

export const APNS_HOSTS: Record<ApnsEnv, string> = {
  production: "https://api.push.apple.com",
  sandbox: "https://api.sandbox.push.apple.com",
};

// APNs odrzuca token providera starszy niz 60 min i zbyt czesto odswiezany
// (czesciej niz co 20 min -> TooManyProviderTokenUpdates). 50 min = bezpiecznie.
export const JWT_TTL_MS = 50 * 60_000;
const REQUEST_TIMEOUT_MS = 15_000;

interface ApnsConfig {
  key: KeyObject;
  keyId: string;
  teamId: string;
  bundleId: string;
  defaultEnv: ApnsEnv;
}

let _config: ApnsConfig | null | undefined;
let _warned = false;

function warnOnce(msg: string) {
  if (_warned) return;
  _warned = true;
  console.warn(`[apns] ${msg} — powiadomienia push wylaczone`);
}

export function normalizeApnsEnv(v: unknown, fallback: ApnsEnv = "production"): ApnsEnv {
  return v === "sandbox" || v === "development" ? "sandbox" : v === "production" ? "production" : fallback;
}

function loadConfig(): ApnsConfig | null {
  if (_config !== undefined) return _config;
  const keyId = (process.env.APNS_KEY_ID || "").trim();
  const teamId = (process.env.APNS_TEAM_ID || "").trim();
  let pem = (process.env.APNS_KEY || "").trim();
  const keyPath = (process.env.APNS_KEY_PATH || "").trim();
  if (!pem && keyPath) {
    try {
      pem = fs.readFileSync(keyPath, "utf8");
    } catch (e) {
      warnOnce(`nie mozna odczytac APNS_KEY_PATH (${(e as Error).message})`);
      return (_config = null);
    }
  }
  if (!pem || !keyId || !teamId) {
    warnOnce("brak APNS_KEY/APNS_KEY_PATH, APNS_KEY_ID lub APNS_TEAM_ID");
    return (_config = null);
  }
  let key: KeyObject;
  try {
    key = createPrivateKey(pem.replace(/\\n/g, "\n"));
  } catch (e) {
    warnOnce(`niepoprawny klucz .p8 (${(e as Error).message})`);
    return (_config = null);
  }
  _config = {
    key,
    keyId,
    teamId,
    bundleId: (process.env.APNS_BUNDLE_ID || "pl.kalkmate.admin").trim(),
    defaultEnv: normalizeApnsEnv((process.env.APNS_ENV || "").trim().toLowerCase(), "production"),
  };
  return _config;
}

/** Bundle id aplikacji klienta (mobile/ios) — apns-topic dla lib/customerPush.ts. */
export function apnsCustomerBundleId(): string {
  return (process.env.APNS_CUSTOMER_BUNDLE_ID || "pl.kalkmate.app").trim();
}

/** Czy APNs jest skonfigurowane (komplet env + poprawny klucz). */
export function apnsConfigured(): boolean {
  return loadConfig() !== null;
}

export function apnsDefaultEnv(): ApnsEnv {
  return loadConfig()?.defaultEnv ?? normalizeApnsEnv((process.env.APNS_ENV || "").trim().toLowerCase());
}

// --- JWT (token providera) ---------------------------------------------------

const b64url = (buf: Buffer | string) => Buffer.from(buf).toString("base64url");

let _jwt: { token: string; at: number } | null = null;

/** Buduje JWT ES256 {alg, kid} . {iss, iat} — podpis w formacie R||S (ieee-p1363), jak wymaga JOSE. */
export function buildApnsJwt(cfg: { key: KeyObject; keyId: string; teamId: string }, nowMs = Date.now()): string {
  const header = b64url(JSON.stringify({ alg: "ES256", kid: cfg.keyId }));
  const claims = b64url(JSON.stringify({ iss: cfg.teamId, iat: Math.floor(nowMs / 1000) }));
  const input = `${header}.${claims}`;
  const sig = sign("sha256", Buffer.from(input), { key: cfg.key, dsaEncoding: "ieee-p1363" });
  return `${input}.${b64url(sig)}`;
}

function providerToken(cfg: ApnsConfig): string {
  const now = Date.now();
  if (!_jwt || now - _jwt.at > JWT_TTL_MS) _jwt = { token: buildApnsJwt(cfg, now), at: now };
  return _jwt.token;
}

// --- Polaczenia HTTP/2 (jedno na srodowisko, wielokrotnego uzytku) -----------

const _sessions = new Map<ApnsEnv, http2.ClientHttp2Session>();

function session(env: ApnsEnv): http2.ClientHttp2Session {
  const cur = _sessions.get(env);
  if (cur && !cur.closed && !cur.destroyed) return cur;
  const s = http2.connect(APNS_HOSTS[env]);
  const drop = () => { if (_sessions.get(env) === s) _sessions.delete(env); };
  s.on("error", (e: Error) => { console.error(`[apns] polaczenie ${env}:`, e.message); drop(); });
  s.on("close", drop);
  s.on("goaway", drop);
  // Nie trzymaj procesu przy zyciu tylko dla bezczynnego polaczenia.
  s.unref?.();
  _sessions.set(env, s);
  return s;
}

// --- Wysylka -----------------------------------------------------------------

export interface ApnsPayload {
  aps: {
    alert: { title: string; body: string; subtitle?: string };
    sound?: string;
    badge?: number;
    "thread-id"?: string;
    "mutable-content"?: 1;
  };
  [custom: string]: unknown;
}

export interface ApnsSendResult {
  ok: boolean;
  status: number; // 0 = blad sieci / timeout / brak konfiguracji
  reason?: string;
  apnsId?: string;
  /** Token martwy (410 Unregistered, 400 BadDeviceToken / DeviceTokenNotForTopic) — usun go. */
  shouldDeleteToken: boolean;
  /** Apple na pewno nie przyjelo powiadomienia z przyczyn chwilowych — mozna wyslac pozniej. */
  undelivered?: boolean;
}

/** Odmowa, po ktorej to samo powiadomienie moze pozniej przejsc (limit, przeciazenie, stary JWT). */
function isTemporaryRefusal(status: number, reason: string | undefined): boolean {
  return status === 429 || status === 503 || (status === 403 && (reason === "ExpiredProviderToken" || reason === "InvalidProviderToken"));
}

export function isValidDeviceToken(token: unknown): token is string {
  return typeof token === "string" && /^[0-9a-fA-F]{64,200}$/.test(token);
}

/** Martwy token wg odpowiedzi APNs. */
export function isDeadTokenResponse(status: number, reason: string | undefined): boolean {
  if (status === 410) return true;
  return status === 400 && (reason === "BadDeviceToken" || reason === "DeviceTokenNotForTopic");
}

export async function sendApns(
  deviceToken: string,
  payload: ApnsPayload,
  opts: { env?: ApnsEnv; collapseId?: string; expirationSec?: number; topic?: string } = {}
): Promise<ApnsSendResult> {
  const cfg = loadConfig();
  if (!cfg) return { ok: false, status: 0, reason: "not_configured", shouldDeleteToken: false, undelivered: true };
  if (!isValidDeviceToken(deviceToken)) return { ok: false, status: 400, reason: "BadDeviceToken", shouldDeleteToken: true };
  const env = opts.env ?? cfg.defaultEnv;

  const headers: http2.OutgoingHttpHeaders = {
    ":method": "POST",
    ":path": `/3/device/${deviceToken.toLowerCase()}`,
    authorization: `bearer ${providerToken(cfg)}`,
    "apns-topic": opts.topic || cfg.bundleId,
    "apns-push-type": "alert",
    "apns-priority": "10",
    "content-type": "application/json",
  };
  // Domyslnie 1 dzien: telefon offline dostanie powiadomienie po wlaczeniu.
  headers["apns-expiration"] = String(Math.floor(Date.now() / 1000) + (opts.expirationSec ?? 86_400));
  if (opts.collapseId) headers["apns-collapse-id"] = opts.collapseId.slice(0, 64);

  const body = JSON.stringify(payload);

  return new Promise<ApnsSendResult>((resolve) => {
    let done = false;
    const finish = (r: ApnsSendResult) => { if (!done) { done = true; resolve(r); } };
    let s: http2.ClientHttp2Session;
    let req: http2.ClientHttp2Stream;
    try {
      s = session(env);
      req = s.request(headers);
    } catch (e) {
      finish({ ok: false, status: 0, reason: (e as Error).message, shouldDeleteToken: false, undelivered: true });
      return;
    }
    // Zadanie czeka w pamieci, dopoki sesja nie polaczy sie z Apple. Po polaczeniu nie
    // wiemy, czy Apple je przyjelo — wtedy wolimy zgubic powiadomienie niz wyslac dwa.
    const neverSent = () => s.connecting === true;
    let status = 0;
    let apnsId: string | undefined;
    let data = "";
    req.setEncoding("utf8");
    req.setTimeout?.(REQUEST_TIMEOUT_MS, () => {
      const undelivered = neverSent();
      finish({ ok: false, status: 0, reason: "timeout", shouldDeleteToken: false, undelivered });
      // Bez zamkniecia sesji odlozone zadanie wyszloby po polaczeniu, juz po naszej decyzji.
      if (undelivered) s.destroy();
      else req.close?.(http2.constants.NGHTTP2_CANCEL);
    });
    req.on("response", (h: http2.IncomingHttpHeaders) => {
      status = Number(h[":status"]) || 0;
      const id = h["apns-id"];
      apnsId = Array.isArray(id) ? id[0] : id;
    });
    req.on("data", (chunk: string) => { data += chunk; });
    req.on("end", () => {
      let reason: string | undefined;
      if (data) {
        try { reason = (JSON.parse(data) as { reason?: string }).reason; } catch { reason = data.slice(0, 100); }
      }
      // Odrzucony token providera — wymus nowy JWT przy nastepnej wysylce.
      if (status === 403 && (reason === "ExpiredProviderToken" || reason === "InvalidProviderToken")) _jwt = null;
      finish({
        ok: status === 200,
        status,
        reason,
        apnsId,
        shouldDeleteToken: isDeadTokenResponse(status, reason),
        undelivered: isTemporaryRefusal(status, reason),
      });
    });
    req.on("error", (e: Error) => finish({ ok: false, status: 0, reason: e.message, shouldDeleteToken: false, undelivered: neverSent() }));
    req.end(body);
  });
}

/** Tylko testy: wyczysc cache konfiguracji, JWT i polaczen. */
export function __resetApnsForTests(): void {
  _config = undefined;
  _warned = false;
  _jwt = null;
  for (const s of _sessions.values()) { try { s.close(); } catch {} }
  _sessions.clear();
}
