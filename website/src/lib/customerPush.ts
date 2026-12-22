// Powiadomienia push dla aplikacji KLIENTA: iPhone (mobile/ios) i Android
// (mobile/android), oba pl.kalkmate.app. Transport wg CustomerPushDevice.platform:
//   ios     — APNs, lib/apns.ts (wspolny z aplikacja admina: ten sam klucz .p8,
//             jest per zespol; apns-topic per wysylka)
//   android — Firebase Cloud Messaging, lib/fcm.ts (wiadomosc tylko z danymi,
//             powiadomienie buduje aplikacja)
// Kazdy dostawca moze byc nieskonfigurowany — druga platforma dziala normalnie.
//
// Tabele poza Prisma (raw SQL, tworzone leniwie — wzorem lib/adminPush.ts):
//   CustomerPushDevice — token APNs / FCM (PK), platform (ios/android), userId, sessionId (sesja aplikacji,
//                        MobileSession.id — wylogowanie usuwa telefon), env
//                        (sandbox/production), bundle (apns-topic), lang (jezyk
//                        aplikacji: pl/en), prefs = JSON {kategoria: bool}, lastSeenAt
//   CustomerPushEvent  — klucze wyslanych zdarzen (idempotencja: powtorzony
//                        webhook / drugi przebieg crona nie wysyla drugi raz),
//                        osobno na platforme — patrz eventKey()
//
// Wysylamy tylko na telefony z WAZNA sesja aplikacji (wiersz MobileSession,
// sessionVersion zgodny z kontem, refresh nie wygasl) — po zmianie hasla /
// wylogowaniu / usunieciu konta telefon przestaje dostawac powiadomienia, nawet
// gdy aplikacja nie zdazyla sie wyrejestrowac.
//
// Hooki (zawsze fire-and-forget przez pushInBackground z lib/adminPush.ts —
// blad pusha nie moze zepsuc platnosci, webhooka ani crona):
//   orders   order_paid     — settleP24OrderPayment (lib/paymentReminders.ts), webhook Stripe
//            order_shipped  — applyFulfillmentStatus -> "shipped" (lib/orderFulfillment.ts:
//                             panel admina + sledzenie InPost/Base Courier)
//            order_delivered / order_pickup_ready — applyFulfillmentStatus -> "fulfilled"
//                             (Paczkomat: InPost ready_to_pickup/delivered = "czeka w Paczkomacie")
//   tokens   tokens_credited — doladowanie tokenow AI (webhooki P24 i Stripe)
//            tokens_low      — saldo spadlo ponizej progu po rozwiazaniu zadania (api/device/solve)
//   firmware firmware_available — nowa wersja stabilna (FIRMWARE_LATEST_VERSION), cron
//                             /api/cron/tracking, 10:00–20:00 Warszawa, raz na wersje

import { createHash } from "node:crypto";
import { prisma } from "@/lib/db";
import {
  apnsConfigured, apnsCustomerBundleId, apnsDefaultEnv, isValidDeviceToken, normalizeApnsEnv, sendApns,
  type ApnsPayload,
} from "@/lib/apns";
import { fcmConfigured, isValidFcmToken, sendFcm, type FcmMessage } from "@/lib/fcm";
import { resolveCarrier } from "@/lib/carriers";
import { compareVersions, ensureOtaChannelColumn, getStableRelease, isStrictVersion } from "@/lib/firmwareChannels";
import { warsawDay, warsawHour } from "@/app/api/admin/_lib/stats";

export const CUSTOMER_PUSH_CATEGORIES = ["orders", "tokens", "firmware"] as const;
export type CustomerPushCategory = (typeof CUSTOMER_PUSH_CATEGORIES)[number];
export type CustomerPushPrefs = Record<CustomerPushCategory, boolean>;

export const PUSH_PLATFORMS = ["ios", "android"] as const;
export type PushPlatform = (typeof PUSH_PLATFORMS)[number];

/** Czy dostawca danej platformy (APNs / FCM) jest skonfigurowany. */
export function pushConfigured(platform: PushPlatform): boolean {
  return platform === "android" ? fcmConfigured() : apnsConfigured();
}

function configuredPlatforms(): PushPlatform[] {
  return PUSH_PLATFORMS.filter(pushConfigured);
}

/** Platforma z zadania: brak = ios (starsze aplikacje iOS), nieznana = null. */
export function parsePushPlatform(v: unknown): PushPlatform | null {
  if (v === undefined || v === null) return "ios";
  return v === "ios" || v === "android" ? v : null;
}

/** Token do rejestracji na danej platformie. */
export function isValidPlatformToken(platform: PushPlatform, token: unknown): token is string {
  return platform === "android" ? isValidFcmToken(token) : isValidDeviceToken(token);
}

/** Token dowolnej platformy (DELETE / prefs / test nie musza podawac platformy). */
export function isValidPushToken(token: unknown): token is string {
  return isValidDeviceToken(token) || isValidFcmToken(token);
}

export type PushLang = "pl" | "en";
export const PUSH_LANGS: readonly PushLang[] = ["pl", "en"];

/** Tekst: jeden dla wszystkich albo per jezyk (pl obowiazkowy, en zapasowy dla reszty swiata). */
export type PushText = string | { pl: string; en: string };

export interface CustomerPushMessage {
  /** Typ zdarzenia w payloadzie (aplikacja wybiera ekran), np. "order_shipped". */
  type: string;
  title: PushText;
  body: PushText;
  /** Dodatkowe pola payloadu (orderId, screen…). Tylko proste wartosci. */
  data?: Record<string, string | number>;
}

export interface CustomerNotifyResult {
  skipped?: "not_configured" | "no_devices" | "duplicate";
  sent: number;
  failed: number;
  removed: number;
}

// Prog "malo tokenow": ~10 typowych zadan (lib/mobileAccount.ts liczy 3200 / zadanie).
export const LOW_BALANCE_THRESHOLD = 32_000;
const FW_PUSH_FROM_HOUR = 10;
const FW_PUSH_TO_HOUR = 20;
const FW_ACTIVE_WITHIN_DAYS = 180;
const FW_MAX_USERS_PER_RUN = 200;
/** Limit czasu jednego przebiegu (dostawca nie odpowiada) — reszta za godzine. */
const FW_MAX_RUN_MS = 120_000;
const DAY_MS = 86_400_000;

export function defaultPrefs(): CustomerPushPrefs {
  return { orders: true, tokens: true, firmware: true };
}

export function isPushCategory(v: unknown): v is CustomerPushCategory {
  return typeof v === "string" && (CUSTOMER_PUSH_CATEGORIES as readonly string[]).includes(v);
}

/** Scala zapisane ustawienia z poprawka (tylko znane kategorie i wartosci bool). */
export function mergePrefs(base: CustomerPushPrefs, patch: unknown): CustomerPushPrefs {
  const out = { ...base };
  if (patch && typeof patch === "object" && !Array.isArray(patch)) {
    for (const [k, v] of Object.entries(patch as Record<string, unknown>)) {
      if (isPushCategory(k) && typeof v === "boolean") out[k] = v;
    }
  }
  return out;
}

function parsePrefs(raw: string | null | undefined): CustomerPushPrefs {
  try { return mergePrefs(defaultPrefs(), JSON.parse(raw || "{}")); } catch { return defaultPrefs(); }
}

export function normalizePushLang(v: unknown): PushLang | null {
  if (typeof v !== "string") return null;
  const tag = v.trim().toLowerCase().split(/[-_]/)[0];
  return tag === "pl" ? "pl" : tag ? "en" : null;
}

function text(t: PushText, lang: PushLang): string {
  return typeof t === "string" ? t : t[lang] || t.pl;
}

/** Dozwolone apns-topic: aplikacja klienta i jej warianty (np. pl.kalkmate.app.beta). */
function sanitizeBundle(v: unknown): string {
  const def = apnsCustomerBundleId();
  if (typeof v !== "string") return def;
  const b = v.trim();
  return b === def || /^pl\.kalkmate\.app(\.[A-Za-z0-9-]{1,30})?$/.test(b) ? b : def;
}

// --- Tabele --------------------------------------------------------------------

let _ready = false;
export async function ensureCustomerPushTables(): Promise<void> {
  if (_ready) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "CustomerPushDevice" (
      "token"      TEXT PRIMARY KEY,
      "userId"     TEXT NOT NULL,
      "sessionId"  TEXT,
      "platform"   TEXT NOT NULL DEFAULT 'ios',
      "env"        TEXT NOT NULL DEFAULT 'production',
      "bundle"     TEXT NOT NULL DEFAULT 'pl.kalkmate.app',
      "lang"       TEXT,
      "prefs"      TEXT NOT NULL DEFAULT '{}',
      "createdAt"  TEXT NOT NULL,
      "lastSeenAt" TEXT NOT NULL
    )`);
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "CustomerPushDevice_userId" ON "CustomerPushDevice" ("userId")`);
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "CustomerPushDevice_sessionId" ON "CustomerPushDevice" ("sessionId")`);
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "CustomerPushEvent" (
      "key"       TEXT PRIMARY KEY,
      "userId"    TEXT NOT NULL,
      "type"      TEXT NOT NULL,
      "createdAt" TEXT NOT NULL
    )`);
  _ready = true;
}

interface DeviceRow {
  token: string; userId: string; sessionId: string | null; platform: string; env: string; bundle: string;
  lang: string | null; prefs: string; createdAt: string; lastSeenAt: string;
}

export interface CustomerPushDevice {
  token: string;
  platform: PushPlatform;
  env: "sandbox" | "production";
  lang: PushLang | null;
  prefs: CustomerPushPrefs;
  createdAt: string;
  lastSeenAt: string;
}

function rowPlatform(r: Pick<DeviceRow, "platform">): PushPlatform {
  return r.platform === "android" ? "android" : "ios";
}

function toDevice(r: DeviceRow): CustomerPushDevice {
  return {
    token: r.token, platform: rowPlatform(r), env: normalizeApnsEnv(r.env), lang: normalizePushLang(r.lang), prefs: parsePrefs(r.prefs),
    createdAt: r.createdAt, lastSeenAt: r.lastSeenAt,
  };
}

/** Token FCM porownujemy dokladnie; token APNs (hex, zapisany malymi) — bez wielkosci liter. */
async function deviceRow(token: string): Promise<DeviceRow | null> {
  const rows = await prisma.$queryRaw<DeviceRow[]>`
    SELECT * FROM "CustomerPushDevice"
    WHERE "token" = ${token} OR ("token" = ${token.toLowerCase()} AND "platform" = 'ios') LIMIT 1`;
  return rows[0] ?? null;
}

async function deleteToken(token: string): Promise<void> {
  await prisma.$executeRaw`DELETE FROM "CustomerPushDevice" WHERE "token" = ${token}`;
}

/** Skrot tokenu do logow — samego tokenu (nawet fragmentu) nie logujemy. */
function tokenTag(token: string): string {
  return `#${createHash("sha256").update(token).digest("hex").slice(0, 8)}`;
}

// --- Urzadzenia ----------------------------------------------------------------

/**
 * Rejestracja telefonu (przy kazdym starcie aplikacji z sesja). prefs: podane ->
 * scal z dotychczasowymi; niepodane -> zostaw. Ten sam token innego konta
 * (wylogowanie i logowanie na inne konto) przechodzi na nowe konto z domyslnymi ustawieniami.
 */
export async function registerCustomerDevice(p: {
  token: string; userId: string; platform?: PushPlatform; sessionId?: string | null; env?: unknown; bundle?: unknown; lang?: unknown; prefs?: unknown;
}): Promise<CustomerPushDevice> {
  await ensureCustomerPushTables();
  const platform = p.platform ?? "ios";
  const ios = platform === "ios";
  const token = ios ? p.token.toLowerCase() : p.token;
  // env i bundle dotycza tylko APNs — na Androidzie zostaja wartosci domyslne kolumn.
  const env = ios ? normalizeApnsEnv(p.env, apnsDefaultEnv()) : "production";
  const bundle = ios ? sanitizeBundle(p.bundle) : "pl.kalkmate.app";
  const lang = normalizePushLang(p.lang);
  const now = new Date().toISOString();
  const existing = await deviceRow(token);
  const base = existing && existing.userId === p.userId ? parsePrefs(existing.prefs) : defaultPrefs();
  const prefs = JSON.stringify(p.prefs !== undefined ? mergePrefs(base, p.prefs) : base);
  const createdAt = existing && existing.userId === p.userId ? existing.createdAt : now;
  await prisma.$executeRaw`
    INSERT INTO "CustomerPushDevice" ("token", "userId", "sessionId", "platform", "env", "bundle", "lang", "prefs", "createdAt", "lastSeenAt")
    VALUES (${token}, ${p.userId}, ${p.sessionId ?? null}, ${platform}, ${env}, ${bundle}, ${lang}, ${prefs}, ${createdAt}, ${now})
    ON CONFLICT("token") DO UPDATE SET
      "userId" = excluded."userId", "sessionId" = excluded."sessionId", "platform" = excluded."platform", "env" = excluded."env",
      "bundle" = excluded."bundle", "lang" = COALESCE(excluded."lang", "CustomerPushDevice"."lang"),
      "prefs" = excluded."prefs", "createdAt" = excluded."createdAt", "lastSeenAt" = excluded."lastSeenAt"`;
  return toDevice((await deviceRow(token))!);
}

export async function unregisterCustomerDevice(token: string, userId: string): Promise<boolean> {
  await ensureCustomerPushTables();
  const r = await deviceRow(token);
  if (!r || r.userId !== userId) return false;
  const n = await prisma.$executeRaw`
    DELETE FROM "CustomerPushDevice" WHERE "token" = ${r.token} AND "userId" = ${userId}`;
  return Number(n) > 0;
}

export async function getCustomerDevice(token: string, userId: string): Promise<CustomerPushDevice | null> {
  await ensureCustomerPushTables();
  const r = await deviceRow(token);
  return r && r.userId === userId ? toDevice(r) : null;
}

export async function listCustomerDevices(userId: string): Promise<CustomerPushDevice[]> {
  await ensureCustomerPushTables();
  const rows = await prisma.$queryRaw<DeviceRow[]>`
    SELECT * FROM "CustomerPushDevice" WHERE "userId" = ${userId} ORDER BY "createdAt" ASC`;
  return rows.map(toDevice);
}

/**
 * Zmiana ustawien: z tokenem — tego telefonu; bez tokenu — wszystkich telefonow
 * konta. Zwraca ustawienia po zmianie (null = brak takiego telefonu na koncie).
 */
export async function updateCustomerPrefs(userId: string, patch: unknown, token?: string | null): Promise<CustomerPushPrefs | null> {
  await ensureCustomerPushTables();
  const rows = token
    ? [await deviceRow(token)].filter((r): r is DeviceRow => r?.userId === userId)
    : await prisma.$queryRaw<DeviceRow[]>`SELECT * FROM "CustomerPushDevice" WHERE "userId" = ${userId}`;
  if (!rows.length) return token ? null : mergePrefs(defaultPrefs(), patch);
  let last = defaultPrefs();
  for (const r of rows) {
    last = mergePrefs(parsePrefs(r.prefs), patch);
    await prisma.$executeRaw`
      UPDATE "CustomerPushDevice" SET "prefs" = ${JSON.stringify(last)}, "lastSeenAt" = ${new Date().toISOString()}
      WHERE "token" = ${r.token}`;
  }
  return last;
}

/** Usuwa telefony konta (usuniecie konta). Best effort — tabela moze nie istniec. */
export async function deleteCustomerDevicesForUser(userId: string): Promise<void> {
  await ensureCustomerPushTables();
  await prisma.$executeRaw`DELETE FROM "CustomerPushDevice" WHERE "userId" = ${userId}`;
  await prisma.$executeRaw`DELETE FROM "CustomerPushEvent" WHERE "userId" = ${userId}`;
}

// --- Jezyk -----------------------------------------------------------------------

/** Jezyk konta, gdy telefon nie podal swojego: UserLanguage (rejestracja), domyslnie pl. */
async function accountLang(userId: string): Promise<PushLang> {
  try {
    const rows = await prisma.$queryRaw<{ lang: string }[]>`
      SELECT ul."lang" AS "lang" FROM "UserLanguage" ul JOIN "User" u ON lower(u."email") = ul."email"
      WHERE u."id" = ${userId} LIMIT 1`;
    if (rows[0]?.lang) return rows[0].lang === "pl" ? "pl" : "en";
  } catch { /* tabela UserLanguage powstaje przy pierwszej rejestracji / newsletterze */ }
  return "pl";
}

// --- Wysylka ---------------------------------------------------------------------

/** Telefony konta (bez userId: wszystkich kont) z wazna sesja aplikacji (patrz komentarz na gorze pliku). */
async function activeDevices(userId: string | null = null): Promise<DeviceRow[]> {
  const now = new Date().toISOString();
  try {
    return await prisma.$queryRaw<DeviceRow[]>`
      SELECT d.* FROM "CustomerPushDevice" d
      JOIN "MobileSession" s ON s."id" = d."sessionId" AND s."userId" = d."userId"
      JOIN "User" u ON u."id" = d."userId"
      WHERE (${userId} IS NULL OR d."userId" = ${userId}) AND s."refreshExpiresAt" > ${now}
        AND s."sessionVersion" = COALESCE(u."sessionVersion", 0)`;
  } catch (e) {
    // Brak tabeli MobileSession / kolumny sessionVersion = brak sesji aplikacji.
    console.warn("[customerPush] activeDevices:", (e as Error).message);
    return [];
  }
}

/**
 * Klucz idempotencji osobny na platforme: gdy jeden dostawca nie jest
 * skonfigurowany, zdarzenie zajmujemy tylko dla drugiego — powtorka nie wysle
 * go dwa razy, a po wlaczeniu brakujacego dostawcy nie bedzie uznane za wyslane.
 * iOS bez przyrostka = klucze zapisane przed dodaniem Androida.
 */
function eventKey(userId: string, type: string, refKey: string, platform: PushPlatform): string {
  return `${userId}:${type}:${refKey}${platform === "android" ? ":android" : ""}`;
}

/** true = klucz zajety teraz (wysylamy); false = juz bylo. */
async function claimEvent(key: string, userId: string, type: string): Promise<boolean> {
  const n = await prisma.$executeRaw`
    INSERT OR IGNORE INTO "CustomerPushEvent" ("key", "userId", "type", "createdAt")
    VALUES (${key}, ${userId}, ${type}, ${new Date().toISOString()})`;
  return Number(n) === 1;
}

export function buildCustomerPayload(msg: CustomerPushMessage, category: CustomerPushCategory, lang: PushLang): ApnsPayload {
  return {
    aps: {
      alert: { title: text(msg.title, lang).slice(0, 120), body: text(msg.body, lang).slice(0, 400) },
      sound: "default",
      "thread-id": category,
    },
    type: msg.type,
    category,
    ...(msg.data ?? {}),
  };
}

// Jak dlugo Google trzyma wiadomosc dla telefonu offline.
const FCM_TTL_SEC: Record<CustomerPushCategory, number> = { orders: 3 * 86_400, tokens: 86_400, firmware: 7 * 86_400 };

/**
 * Ta sama tresc co buildCustomerPayload, plasko w `data` (FCM: tylko teksty).
 * collapse_key: telefon offline dostaje najnowszy stan danego zamowienia /
 * kategorii (FCM trzyma do 4 kluczy na telefon — stad nie per zdarzenie).
 */
export function buildCustomerFcmMessage(msg: CustomerPushMessage, category: CustomerPushCategory, lang: PushLang): FcmMessage {
  const { aps, ...custom } = buildCustomerPayload(msg, category, lang);
  const data = Object.fromEntries(Object.entries(custom).map(([k, v]) => [k, String(v)]));
  return {
    data: { ...data, title: aps.alert.title, body: aps.alert.body },
    priority: category === "orders" ? "HIGH" : "NORMAL",
    ttlSec: FCM_TTL_SEC[category],
    collapseKey: data.orderId ? `order_${data.orderId}`.slice(0, 64) : category === "orders" ? msg.type : category,
  };
}

/**
 * Wysylka na jeden telefon; martwy token usuwa, wynik dolicza do res. Nie rzuca.
 * Zwraca true, gdy wiadomosc na pewno nie wyszla z przyczyn chwilowych.
 */
async function sendToDevice(
  d: DeviceRow, category: CustomerPushCategory, msg: CustomerPushMessage, lang: PushLang, res: CustomerNotifyResult,
  opts: { refKey?: string; attempts?: number } = {},
): Promise<boolean> {
  try {
    const r = rowPlatform(d) === "android"
      ? await sendFcm(d.token, buildCustomerFcmMessage(msg, category, lang), { attempts: opts.attempts })
      : await sendApns(d.token, buildCustomerPayload(msg, category, lang), {
          env: normalizeApnsEnv(d.env),
          topic: d.bundle || apnsCustomerBundleId(),
          collapseId: opts.refKey ? `${msg.type}:${opts.refKey}` : undefined,
        });
    if (r.ok) { res.sent++; return false; }
    res.failed++;
    if (r.shouldDeleteToken) {
      await deleteToken(d.token).catch(() => {});
      res.removed++;
      console.warn(`[customerPush] usunieto martwy token ${d.platform} (${r.status} ${r.reason ?? ""}) ${tokenTag(d.token)}`);
    } else {
      console.error(`[customerPush] ${msg.type} -> ${d.platform} ${tokenTag(d.token)}: ${r.status} ${r.reason ?? ""}`);
    }
    return r.undelivered === true;
  } catch (e) {
    res.failed++;
    console.error(`[customerPush] ${msg.type} -> ${d.platform} ${tokenTag(d.token)}: ${(e as Error).name}`);
    return false;
  }
}

/**
 * Powiadomienie do telefonow uzytkownika z wlaczona kategoria. refKey: wyslij
 * najwyzej raz na (uzytkownik, typ, refKey, platforma) — tabela CustomerPushEvent.
 * Telefony platformy bez skonfigurowanego dostawcy sa pomijane bez zapisu zdarzenia.
 */
export async function notifyUser(
  userId: string,
  category: CustomerPushCategory,
  msg: CustomerPushMessage,
  opts: { refKey?: string } = {},
): Promise<CustomerNotifyResult> {
  const res: CustomerNotifyResult = { sent: 0, failed: 0, removed: 0 };
  const platforms = configuredPlatforms();
  if (!platforms.length) return { ...res, skipped: "not_configured" };
  await ensureCustomerPushTables();
  const all = (await activeDevices(userId)).filter((d) => parsePrefs(d.prefs)[category]);
  if (!all.length) return { ...res, skipped: "no_devices" };
  const targets = platforms
    .map((platform) => ({ platform, devices: all.filter((d) => rowPlatform(d) === platform) }))
    .filter((t) => t.devices.length);
  if (!targets.length) return { ...res, skipped: "not_configured" };

  let fallbackLang: Promise<PushLang> | null = null;
  const claimed = await Promise.all(targets.map(async ({ platform, devices }) => {
    const key = opts.refKey ? eventKey(userId, msg.type, opts.refKey, platform) : null;
    if (key && !(await claimEvent(key, userId, msg.type))) return false;
    const undelivered = await Promise.all(devices.map(async (d) => {
      const lang = normalizePushLang(d.lang) ?? (await (fallbackLang ??= accountLang(userId)));
      return sendToDevice(d, category, msg, lang, res, { refKey: opts.refKey });
    }));
    // Nic nie wyszlo (np. awaria OAuth, brak polaczenia z APNs): zwolnij klucz, zeby powtorka mogla wyslac.
    if (key && undelivered.every(Boolean)) {
      await prisma.$executeRaw`DELETE FROM "CustomerPushEvent" WHERE "key" = ${key}`.catch(() => {});
    }
    return true;
  }));
  return claimed.some(Boolean) ? res : { ...res, skipped: "duplicate" };
}

/** Test z aplikacji — tylko na wskazany telefon, bez deduplikacji i filtra kategorii. */
export async function sendCustomerTestPush(userId: string, token: string): Promise<CustomerNotifyResult> {
  const res: CustomerNotifyResult = { sent: 0, failed: 0, removed: 0 };
  if (!configuredPlatforms().length) return { ...res, skipped: "not_configured" };
  await ensureCustomerPushTables();
  const d = await deviceRow(token);
  if (!d || d.userId !== userId) return { ...res, skipped: "no_devices" };
  if (!pushConfigured(rowPlatform(d))) return { ...res, skipped: "not_configured" };
  const lang = normalizePushLang(d.lang) ?? (await accountLang(userId));
  await sendToDevice(
    d, "orders",
    { type: "test", title: "KalkMate", body: { pl: "Powiadomienia działają ✓", en: "Notifications are working ✓" } },
    lang, res, { attempts: 1 },
  );
  return res;
}

// --- Zdarzenia: zamowienia -------------------------------------------------------

interface OrderRow {
  id: string; orderNumber: string; userId: string | null; customerEmail: string | null; status: string;
  amount: number | bigint; currency: string | null; trackingNumber: string | null; pickupPoint: string | null;
  pickupPointAddress: string | null; shippingCarrier?: string | null;
}

async function loadOrder(orderId: string): Promise<OrderRow | null> {
  // SELECT * — kolumna shippingCarrier moze nie istniec w starej bazie.
  const rows = await prisma.$queryRawUnsafe<OrderRow[]>(`SELECT * FROM "Order" WHERE "id" = ? LIMIT 1`, orderId);
  return rows[0] ?? null;
}

/** Konto zamowienia: Order.userId albo konto z tym samym e-mailem (jak /api/mobile/orders). */
async function orderUserId(o: OrderRow): Promise<string | null> {
  if (o.userId) return o.userId;
  const email = String(o.customerEmail || "").trim().toLowerCase();
  if (!email) return null;
  const rows = await prisma.$queryRaw<{ id: string }[]>`SELECT "id" FROM "User" WHERE lower("email") = ${email} LIMIT 1`;
  return rows[0]?.id ?? null;
}

export function formatMoney(minor: number, currency: string | null | undefined, lang: PushLang): string {
  const cur = (currency || "pln").toLowerCase();
  const v = Number(minor) / 100;
  const s = v.toLocaleString(lang === "pl" ? "pl-PL" : "en-GB", {
    minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2,
  });
  return cur === "pln" ? `${s} zł` : cur === "eur" ? `${s} €` : `${s} ${cur.toUpperCase()}`;
}

/** order_paid — po oplaceniu (P24 settle, webhook Stripe). */
export async function notifyCustomerOrderPaid(orderId: string): Promise<CustomerNotifyResult | null> {
  if (!configuredPlatforms().length) return null;
  const o = await loadOrder(orderId);
  if (!o || o.status !== "paid") return null;
  const userId = await orderUserId(o);
  if (!userId) return null;
  const amount = Number(o.amount);
  return notifyUser(userId, "orders", {
    type: "order_paid",
    title: { pl: "Płatność przyjęta", en: "Payment received" },
    body: {
      pl: `Zamówienie ${o.orderNumber} (${formatMoney(amount, o.currency, "pl")}) jest opłacone. Damy znać, gdy wyślemy paczkę.`,
      en: `Order ${o.orderNumber} (${formatMoney(amount, o.currency, "en")}) is paid. We'll let you know when it ships.`,
    },
    data: { orderId: o.id, screen: "order" },
  }, { refKey: o.id });
}

/** order_shipped / order_delivered / order_pickup_ready — po zmianie fulfillmentStatus. */
export async function notifyCustomerOrderStatus(orderId: string, status: string): Promise<CustomerNotifyResult | null> {
  if (!configuredPlatforms().length) return null;
  if (status !== "shipped" && status !== "fulfilled") return null;
  const o = await loadOrder(orderId);
  if (!o) return null;
  const userId = await orderUserId(o);
  if (!userId) return null;
  const data = { orderId: o.id, screen: "order" };
  if (status === "shipped") {
    const tracking = String(o.trackingNumber || "").trim();
    const carrier = resolveCarrier({ carrier: o.shippingCarrier, trackingNumber: tracking, pickupPoint: o.pickupPoint }).name;
    const via = [carrier, tracking].filter(Boolean).join(" ");
    return notifyUser(userId, "orders", {
      type: "order_shipped",
      title: { pl: "Paczka w drodze 📦", en: "Your parcel is on its way 📦" },
      body: {
        pl: `Zamówienie ${o.orderNumber} zostało wysłane${via ? ` — ${via}` : ""}. Śledź przesyłkę w aplikacji.`,
        en: `Order ${o.orderNumber} has shipped${via ? ` — ${via}` : ""}. Track it in the app.`,
      },
      data,
    }, { refKey: `${o.id}:${tracking || "-"}` });
  }
  const point = String(o.pickupPoint || "").trim();
  if (point) {
    const where = [point, String(o.pickupPointAddress || "").trim()].filter(Boolean).join(", ");
    return notifyUser(userId, "orders", {
      type: "order_pickup_ready",
      title: { pl: "Paczka czeka w Paczkomacie", en: "Your parcel is ready for pickup" },
      body: {
        pl: `Zamówienie ${o.orderNumber} możesz odebrać: ${where}. Kod odbioru przyjdzie SMS-em od InPost.`,
        en: `Order ${o.orderNumber} is waiting at: ${where}. InPost will text you the pickup code.`,
      },
      data,
    }, { refKey: o.id });
  }
  return notifyUser(userId, "orders", {
    type: "order_delivered",
    title: { pl: "Zamówienie dostarczone", en: "Order delivered" },
    body: {
      pl: `Zamówienie ${o.orderNumber} zostało dostarczone. Miłej nauki z KalkMate!`,
      en: `Order ${o.orderNumber} has been delivered. Enjoy studying with KalkMate!`,
    },
    data,
  }, { refKey: o.id });
}

// --- Zdarzenia: tokeny AI ----------------------------------------------------------

function fmtTokens(n: number, lang: PushLang): string {
  return Math.round(n).toLocaleString(lang === "pl" ? "pl-PL" : "en-GB");
}

/** tokens_credited — doladowanie oplacone (refKey = id zakupu / sesji platnosci). */
export async function notifyTokensCredited(userId: string, tokens: number, refKey: string): Promise<CustomerNotifyResult | null> {
  if (!configuredPlatforms().length) return null;
  return notifyUser(userId, "tokens", {
    type: "tokens_credited",
    title: { pl: "Tokeny AI doładowane", en: "AI tokens added" },
    body: {
      pl: `Dodaliśmy ${fmtTokens(tokens, "pl")} tokenów do Twojego konta. Powodzenia na maturze!`,
      en: `We've added ${fmtTokens(tokens, "en")} tokens to your account. Good luck!`,
    },
    data: { screen: "tokens" },
  }, { refKey });
}

/**
 * tokens_low — saldo przeszlo w dol przez LOW_BALANCE_THRESHOLD w tym zadaniu
 * (przed: saldo + koszt >= prog, po: < prog). Samo sie "uzbraja" ponownie po
 * doladowaniu; refKey z dniem — najwyzej raz dziennie.
 */
export async function notifyLowBalanceIfCrossed(userId: string, charged: number, now = Date.now()): Promise<CustomerNotifyResult | null> {
  if (!configuredPlatforms().length || !(charged > 0)) return null;
  const rows = await prisma.$queryRaw<{ tokenBalance: number | bigint | null }[]>`
    SELECT "tokenBalance" FROM "User" WHERE "id" = ${userId} LIMIT 1`;
  const after = Number(rows[0]?.tokenBalance ?? 0);
  if (!(after < LOW_BALANCE_THRESHOLD && after + charged >= LOW_BALANCE_THRESHOLD)) return null;
  return notifyUser(userId, "tokens", {
    type: "tokens_low",
    title: { pl: "Kończą się tokeny AI", en: "Running low on AI tokens" },
    body: {
      pl: `Zostało ${fmtTokens(after, "pl")} tokenów — wystarczy na kilka zadań. Doładuj na kalkmate.pl, żeby nie zabrakło przed sprawdzianem.`,
      en: `${fmtTokens(after, "en")} tokens left — enough for a few problems. Top up at kalkmate.pl before your next test.`,
    },
    data: { screen: "tokens" },
  }, { refKey: warsawDay(now) });
}

// --- Zdarzenia: firmware -----------------------------------------------------------

export interface FirmwarePushResult {
  version: string | null;
  users: number;
  sent: number;
  skipped?: "not_configured" | "quiet_hours" | "no_version";
}

/**
 * firmware_available — wolane co godzine z crona. Uzytkownicy z telefonem w
 * aplikacji i kalkulatorem na kanale stabilnym (Device.otaChannel <> 'beta')
 * starszym niz FIRMWARE_LATEST_VERSION, widzianym w ostatnich 180 dniach.
 * Raz na (uzytkownik, wersja); tylko 10:00–20:00 Warszawa.
 */
export async function notifyFirmwareAvailable(now = Date.now()): Promise<FirmwarePushResult> {
  const out: FirmwarePushResult = { version: null, users: 0, sent: 0 };
  const platforms = configuredPlatforms();
  if (!platforms.length) return { ...out, skipped: "not_configured" };
  const h = warsawHour(now);
  if (h < FW_PUSH_FROM_HOUR || h >= FW_PUSH_TO_HOUR) return { ...out, skipped: "quiet_hours" };
  const version = getStableRelease().version.replace(/^v/, "");
  if (!isStrictVersion(version) || compareVersions(version, "1.0.0") < 0) return { ...out, skipped: "no_version" };
  out.version = version;
  await ensureCustomerPushTables();

  // Tylko konta z telefonem, ktory teraz moze dostac to powiadomienie (wazna sesja, wlaczona
  // kategoria, platforma z dostawca) i jeszcze nie dostal tej wersji. Pozostali nigdy nie dostaja
  // wpisu w CustomerPushEvent, wiec co godzine zajmowaliby miejsca w FW_MAX_USERS_PER_RUN.
  const phones = (await activeDevices()).filter((p) => parsePrefs(p.prefs).firmware);
  const done = new Set((await prisma.$queryRaw<{ key: string }[]>`
    SELECT "key" FROM "CustomerPushEvent" WHERE "type" = 'firmware_available' AND instr("key", ${`:firmware_available:${version}`}) > 0`).map((e) => e.key));
  const ids = [...new Set(phones
    .filter((p) => platforms.includes(rowPlatform(p)) && !done.has(eventKey(p.userId, "firmware_available", version, rowPlatform(p))))
    .map((p) => p.userId))];
  if (!ids.length) return out;
  const devices = await prisma.device.findMany({
    where: { userId: { in: ids } },
    select: { deviceId: true, userId: true, firmwareVersion: true, lastSeen: true },
  });
  let beta = new Set<string>();
  try {
    await ensureOtaChannelColumn();
    const rows = await prisma.$queryRaw<{ deviceId: string }[]>`SELECT "deviceId" FROM "Device" WHERE "otaChannel" = 'beta'`;
    beta = new Set(rows.map((r) => r.deviceId));
  } catch { /* brak kolumny = wszystkie na stabilnym */ }

  const outdated = new Map<string, string>(); // userId -> wersja na kalkulatorze
  for (const d of devices) {
    if (!d.userId || beta.has(d.deviceId)) continue;
    if (d.lastSeen && d.lastSeen.getTime() < now - FW_ACTIVE_WITHIN_DAYS * DAY_MS) continue;
    // Nieznana wersja (stary firmware nie raportuje) = nie wiemy, czy nieaktualny — pomijamy.
    if (!d.firmwareVersion || compareVersions(d.firmwareVersion, version) >= 0) continue;
    if (!outdated.has(d.userId)) outdated.set(d.userId, d.firmwareVersion);
  }
  const startedAt = Date.now();
  for (const [userId] of [...outdated].slice(0, FW_MAX_USERS_PER_RUN)) {
    if (Date.now() - startedAt > FW_MAX_RUN_MS) break;
    out.users++;
    try {
      const r = await notifyUser(userId, "firmware", {
        type: "firmware_available",
        title: { pl: "Nowa wersja oprogramowania", en: "Calculator update available" },
        body: {
          pl: `KalkMate ${version} jest gotowy do instalacji. Otwórz aplikację przy kalkulatorze i zaktualizuj przez Bluetooth.`,
          en: `KalkMate ${version} is ready to install. Open the app next to your calculator and update over Bluetooth.`,
        },
        data: { screen: "firmware", version },
      }, { refKey: version });
      out.sent += r.sent;
    } catch (e) {
      console.error("[customerPush] firmware push failed", userId, e);
    }
  }
  return out;
}
