// Powiadomienia push dla aplikacji admina na iPhone (ios/) — urzadzenia,
// ustawienia typow zdarzen i wysylka. Transport APNs: lib/apns.ts.
//
// Tabele poza Prisma (raw SQL, tworzone leniwie — wzorem lib/coupons.ts):
//   AdminPushDevice — token APNs (PK), etykieta, srodowisko (sandbox/production),
//                     events = JSON lista wlaczonych typow, adminUser = "owner"
//                     albo AdminModerator.id (kto zarejestrowal telefon)
//   AdminPushEvent  — klucze wyslanych zdarzen (idempotencja: powtorzony webhook
//                     / drugi przebieg crona nie wysyla drugi raz)
//
// Hooki (zawsze fire-and-forget przez pushInBackground — blad pusha nie moze
// zepsuc platnosci ani crona):
//   order_paid / payment_recovered — settleP24OrderPayment (lib/paymentReminders.ts)
//                                    i webhook Stripe (payment_intent.succeeded)
//   order_stuck      — /api/cron/tracking, raz dziennie od 08:00 (Warszawa)
//   shipment_problem — flaga zwrotu w lib/inpostTracking.ts / lib/basecourierTracking.ts
//   support_message  — nowa wiadomosc w czacie na stronie (api/support/message)
//
// Moderator dostaje tylko zdarzenia ze swoich sekcji (EVENT_SECTIONS).

import { prisma } from "@/lib/db";
import { apnsConfigured, apnsDefaultEnv, normalizeApnsEnv, sendApns, isValidDeviceToken, type ApnsEnv, type ApnsPayload } from "@/lib/apns";
import { fcmConfigured } from "@/lib/fcm";
import { ORDER_VIEWS } from "@/lib/adminOrderViews";
import { getModerator } from "@/lib/admin-moderators";
import { warsawDay, warsawHour } from "@/app/api/admin/_lib/stats";
import type { AdminSection } from "@/lib/admin-permissions";

export const PUSH_EVENT_TYPES = ["order_paid", "payment_recovered", "order_stuck", "shipment_problem", "support_message"] as const;
export type PushEventType = (typeof PUSH_EVENT_TYPES)[number] | "test";

export const PUSH_EVENT_LABELS: Record<(typeof PUSH_EVENT_TYPES)[number], string> = {
  order_paid: "Nowe opłacone zamówienie",
  payment_recovered: "Płatność odzyskana po przypomnieniu",
  order_stuck: "Zamówienia czekające > 3 dni (raz dziennie)",
  shipment_problem: "Problem z przesyłką / zwrot",
  support_message: "Nowa wiadomość w czacie klientów",
};

// Ktore sekcje panelu uprawniaja moderatora do danego typu.
const EVENT_SECTIONS: Record<PushEventType, AdminSection[]> = {
  order_paid: ["orders", "dashboard"],
  payment_recovered: ["orders", "dashboard"],
  order_stuck: ["orders"],
  shipment_problem: ["orders"],
  support_message: ["support"],
  test: [],
};

export const STUCK_AFTER_DAYS = 3;
const STUCK_NOTIFY_FROM_HOUR = 8; // Warszawa — nie budzimy w nocy

export const OWNER = "owner";

export function isPushEventType(v: unknown): v is (typeof PUSH_EVENT_TYPES)[number] {
  return typeof v === "string" && (PUSH_EVENT_TYPES as readonly string[]).includes(v);
}

export function sanitizeEvents(v: unknown): (typeof PUSH_EVENT_TYPES)[number][] {
  if (!Array.isArray(v)) return [...PUSH_EVENT_TYPES];
  return PUSH_EVENT_TYPES.filter((t) => v.includes(t));
}

// --- Tabele --------------------------------------------------------------------

let _ready = false;
export async function ensurePushTables(): Promise<void> {
  if (_ready) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "AdminPushDevice" (
      "token"      TEXT PRIMARY KEY,
      "label"      TEXT NOT NULL DEFAULT '',
      "platform"   TEXT NOT NULL DEFAULT 'ios',
      "env"        TEXT NOT NULL DEFAULT 'production',
      "events"     TEXT NOT NULL DEFAULT '[]',
      "createdAt"  TEXT NOT NULL,
      "lastSeenAt" TEXT NOT NULL,
      "adminUser"  TEXT NOT NULL DEFAULT 'owner'
    )`);
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "AdminPushDevice_adminUser" ON "AdminPushDevice" ("adminUser")`);
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "AdminPushEvent" (
      "key"       TEXT PRIMARY KEY,
      "type"      TEXT NOT NULL,
      "createdAt" TEXT NOT NULL
    )`);
  _ready = true;
}

interface DeviceRow {
  token: string; label: string; platform: string; env: string; events: string;
  createdAt: string; lastSeenAt: string; adminUser: string;
}

export interface PushDevice {
  token: string;
  label: string;
  platform: string;
  env: ApnsEnv;
  events: (typeof PUSH_EVENT_TYPES)[number][];
  createdAt: string;
  lastSeenAt: string;
}

function parseEvents(raw: string): (typeof PUSH_EVENT_TYPES)[number][] {
  try { return sanitizeEvents(JSON.parse(raw)); } catch { return []; }
}

function toDevice(r: DeviceRow): PushDevice {
  return {
    token: r.token, label: r.label, platform: r.platform, env: normalizeApnsEnv(r.env),
    events: parseEvents(r.events), createdAt: r.createdAt, lastSeenAt: r.lastSeenAt,
  };
}

/** adminUser z tozsamosci sesji: "owner" albo id moderatora. */
export function adminUserKey(identity: { moderator: { id: string } | null }): string {
  return identity.moderator?.id ?? OWNER;
}

// --- Urzadzenia ----------------------------------------------------------------

export async function registerPushDevice(p: {
  token: string; label?: unknown; env?: unknown; events?: unknown; platform?: unknown; adminUser: string;
}): Promise<PushDevice> {
  await ensurePushTables();
  const token = p.token.toLowerCase();
  const label = typeof p.label === "string" ? p.label.trim().slice(0, 80) : "";
  const env = normalizeApnsEnv(p.env, apnsDefaultEnv());
  const platform = typeof p.platform === "string" && /^[a-z]{2,10}$/.test(p.platform) ? p.platform : "ios";
  const now = new Date().toISOString();
  const existing = await prisma.$queryRaw<DeviceRow[]>`SELECT * FROM "AdminPushDevice" WHERE "token" = ${token} LIMIT 1`;
  // events: podane -> nadpisz; niepodane -> zostaw dotychczasowe (ponowna rejestracja
  // przy kazdym starcie aplikacji nie kasuje ustawien), nowy telefon = wszystko wlaczone.
  const events = p.events !== undefined
    ? sanitizeEvents(p.events)
    : existing[0] && existing[0].adminUser === p.adminUser ? parseEvents(existing[0].events) : [...PUSH_EVENT_TYPES];
  const eventsJson = JSON.stringify(events);
  // Ten sam telefon zalogowany przez inna osobe -> przepisujemy na nia (token jest per instalacja).
  await prisma.$executeRaw`
    INSERT INTO "AdminPushDevice" ("token", "label", "platform", "env", "events", "createdAt", "lastSeenAt", "adminUser")
    VALUES (${token}, ${label}, ${platform}, ${env}, ${eventsJson}, ${now}, ${now}, ${p.adminUser})
    ON CONFLICT("token") DO UPDATE SET
      "label" = CASE WHEN excluded."label" <> '' THEN excluded."label" ELSE "AdminPushDevice"."label" END,
      "platform" = excluded."platform", "env" = excluded."env", "events" = excluded."events",
      "lastSeenAt" = excluded."lastSeenAt", "adminUser" = excluded."adminUser"`;
  const rows = await prisma.$queryRaw<DeviceRow[]>`SELECT * FROM "AdminPushDevice" WHERE "token" = ${token} LIMIT 1`;
  return toDevice(rows[0]);
}

export async function unregisterPushDevice(token: string, adminUser: string): Promise<boolean> {
  await ensurePushTables();
  const n = await prisma.$executeRaw`
    DELETE FROM "AdminPushDevice" WHERE "token" = ${token.toLowerCase()} AND "adminUser" = ${adminUser}`;
  return Number(n) > 0;
}

export async function listPushDevices(adminUser: string): Promise<PushDevice[]> {
  await ensurePushTables();
  const rows = await prisma.$queryRaw<DeviceRow[]>`
    SELECT * FROM "AdminPushDevice" WHERE "adminUser" = ${adminUser} ORDER BY "createdAt" ASC`;
  return rows.map(toDevice);
}

export async function updatePushDeviceEvents(token: string, adminUser: string, events: unknown): Promise<PushDevice | null> {
  await ensurePushTables();
  const json = JSON.stringify(sanitizeEvents(events));
  const n = await prisma.$executeRaw`
    UPDATE "AdminPushDevice" SET "events" = ${json}, "lastSeenAt" = ${new Date().toISOString()}
    WHERE "token" = ${token.toLowerCase()} AND "adminUser" = ${adminUser}`;
  if (Number(n) !== 1) return null;
  const rows = await prisma.$queryRaw<DeviceRow[]>`SELECT * FROM "AdminPushDevice" WHERE "token" = ${token.toLowerCase()} LIMIT 1`;
  return rows[0] ? toDevice(rows[0]) : null;
}

async function deleteToken(token: string): Promise<void> {
  await prisma.$executeRaw`DELETE FROM "AdminPushDevice" WHERE "token" = ${token}`;
}

// --- Idempotencja ----------------------------------------------------------------

/** true = klucz zajety teraz (wysylamy); false = juz bylo. */
async function claimEvent(key: string, type: string): Promise<boolean> {
  const n = await prisma.$executeRaw`
    INSERT OR IGNORE INTO "AdminPushEvent" ("key", "type", "createdAt") VALUES (${key}, ${type}, ${new Date().toISOString()})`;
  return Number(n) === 1;
}

// --- Wysylka ---------------------------------------------------------------------

/** Liczba zamowien do realizacji (oplacone + unfulfilled/in_progress/packing) — badge ikony. */
export async function toShipCount(): Promise<number> {
  return prisma.order.count({ where: ORDER_VIEWS.to_ship });
}

export interface PushMessage {
  type: PushEventType;
  title: string;
  body: string;
  orderId?: string | null;
  /** Dodatkowe pola w payloadzie (np. view: "to_ship"). */
  extra?: Record<string, string | number>;
}

export interface NotifyResult {
  skipped?: "not_configured" | "duplicate";
  sent: number;
  failed: number;
  removed: number;
}

function buildPayload(m: PushMessage, badge: number): ApnsPayload {
  return {
    aps: {
      alert: { title: m.title.slice(0, 120), body: m.body.slice(0, 400) },
      sound: "default",
      badge,
      "thread-id": m.type,
    },
    type: m.type,
    ...(m.orderId ? { orderId: m.orderId } : {}),
    ...(m.extra ?? {}),
  };
}

async function allowedFor(adminUser: string, type: PushEventType, cache: Map<string, string[] | null>): Promise<boolean> {
  if (adminUser === OWNER) return true;
  if (!cache.has(adminUser)) cache.set(adminUser, (await getModerator(adminUser).catch(() => null))?.permissions ?? null);
  const perms = cache.get(adminUser);
  if (!perms) return false; // moderator usuniety
  return EVENT_SECTIONS[type].some((s) => perms.includes(s));
}

/**
 * Wysyla powiadomienie do urzadzen admina z wlaczonym typem `msg.type`.
 * fallback: urzadzenia BEZ `msg.type`, ale z `fallback.type` dostaja fallback
 * (np. "odzyskana platnosc" dla tych, ktorzy chca tylko "nowe zamowienie").
 * dedupeKey: wyslij najwyzej raz (tabela AdminPushEvent).
 * onlyAdminUser: tylko urzadzenia tej osoby (test).
 */
export async function notifyAdmins(
  msg: PushMessage,
  opts: { dedupeKey?: string; fallback?: PushMessage; onlyAdminUser?: string } = {}
): Promise<NotifyResult> {
  const res: NotifyResult = { sent: 0, failed: 0, removed: 0 };
  if (!apnsConfigured()) return { ...res, skipped: "not_configured" };
  await ensurePushTables();
  if (opts.dedupeKey && !(await claimEvent(opts.dedupeKey, msg.type))) return { ...res, skipped: "duplicate" };

  const rows = opts.onlyAdminUser
    ? await prisma.$queryRaw<DeviceRow[]>`SELECT * FROM "AdminPushDevice" WHERE "adminUser" = ${opts.onlyAdminUser}`
    : await prisma.$queryRaw<DeviceRow[]>`SELECT * FROM "AdminPushDevice"`;
  if (!rows.length) return res;

  const perms = new Map<string, string[] | null>();
  const targets: { row: DeviceRow; m: PushMessage }[] = [];
  for (const row of rows) {
    const events = parseEvents(row.events) as string[];
    let m: PushMessage | null = null;
    if (msg.type === "test" || events.includes(msg.type)) m = msg;
    else if (opts.fallback && events.includes(opts.fallback.type)) m = opts.fallback;
    if (!m || (msg.type !== "test" && !(await allowedFor(row.adminUser, m.type, perms)))) continue;
    targets.push({ row, m });
  }
  if (!targets.length) return res;

  const badge = await toShipCount().catch(() => 0);
  await Promise.all(targets.map(async ({ row, m }) => {
    const r = await sendApns(row.token, buildPayload(m, badge), { env: normalizeApnsEnv(row.env) });
    if (r.ok) {
      res.sent++;
      return;
    }
    res.failed++;
    if (r.shouldDeleteToken) {
      await deleteToken(row.token).catch(() => {});
      res.removed++;
      console.warn(`[push] usunieto martwy token (${r.status} ${r.reason ?? ""}) ${row.label || row.token.slice(0, 8)}`);
    } else {
      console.error(`[push] ${m.type} -> ${row.label || row.token.slice(0, 8)}: ${r.status} ${r.reason ?? ""}`);
    }
  }));
  return res;
}

/**
 * Uruchamia wysylke w tle — wyjatek tylko do logu, nigdy do wywolujacego.
 * Wspolne dla aplikacji admina (APNs) i klienta (APNs / FCM, lib/customerPush.ts).
 */
export function pushInBackground(fn: () => Promise<unknown>): void {
  if (!apnsConfigured() && !fcmConfigured()) return;
  void Promise.resolve()
    .then(fn)
    .catch((e) => console.error("[push] blad w tle:", e));
}

// --- Formatowanie ------------------------------------------------------------------

export function formatAmount(minor: number, currency: string | null | undefined): string {
  const cur = (currency || "pln").toLowerCase();
  const v = Number(minor) / 100;
  const s = v.toLocaleString("pl-PL", { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 });
  return cur === "pln" ? `${s} zł` : cur === "eur" ? `${s} €` : `${s} ${cur.toUpperCase()}`;
}

/** "Jan Kowalski" -> "Jan K." */
export function shortName(name: string | null | undefined): string {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "";
  return parts.length === 1 ? parts[0] : `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

function plOrders(n: number): string {
  if (n === 1) return "zamówienie";
  const d = n % 10, h = n % 100;
  return d >= 2 && d <= 4 && (h < 12 || h > 14) ? "zamówienia" : "zamówień";
}

function plWaits(n: number): string {
  if (n === 1) return "czeka";
  const d = n % 10, h = n % 100;
  return d >= 2 && d <= 4 && (h < 12 || h > 14) ? "czekają" : "czeka";
}

// --- Zdarzenia -----------------------------------------------------------------------

interface PaidOrderRow {
  id: string; orderNumber: string; amount: number | bigint; currency: string | null; customerName: string | null;
  customerEmail: string | null; pickupPoint: string | null; customerCountry: string | null; paymentProvider: string | null;
  stripePaymentIntentId: string | null; paidAt: unknown; status: string; quantity: number | bigint | null;
}

function msOf(v: unknown): number {
  if (v === null || v === undefined) return NaN;
  if (v instanceof Date) return v.getTime();
  if (typeof v === "number" || typeof v === "bigint") return Number(v);
  const s = String(v);
  return /^\d+$/.test(s) ? Number(s) : Date.parse(s);
}

async function tableExists(name: string): Promise<boolean> {
  const r = await prisma.$queryRaw<{ n: number | bigint }[]>`
    SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ${name}`;
  return Number(r[0]?.n ?? 0) > 0;
}

/**
 * Czy wplata przyszla po przypomnieniu o porzuconej platnosci — ta sama
 * definicja co raport lib/paymentRecovery.ts: P24 = PaymentReminder.sentAt
 * (ISO) wczesniej niz paidAt; Stripe = AbandonedCheckout z wyslanym
 * przypomnieniem dla tego PaymentIntentu albo adresu.
 */
export async function wasRecoveredByReminder(o: PaidOrderRow): Promise<boolean> {
  const paidMs = Number.isFinite(msOf(o.paidAt)) ? msOf(o.paidAt) : Date.now();
  if (o.paymentProvider === "p24") {
    if (!(await tableExists("PaymentReminder"))) return false;
    const r = await prisma.$queryRaw<{ sentAt: string }[]>`SELECT "sentAt" FROM "PaymentReminder" WHERE "orderId" = ${o.id} LIMIT 1`;
    const sent = r[0]?.sentAt;
    if (!sent || !/^\d{4}-\d{2}-\d{2}T/.test(sent)) return false; // "skipped ..." / "p24-..." = nie przypomnienie
    const sentMs = Date.parse(sent);
    return Number.isFinite(sentMs) && sentMs < paidMs;
  }
  if (!(await tableExists("AbandonedCheckout"))) return false;
  const email = String(o.customerEmail || "").trim().toLowerCase();
  const pi = o.stripePaymentIntentId || "";
  const r = await prisma.$queryRaw<{ n: number | bigint }[]>`
    SELECT COUNT(*) AS n FROM "AbandonedCheckout"
    WHERE ("paymentIntentId" = ${pi} OR ("email" = ${email} AND ${email} <> ''))
      AND "remindedAt" IS NOT NULL AND "remindedAt" <= ${paidMs}
      AND "createdAt" >= ${paidMs - 30 * 86_400_000}`;
  return Number(r[0]?.n ?? 0) > 0;
}

/** order_paid / payment_recovered — wolane po oplaceniu (P24 settle, webhook Stripe). */
export async function notifyOrderPaid(orderId: string): Promise<NotifyResult | null> {
  if (!apnsConfigured()) return null;
  // SELECT * — kolumna quantity moze nie istniec w starej bazie.
  const rows = await prisma.$queryRawUnsafe<PaidOrderRow[]>(`SELECT * FROM "Order" WHERE "id" = ? LIMIT 1`, orderId);
  const o = rows[0];
  if (!o || o.status !== "paid") return null;
  const qty = Math.max(1, Number(o.quantity ?? 1) || 1);
  const country = (o.customerCountry || "PL").toUpperCase();
  const delivery = o.pickupPoint ? "Paczkomat" : country !== "PL" ? `Kurier ${country}` : "Kurier";
  const parts = [o.orderNumber, formatAmount(Number(o.amount), o.currency), qty > 1 ? `${qty} szt.` : "", shortName(o.customerName), delivery]
    .filter(Boolean);
  const body = parts.join(" · ");
  const paid: PushMessage = { type: "order_paid", title: "Nowe zamówienie", body, orderId: o.id };
  const recovered = await wasRecoveredByReminder(o).catch(() => false);
  if (recovered) {
    return notifyAdmins(
      { type: "payment_recovered", title: "Odzyskana płatność", body: `${body} — opłacone po przypomnieniu`, orderId: o.id },
      { dedupeKey: `order_paid:${o.id}`, fallback: paid }
    );
  }
  return notifyAdmins(paid, { dedupeKey: `order_paid:${o.id}` });
}

/** order_stuck — raz dziennie (od 08:00 Warszawa), zbiorczo. Wolane co godzine z crona. */
export async function notifyStuckOrders(now = Date.now()): Promise<NotifyResult | null> {
  if (!apnsConfigured()) return null;
  if (warsawHour(now) < STUCK_NOTIFY_FROM_HOUR) return null;
  const cutoff = new Date(now - STUCK_AFTER_DAYS * 86_400_000);
  const stuck = await prisma.order.findMany({
    where: {
      AND: [
        ORDER_VIEWS.to_ship,
        { OR: [{ paidAt: { lt: cutoff } }, { paidAt: null, createdAt: { lt: cutoff } }] },
      ],
    },
    select: { id: true, orderNumber: true, paidAt: true, createdAt: true },
  });
  if (!stuck.length) return { sent: 0, failed: 0, removed: 0 };
  stuck.sort((a, b) => (a.paidAt ?? a.createdAt).getTime() - (b.paidAt ?? b.createdAt).getTime());
  const oldest = stuck[0];
  const oldestDays = Math.floor((now - (oldest.paidAt ?? oldest.createdAt).getTime()) / 86_400_000);
  const n = stuck.length;
  return notifyAdmins({
    type: "order_stuck",
    title: `${n} ${plOrders(n)} ${plWaits(n)} > ${STUCK_AFTER_DAYS} dni`,
    body: `Najstarsze: ${oldest.orderNumber} (${oldestDays} dni od opłacenia)`,
    orderId: n === 1 ? oldest.id : null,
    extra: { view: "to_ship", count: n },
  }, { dedupeKey: `order_stuck:${warsawDay(now)}` });
}

/** shipment_problem — flaga zwrotu/problemu z dostawa (raz na zdarzenie przewoznika). */
export async function notifyShipmentProblem(orderId: string, marker: string, detail: string): Promise<NotifyResult | null> {
  if (!apnsConfigured()) return null;
  const o = await prisma.order.findUnique({ where: { id: orderId }, select: { orderNumber: true, customerName: true } });
  if (!o) return null;
  return notifyAdmins({
    type: "shipment_problem",
    title: `Problem z przesyłką ${o.orderNumber}`,
    body: [detail, shortName(o.customerName)].filter(Boolean).join(" · "),
    orderId,
  }, { dedupeKey: `shipment_problem:${orderId}:${marker}` });
}

/** support_message — nowa wiadomosc klienta w czacie (pierwsza albo po przeczytaniu przez admina). */
export async function notifySupportMessage(chatId: string, email: string, text: string, messageNo: number): Promise<NotifyResult | null> {
  if (!apnsConfigured()) return null;
  const preview = text.replace(/\s+/g, " ").trim();
  return notifyAdmins({
    type: "support_message",
    title: `Czat: ${email || "nowa wiadomość"}`,
    body: preview.length > 140 ? `${preview.slice(0, 139)}…` : preview,
    extra: { chatId },
  }, { dedupeKey: `support_message:${chatId}:${messageNo}` });
}

/** Test z panelu/aplikacji — na wszystkie urzadzenia zalogowanej osoby, bez filtra typow. */
export async function sendTestPush(adminUser: string): Promise<NotifyResult> {
  return notifyAdmins({
    type: "test",
    title: "KalkMate Admin",
    body: `Test powiadomień ✓ ${new Date().toLocaleTimeString("pl-PL", { timeZone: "Europe/Warsaw", hour: "2-digit", minute: "2-digit" })}`,
  }, { onlyAdminUser: adminUser });
}

export { isValidDeviceToken };
