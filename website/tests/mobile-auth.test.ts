// API aplikacji mobilnej — logowanie (haslo, Sign in with Apple), tokeny Bearer
// (rotacja refresh, odwolanie po zmianie hasla), wylogowanie, usuniecie konta.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { createHash, generateKeyPairSync, sign as cryptoSign, type KeyObject } from "crypto";
import { prisma, seedOrder, uniq } from "./helpers/db";

let ipSeq = 0;
function req(path: string, opts: { method?: string; body?: unknown; token?: string; ip?: string } = {}) {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-real-ip": opts.ip ?? `10.9.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`,
  };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  return new NextRequest(`http://x${path}`, {
    method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"),
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
}

async function makeUser(opts: { password?: string | null; verified?: boolean; email?: string } = {}) {
  const id = uniq("usr");
  const email = (opts.email ?? `${id}@example.test`).toLowerCase();
  const password = opts.password === undefined ? "haslo-testowe-1" : opts.password;
  await prisma.user.create({
    data: {
      id,
      email,
      name: "Kasia",
      password: password ? await bcrypt.hash(password, 4) : null,
      emailVerified: opts.verified === false ? null : new Date(),
    },
  });
  return { id, email, password };
}

const login = async (email: string, password: string) => {
  const { POST } = await import("@/app/api/mobile/auth/login/route");
  return POST(req("/api/mobile/auth/login", { body: { email, password, deviceName: "iPhone Kasi" } }));
};
const me = async (token?: string) => {
  const { GET } = await import("@/app/api/mobile/me/route");
  return GET(req("/api/mobile/me", { token }));
};
const refresh = async (refreshToken: string) => {
  const { POST } = await import("@/app/api/mobile/auth/refresh/route");
  return POST(req("/api/mobile/auth/refresh", { body: { refreshToken } }));
};

describe("POST /api/mobile/auth/login", () => {
  it("wydaje tokeny i profil; /me dziala z Bearer, bez tokenu 401", async () => {
    const u = await makeUser();
    const res = await login(u.email.toUpperCase(), u.password!);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, tokenType: "Bearer", expiresIn: 3600, user: { email: u.email, hasPassword: true } });
    expect(body.accessToken).toMatch(/^kma_/);
    expect(body.refreshToken).toMatch(/^kmr_/);
    expect(res.headers.get("cache-control")).toBe("no-store");

    // W bazie tylko hashe.
    const rows = await prisma.$queryRawUnsafe<{ accessHash: string; deviceName: string }[]>(
      `SELECT "accessHash", "deviceName" FROM "MobileSession" WHERE "userId" = ?`, u.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].accessHash).toBe(createHash("sha256").update(body.accessToken).digest("hex"));
    expect(rows[0].deviceName).toBe("iPhone Kasi");

    const ok = await me(body.accessToken);
    expect(ok.status).toBe(200);
    expect((await ok.json()).user.email).toBe(u.email);

    const no = await me();
    expect(no.status).toBe(401);
    expect(no.headers.get("www-authenticate")).toContain("Bearer");
    expect((await me("kma_" + "A".repeat(43))).status).toBe(401);
    // Refresh token nie dziala jako access token.
    expect((await me(body.refreshToken)).status).toBe(401);
  });

  it("zle haslo 401, niepotwierdzony e-mail 403 z kodem, brak pol 400", async () => {
    const u = await makeUser();
    const bad = await login(u.email, "zle-haslo");
    expect(bad.status).toBe(401);
    expect((await bad.json()).code).toBe("invalid");

    const nv = await makeUser({ verified: false });
    const r = await login(nv.email, nv.password!);
    expect(r.status).toBe(403);
    expect((await r.json()).code).toBe("email_not_verified");

    const { POST } = await import("@/app/api/mobile/auth/login/route");
    expect((await POST(req("/api/mobile/auth/login", { body: { email: "" } }))).status).toBe(400);
  });

  it("limit prob logowania per e-mail (jak www) — 429 z Retry-After", async () => {
    const u = await makeUser();
    let last: Response | null = null;
    for (let i = 0; i < 11; i++) last = await login(u.email, "zle-haslo-" + i);
    expect(last!.status).toBe(429);
    expect(Number(last!.headers.get("retry-after"))).toBeGreaterThan(0);
  });
});

/** Przesuwa ostatnia rotacje w przeszlosc. */
const ageRotation = (userId: string, ms: number) =>
  prisma.$executeRawUnsafe(`UPDATE "MobileSession" SET "rotatedAt" = ? WHERE "userId" = ?`, new Date(Date.now() - ms).toISOString(), userId);
const sessionCount = async (userId: string) =>
  (await prisma.$queryRawUnsafe<unknown[]>(`SELECT 1 FROM "MobileSession" WHERE "userId" = ?`, userId)).length;

describe("refresh: zgubiona odpowiedz (okno 60 s)", () => {
  it("ponowienie tym samym tokenem zwraca te sama pare i nie przedluza okna", async () => {
    const u = await makeUser();
    const first = await (await login(u.email, u.password!)).json();
    const second = await (await refresh(first.refreshToken)).json(); // telefon nie dostal tej odpowiedzi
    await ageRotation(u.id, 50_000);
    const again = await refresh(first.refreshToken);
    expect(again.status).toBe(200);
    const b = await again.json();
    expect([b.accessToken, b.refreshToken]).toEqual([second.accessToken, second.refreshToken]);
    expect((await me(b.accessToken)).status).toBe(200);
    // Powtorka 50 s po rotacji nie zaczela liczyc od nowa.
    const [row] = await prisma.$queryRawUnsafe<{ rotatedAt: string }[]>(`SELECT "rotatedAt" FROM "MobileSession" WHERE "userId" = ?`, u.id);
    expect(Date.now() - new Date(row.rotatedAt).getTime()).toBeGreaterThanOrEqual(50_000);
    await ageRotation(u.id, 61_000);
    expect((await refresh(first.refreshToken)).status).toBe(401);
    expect(await sessionCount(u.id)).toBe(0);
  });

  it("starszy token niz bezposrednio poprzedni nie dziala nawet w oknie", async () => {
    const u = await makeUser();
    const r1 = await (await login(u.email, u.password!)).json();
    const r2 = await (await refresh(r1.refreshToken)).json();
    const r3 = await (await refresh(r2.refreshToken)).json();
    expect((await refresh(r1.refreshToken)).status).toBe(401);
    expect((await me(r3.accessToken)).status).toBe(200);
  });

  it("rownolegle odswiezenia dostaja te sama, dzialajaca pare", async () => {
    const u = await makeUser();
    const t = await (await login(u.email, u.password!)).json();
    const res = await Promise.all([1, 2, 3, 4].map(() => refresh(t.refreshToken)));
    expect(res.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    const bodies = await Promise.all(res.map((r) => r.json()));
    expect(new Set(bodies.map((b) => b.refreshToken)).size).toBe(1);
    expect((await me(bodies[0].accessToken)).status).toBe(200);
    expect((await refresh(bodies[0].refreshToken)).status).toBe(200);
  });

  it("zmiana hasla i wygasla sesja zamykaja okno", async () => {
    const { bumpSessionVersion } = await import("@/lib/auth");
    const a = await makeUser();
    const t = await (await login(a.email, a.password!)).json();
    await refresh(t.refreshToken);
    await bumpSessionVersion(a.id);
    expect((await refresh(t.refreshToken)).status).toBe(401);

    const b = await makeUser();
    const t2 = await (await login(b.email, b.password!)).json();
    await refresh(t2.refreshToken);
    await prisma.$executeRawUnsafe(`UPDATE "MobileSession" SET "refreshExpiresAt" = ? WHERE "userId" = ?`, new Date(Date.now() - 1000).toISOString(), b.id);
    expect((await refresh(t2.refreshToken)).status).toBe(401);
  });

  it("wylogowanie tokenem sprzed rotacji konczy sesje i usuwa telefon z powiadomien", async () => {
    const u = await makeUser();
    const t = await (await login(u.email, u.password!)).json();
    const { POST: registerPush } = await import("@/app/api/mobile/push/device/route");
    expect((await registerPush(req("/api/mobile/push/device", { body: { token: "f".repeat(64) }, token: t.accessToken }))).status).toBe(200);
    const next = await (await refresh(t.refreshToken)).json();
    const { POST } = await import("@/app/api/mobile/auth/logout/route");
    await POST(req("/api/mobile/auth/logout", { body: { refreshToken: t.refreshToken }, token: t.accessToken }));
    expect((await me(next.accessToken)).status).toBe(401);
    expect((await refresh(next.refreshToken)).status).toBe(401);
    expect((await refresh(t.refreshToken)).status).toBe(401);
    expect(await sessionCount(u.id)).toBe(0);
    expect(await prisma.$queryRawUnsafe<unknown[]>(`SELECT 1 FROM "CustomerPushDevice" WHERE "userId" = ?`, u.id)).toHaveLength(0);
  });

  it("tabela sprzed okna: kolumny dochodza, zalogowane sesje zostaja, brak daty rotacji = brak okna", async () => {
    const u = await makeUser();
    const t = await (await login(u.email, u.password!)).json();
    const t2 = await (await refresh(t.refreshToken)).json();
    for (const c of ["rotatedAt", "rotationSalt"]) await prisma.$executeRawUnsafe(`ALTER TABLE "MobileSession" DROP COLUMN "${c}"`);
    vi.resetModules(); // jak start nowej wersji serwera na starej bazie
    const { refreshMobileSession, ensureMobileSessionTable } = await import("@/lib/mobileSession");
    await Promise.all([ensureMobileSessionTable(), ensureMobileSessionTable()]);
    const cols = await prisma.$queryRawUnsafe<{ name: string }[]>(`PRAGMA table_info("MobileSession")`);
    expect(cols.map((c) => c.name)).toEqual(expect.arrayContaining(["rotatedAt", "rotationSalt"]));
    const r = await refreshMobileSession(t2.refreshToken);
    expect(r.ok).toBe(true);
    await prisma.$executeRawUnsafe(`UPDATE "MobileSession" SET "rotatedAt" = NULL WHERE "userId" = ?`, u.id);
    expect((await refreshMobileSession(t2.refreshToken)).ok).toBe(false);
    expect(await sessionCount(u.id)).toBe(0);
  });
});

describe("tokeny: refresh, odwolanie, wylogowanie", () => {
  it("refresh rotuje tokeny; ponowne uzycie starego refresh odwoluje cala sesje", async () => {
    const u = await makeUser();
    const first = await (await login(u.email, u.password!)).json();

    const r1 = await refresh(first.refreshToken);
    expect(r1.status).toBe(200);
    const second = await r1.json();
    expect(second.accessToken).not.toBe(first.accessToken);
    expect((await me(first.accessToken)).status).toBe(401); // stary access juz niewazny
    expect((await me(second.accessToken)).status).toBe(200);

    // Ktos uzywa skradzionego starego refresh tokenu (po oknie na zgubiona odpowiedz) -> sesja odwolana.
    await ageRotation(u.id, 61_000);
    expect((await refresh(first.refreshToken)).status).toBe(401);
    expect((await me(second.accessToken)).status).toBe(401);
    expect((await refresh(second.refreshToken)).status).toBe(401);
  });

  it("wygasly access token -> 401, refresh nadal dziala", async () => {
    const u = await makeUser();
    const t = await (await login(u.email, u.password!)).json();
    await prisma.$executeRawUnsafe(`UPDATE "MobileSession" SET "accessExpiresAt" = ? WHERE "userId" = ?`,
      new Date(Date.now() - 1000).toISOString(), u.id);
    expect((await me(t.accessToken)).status).toBe(401);
    expect((await refresh(t.refreshToken)).status).toBe(200);
  });

  it("zmiana/reset hasla (bumpSessionVersion) uniewaznia tokeny aplikacji", async () => {
    const u = await makeUser();
    const t = await (await login(u.email, u.password!)).json();
    const { bumpSessionVersion } = await import("@/lib/auth");
    await bumpSessionVersion(u.id);
    expect((await me(t.accessToken)).status).toBe(401);
    expect((await refresh(t.refreshToken)).status).toBe(401);
    // Nowe logowanie dziala.
    const t2 = await (await login(u.email, u.password!)).json();
    expect((await me(t2.accessToken)).status).toBe(200);
  });

  it("logout konczy sesje (takze samym refresh tokenem)", async () => {
    const u = await makeUser();
    const { POST } = await import("@/app/api/mobile/auth/logout/route");
    const a = await (await login(u.email, u.password!)).json();
    expect((await POST(req("/api/mobile/auth/logout", { body: {}, token: a.accessToken }))).status).toBe(200);
    expect((await me(a.accessToken)).status).toBe(401);
    expect((await refresh(a.refreshToken)).status).toBe(401);

    const b = await (await login(u.email, u.password!)).json();
    await POST(req("/api/mobile/auth/logout", { body: { refreshToken: b.refreshToken } }));
    expect((await me(b.accessToken)).status).toBe(401);
  });
});

describe("rejestracja i reset hasla — te same handlery co www", () => {
  it("register zaklada niepotwierdzone konto, login wymaga potwierdzenia", async () => {
    const { POST } = await import("@/app/api/mobile/auth/register/route");
    const email = `${uniq("reg")}@example.test`;
    const res = await POST(req("/api/mobile/auth/register", { body: { email, password: "dobrehaslo1", name: "Ola" } }));
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ success: true, needsVerification: true });
    const user = await prisma.user.findUnique({ where: { email } });
    expect(user?.emailVerified).toBeNull();
    expect((await login(email, "dobrehaslo1")).status).toBe(403);
  });

  it("forgot-password: neutralna odpowiedz", async () => {
    const { POST } = await import("@/app/api/mobile/auth/forgot-password/route");
    const res = await POST(req("/api/mobile/auth/forgot-password", { body: { email: "nikt@example.test" } }));
    expect(res.status).toBe(200);
    expect((await res.json()).ok).toBe(true);
  });
});

describe("DELETE /api/mobile/account", () => {
  it("konto z haslem: zle haslo 403, dobre — konto usuniete, zamowienia zostaja odpiete, tokeny niewazne", async () => {
    const u = await makeUser();
    const t = await (await login(u.email, u.password!)).json();
    const orderId = await seedOrder({ amount: 29900, email: u.email, status: "paid" });
    await prisma.order.update({ where: { id: orderId }, data: { userId: u.id } });
    await prisma.note.create({ data: { userId: u.id, title: "n", content: "c", position: 0 } });

    const { DELETE } = await import("@/app/api/mobile/account/route");
    const bad = await DELETE(req("/api/mobile/account", { method: "DELETE", body: { password: "zle" }, token: t.accessToken }));
    expect(bad.status).toBe(403);
    const ok = await DELETE(req("/api/mobile/account", { method: "DELETE", body: { password: u.password }, token: t.accessToken }));
    expect(ok.status).toBe(200);
    expect(await prisma.user.findUnique({ where: { id: u.id } })).toBeNull();
    expect(await prisma.note.count({ where: { userId: u.id } })).toBe(0);
    expect((await prisma.order.findUnique({ where: { id: orderId } }))?.userId).toBeNull();
    expect((await me(t.accessToken)).status).toBe(401);
    const left = await prisma.$queryRawUnsafe<unknown[]>(`SELECT 1 FROM "MobileSession" WHERE "userId" = ?`, u.id);
    expect(left).toHaveLength(0);
  });

  it("konto bez hasla (Apple): wymaga frazy USUŃ KONTO", async () => {
    const u = await makeUser({ password: null });
    const { issueMobileSession } = await import("@/lib/mobileSession");
    const t = await issueMobileSession(u.id, { method: "apple" });
    const { DELETE } = await import("@/app/api/mobile/account/route");
    const r = await DELETE(req("/api/mobile/account", { method: "DELETE", body: {}, token: t.accessToken }));
    expect(r.status).toBe(400);
    expect((await r.json()).confirmPhrase).toBe("USUŃ KONTO");
    const ok = await DELETE(req("/api/mobile/account", { method: "DELETE", body: { confirm: "usun konto" }, token: t.accessToken }));
    expect(ok.status).toBe(200);
    expect(await prisma.user.findUnique({ where: { id: u.id } })).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Sign in with Apple — wlasny klucz RSA udaje JWKS Apple
// ---------------------------------------------------------------------------
describe("POST /api/mobile/auth/apple", () => {
  let privateKey: KeyObject;
  const kid = "test-kid-1";
  const realFetch = globalThis.fetch;
  let jwksUp = true;
  const appleCalls: { url: string; timeout: boolean }[] = [];

  beforeAll(async () => {
    const kp = generateKeyPairSync("rsa", { modulusLength: 2048 });
    privateKey = kp.privateKey;
    const jwk = { ...kp.publicKey.export({ format: "jwk" }), kid, alg: "RS256", use: "sig" };
    vi.stubGlobal("fetch", vi.fn(async (url: string | URL, init?: RequestInit) => {
      if (String(url).startsWith("https://appleid.apple.com/")) appleCalls.push({ url: String(url), timeout: init?.signal instanceof AbortSignal });
      if (/\/auth\/(token|revoke)$/.test(String(url))) return Response.json({ refresh_token: "apple-refresh" });
      if (String(url) === "https://appleid.apple.com/auth/keys" && !jwksUp) throw new TypeError("fetch failed");
      if (String(url) === "https://appleid.apple.com/auth/keys") {
        return new Response(JSON.stringify({ keys: [jwk] }), { status: 200, headers: { "content-type": "application/json" } });
      }
      return realFetch(url);
    }));
    const { resetAppleJwksCache } = await import("@/lib/appleSignIn");
    resetAppleJwksCache();
  });
  afterEach(() => { delete process.env.APPLE_CLIENT_IDS; });

  function appleToken(claims: Record<string, unknown>, opts: { kid?: string } = {}) {
    const now = Math.floor(Date.now() / 1000);
    const h = Buffer.from(JSON.stringify({ alg: "RS256", kid: opts.kid ?? kid })).toString("base64url");
    const p = Buffer.from(JSON.stringify({
      iss: "https://appleid.apple.com", aud: "pl.kalkmate.app", iat: now, exp: now + 600, ...claims,
    })).toString("base64url");
    const s = cryptoSign("RSA-SHA256", Buffer.from(`${h}.${p}`), privateKey).toString("base64url");
    return `${h}.${p}.${s}`;
  }
  const nonce = "losowy-nonce-123";
  const nonceHash = createHash("sha256").update(nonce).digest("hex");
  const apple = async (identityToken: string, extra: Record<string, unknown> = {}) => {
    const { POST } = await import("@/app/api/mobile/auth/apple/route");
    return POST(req("/api/mobile/auth/apple", { body: { identityToken, nonce, ...extra } }));
  };

  it("nowy uzytkownik: konto z potwierdzonym e-mailem, saldo startowe; drugie logowanie po sub", async () => {
    const sub = uniq("apple");
    const email = `${uniq("ap")}@example.test`;
    const res = await apple(appleToken({ sub, email, email_verified: "true", nonce: nonceHash }), { fullName: "Jan Kowalski" });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, created: true, user: { email, name: "Jan Kowalski", hasPassword: false, providers: ["apple"] } });
    expect(body.user.tokenBalance).toBeGreaterThan(0);
    expect((await me(body.accessToken)).status).toBe(200);

    // Kolejne logowanie: Apple nie wysyla juz e-maila — wystarcza powiazanie po sub.
    const again = await apple(appleToken({ sub, nonce: nonceHash }));
    expect(again.status).toBe(200);
    const b2 = await again.json();
    expect(b2.created).toBe(false);
    expect(b2.user.id).toBe(body.user.id);
  });

  it("istniejace konto z tym samym (potwierdzonym przez Apple) e-mailem zostaje powiazane", async () => {
    const u = await makeUser();
    const sub = uniq("apple");
    const res = await apple(appleToken({ sub, email: u.email, email_verified: true, nonce: nonceHash }));
    expect(res.status).toBe(200);
    expect((await res.json()).user.id).toBe(u.id);
    const acc = await prisma.account.findFirst({ where: { provider: "apple", providerAccountId: sub } });
    expect(acc?.userId).toBe(u.id);
  });

  it("niepotwierdzone konto z haslem: haslo skasowane przed powiazaniem (jak Google)", async () => {
    const u = await makeUser({ verified: false });
    const res = await apple(appleToken({ sub: uniq("apple"), email: u.email, email_verified: "true", nonce: nonceHash }));
    expect(res.status).toBe(200);
    const row = await prisma.user.findUnique({ where: { id: u.id } });
    expect(row?.password).toBeNull();
    expect(row?.emailVerified).not.toBeNull();
  });

  it("e-mail niepotwierdzony przez Apple — bez powiazania z istniejacym kontem (403)", async () => {
    const u = await makeUser();
    const res = await apple(appleToken({ sub: uniq("apple"), email: u.email, email_verified: "false", nonce: nonceHash }));
    expect(res.status).toBe(403);
    expect(await prisma.account.count({ where: { userId: u.id, provider: "apple" } })).toBe(0);
  });

  it("„Ukryj mój e-mail”: osobne konto na adres przekaźnikowy", async () => {
    const relay = `${uniq("x")}@privaterelay.appleid.com`;
    const res = await apple(appleToken({ sub: uniq("apple"), email: relay, email_verified: true, is_private_email: "true", nonce: nonceHash }));
    expect(res.status).toBe(200);
    expect((await res.json()).user).toMatchObject({ email: relay, privateRelayEmail: true });
  });

  it("odrzuca: zla aplikacja (aud), zly nonce, brak nonce, wygasly, podrobiony podpis, nieznany kid", async () => {
    const sub = uniq("apple");
    const email = `${uniq("ap")}@example.test`;
    const base = { sub, email, email_verified: true, nonce: nonceHash };
    expect((await apple(appleToken({ ...base, aud: "com.evil.app" }))).status).toBe(401);
    expect((await apple(appleToken({ ...base, nonce: "zly" }))).status).toBe(401);
    const { POST } = await import("@/app/api/mobile/auth/apple/route");
    expect((await POST(req("/api/mobile/auth/apple", { body: { identityToken: appleToken(base) } }))).status).toBe(400);
    expect((await apple(appleToken({ ...base, exp: Math.floor(Date.now() / 1000) - 3600 }))).status).toBe(401);
    expect((await apple(appleToken({ ...base, iss: "https://evil.example" }))).status).toBe(401);
    const t = appleToken(base);
    const forged = t.split(".").slice(0, 2).join(".") + "." + Buffer.from("x".repeat(256)).toString("base64url");
    expect((await apple(forged))).toHaveProperty("status", 401);
    expect((await apple(appleToken(base, { kid: "inny-kid" }))).status).toBe(401);
    expect(await prisma.user.findUnique({ where: { email } })).toBeNull();
  });

  it("nonce z tokenu (skrot) podany wprost zamiast surowej wartosci: 401", async () => {
    const t = appleToken({ sub: uniq("apple"), email: `${uniq("ap")}@example.test`, email_verified: true, nonce: nonceHash });
    expect((await apple(t, { nonce: nonceHash })).status).toBe(401);
    expect((await apple(t)).status).toBe(200);
  });

  it("Apple nie odpowiada: 503 unavailable (nie „zly token”), kazde zapytanie ma limit czasu", async () => {
    const { resetAppleJwksCache } = await import("@/lib/appleSignIn");
    const t = appleToken({ sub: uniq("apple"), email: `${uniq("ap")}@example.test`, email_verified: true, nonce: nonceHash });
    resetAppleJwksCache();
    jwksUp = false;
    try {
      const res = await apple(t);
      expect(res.status).toBe(503);
      expect((await res.json()).code).toBe("unavailable");
    } finally { jwksUp = true; }

    const ec = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    Object.assign(process.env, {
      APPLE_TEAM_ID: "TEAM123456", APPLE_KEY_ID: "KEY1234567",
      APPLE_PRIVATE_KEY: ec.privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    });
    try {
      const ok = await (await apple(t, { authorizationCode: "kod" })).json();
      const { DELETE } = await import("@/app/api/mobile/account/route");
      const del = await DELETE(req("/api/mobile/account", { method: "DELETE", body: { confirm: "USUŃ KONTO" }, token: ok.accessToken }));
      expect(del.status).toBe(200);
      await vi.waitFor(() => expect(new Set(appleCalls.map((c) => c.url.split("/auth/")[1]))).toEqual(new Set(["keys", "token", "revoke"])));
      expect(appleCalls.every((c) => c.timeout)).toBe(true);
    } finally {
      for (const k of ["APPLE_TEAM_ID", "APPLE_KEY_ID", "APPLE_PRIVATE_KEY"]) delete process.env[k];
    }
  });

  it("APPLE_CLIENT_IDS: dodatkowy bundle ID (np. wersja testowa)", async () => {
    process.env.APPLE_CLIENT_IDS = "pl.kalkmate.app,pl.kalkmate.app.dev";
    const res = await apple(appleToken({ sub: uniq("apple"), email: `${uniq("ap")}@example.test`, email_verified: true, nonce: nonceHash, aud: "pl.kalkmate.app.dev" }));
    expect(res.status).toBe(200);
  });
});
