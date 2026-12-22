// POST /api/mobile/auth/google — token ID z aplikacji Android: podpis (JWKS albo
// tokeninfo), iss/aud/exp/nonce/email_verified i reguly powiazania kont.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { createHash, generateKeyPairSync, sign as cryptoSign, type KeyObject } from "crypto";
import { prisma, uniq } from "./helpers/db";

const AUD = "123-web.apps.googleusercontent.com";
const kid = "g-kid-1";
const nonce = "losowy-nonce-android";
const nonceHash = createHash("sha256").update(nonce).digest("hex");
let privateKey: KeyObject;
let jwk: Record<string, unknown>;
/** Zachowanie udawanego Google. */
let jwksUp = true;
let tokeninfo: (token: string) => Response | Promise<Response>;
const calls: string[] = [];

beforeAll(() => {
  const kp = generateKeyPairSync("rsa", { modulusLength: 2048 });
  privateKey = kp.privateKey;
  jwk = { ...kp.publicKey.export({ format: "jwk" }), kid, alg: "RS256", use: "sig" };
  vi.stubGlobal("fetch", vi.fn(async (url: string | URL) => {
    const u = String(url);
    if (u === "https://www.googleapis.com/oauth2/v3/certs") {
      calls.push("jwks");
      if (!jwksUp) throw new TypeError("fetch failed");
      return Response.json({ keys: [jwk] });
    }
    if (u.startsWith("https://oauth2.googleapis.com/tokeninfo?id_token=")) {
      calls.push("tokeninfo");
      return tokeninfo(new URL(u).searchParams.get("id_token")!);
    }
    throw new Error(`nieoczekiwane zapytanie: ${u}`);
  }));
});

beforeEach(async () => {
  process.env.GOOGLE_CLIENT_ID = AUD;
  delete process.env.GOOGLE_MOBILE_CLIENT_IDS;
  jwksUp = true;
  calls.length = 0;
  tokeninfo = () => new Response("{}", { status: 400 });
  const { resetGoogleJwksCache } = await import("@/lib/googleSignIn");
  resetGoogleJwksCache();
});

function token(claims: Record<string, unknown>, opts: { kid?: string; alg?: string } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const enc = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const h = enc({ alg: opts.alg ?? "RS256", kid: opts.kid ?? kid });
  const p = enc({ iss: "https://accounts.google.com", aud: AUD, iat: now, exp: now + 3600, nonce: nonceHash, email_verified: true, ...claims });
  return `${h}.${p}.${cryptoSign("RSA-SHA256", Buffer.from(`${h}.${p}`), privateKey).toString("base64url")}`;
}

let ipSeq = 0;
async function google(idToken: unknown, body: Record<string, unknown> = { nonce }) {
  const { POST } = await import("@/app/api/mobile/auth/google/route");
  return POST(new NextRequest("http://x/api/mobile/auth/google", {
    method: "POST",
    headers: { "content-type": "application/json", "x-real-ip": `10.8.0.${++ipSeq}` },
    body: JSON.stringify({ idToken, deviceName: "Pixel", ...body }),
  }));
}

const mail = () => `${uniq("goo")}@example.test`;
const makeUser = (verified: boolean) => {
  const id = uniq("usr");
  return prisma.user.create({ data: { id, email: `${id}@example.test`, password: "$2a$04$hash", emailVerified: verified ? new Date() : null } });
};

describe("POST /api/mobile/auth/google", () => {
  it("nowe konto z saldem startowym; kolejne logowanie po sub mimo zmiany adresu", async () => {
    const sub = uniq("sub");
    const email = mail();
    const res = await google(token({ sub, email: email.toUpperCase(), name: "Jan Testowy" }));
    expect(res.status).toBe(200);
    const b = await res.json();
    expect(b).toMatchObject({ ok: true, created: true, tokenType: "Bearer", user: { email, name: "Jan Testowy", hasPassword: false, providers: ["google"] } });
    expect(b.user.tokenBalance).toBeGreaterThan(0);

    const again = await (await google(token({ sub, email: mail() }))).json();
    expect(again).toMatchObject({ created: false, user: { id: b.user.id, email } });
    expect(calls).toEqual(["jwks"]);
  });

  it("istniejace konto z potwierdzonym adresem: powiazane, haslo zostaje", async () => {
    const u = await makeUser(true);
    const b = await (await google(token({ sub: uniq("sub"), email: u.email }))).json();
    expect(b.user.id).toBe(u.id);
    expect((await prisma.user.findUnique({ where: { id: u.id } }))?.password).toBeTruthy();
  });

  it("niepotwierdzone konto z haslem (przejecie konta): haslo skasowane, stare sesje odwolane", async () => {
    const u = await makeUser(false);
    const { issueMobileSession } = await import("@/lib/mobileSession");
    const attacker = await issueMobileSession(u.id, { method: "password" });
    const res = await google(token({ sub: uniq("sub"), email: u.email }));
    expect(res.status).toBe(200);
    const row = await prisma.user.findUnique({ where: { id: u.id } });
    expect(row?.password).toBeNull();
    expect(row?.emailVerified).not.toBeNull();
    const { GET } = await import("@/app/api/mobile/me/route");
    const me = await GET(new NextRequest("http://x/api/mobile/me", { headers: { authorization: `Bearer ${attacker.accessToken}` } }));
    expect(me.status).toBe(401);
  });

  it("rownolegle pierwsze logowania (podwojne stukniecie): jedno konto, zadnego 500", async () => {
    const email = mail();
    const t = token({ sub: uniq("sub"), email });
    const res = await Promise.all([1, 2, 3].map(() => google(t)));
    expect(res.map((r) => r.status)).toEqual([200, 200, 200]);
    const bodies = await Promise.all(res.map((r) => r.json()));
    expect(new Set(bodies.map((b) => b.user.id)).size).toBe(1);
    expect(bodies.filter((b) => b.created)).toHaveLength(1);
    expect(await prisma.user.count({ where: { email } })).toBe(1);
  });

  it("stare konto z wielkimi literami w adresie: powiazane, bez duplikatu; ochrona niepotwierdzonego dziala", async () => {
    const id = uniq("Usr");
    await prisma.user.create({ data: { id, email: `Jan.${id}@Example.test`, password: "$2a$04$hash", emailVerified: null } });
    const email = `jan.${id}@example.test`.toLowerCase();
    const b = await (await google(token({ sub: uniq("sub"), email }))).json();
    expect(b).toMatchObject({ created: false, user: { id } });
    expect((await prisma.user.findUnique({ where: { id } }))?.password).toBeNull();
    expect(await prisma.user.findUnique({ where: { email } })).toBeNull();
  });

  it("kilka kont rozniacych sie wielkoscia liter: potwierdzone, potem dokladny adres, potem najstarsze", async () => {
    const add = (email: string, verified: boolean, day: number) => prisma.user.create({
      data: { id: uniq("usr"), email, password: "$2a$04$hash", emailVerified: verified ? new Date() : null, createdAt: new Date(Date.UTC(2025, 0, day)) },
    });
    const pick = async (email: string) => (await (await google(token({ sub: uniq("sub"), email }))).json()).user.id;

    // Obcy zalozyl niepotwierdzone "a@" obok prawdziwego "A@".
    const a = mail();
    const fake = await add(a, false, 1);
    const real = await add(a.toUpperCase(), true, 2);
    expect(await pick(a)).toBe(real.id);
    expect((await prisma.user.findUnique({ where: { id: fake.id } }))?.emailVerified).toBeNull();

    const b = mail();
    await add(b.toUpperCase(), true, 1);
    const exact = await add(b, true, 2);
    expect(await pick(b)).toBe(exact.id);

    const c = mail();
    await add(c.toUpperCase(), true, 2);
    const oldest = await add("G" + c.slice(1), true, 1);
    expect(await pick(c)).toBe(oldest.id);
  });

  it("adres niepotwierdzony przez Google: 403, nic nie powstaje i nic nie jest powiazane", async () => {
    const u = await makeUser(true);
    for (const v of [false, undefined, "false"]) {
      expect((await google(token({ sub: uniq("sub"), email: u.email, email_verified: v }))).status).toBe(403);
    }
    expect(await prisma.account.count({ where: { userId: u.id } })).toBe(0);
  });

  it("odrzuca: aud, iss, exp, iat, nonce, alg, podpis, kid, smieci", async () => {
    const email = mail();
    const base = { sub: uniq("sub"), email };
    const now = Math.floor(Date.now() / 1000);
    const bad = [
      token({ ...base, aud: "inna-aplikacja" }),
      token({ ...base, aud: [AUD] }),
      token({ ...base, iss: "https://evil.example" }),
      token({ ...base, exp: now - 3600 }),
      token({ ...base, exp: undefined }),
      token({ ...base, iat: now + 3600 }),
      token({ ...base, nonce: undefined }),
      token({ ...base, nonce }), // surowy nonce zamiast sha256
      token({ ...base, sub: "" }),
      token(base, { alg: "none" }),
      token(base, { alg: "HS256" }),
      token(base, { kid: "nieznany" }),
      token(base).split(".").slice(0, 2).join(".") + "." + Buffer.from("x".repeat(256)).toString("base64url"),
      token(base).split(".").slice(0, 2).join(".") + ".",
      "a.b.c",
      "x".repeat(9000),
    ];
    for (const t of bad) expect((await google(t)).status).toBe(401);
    expect(calls).not.toContain("tokeninfo");
    expect((await google(token(base), {})).status).toBe(400);
    expect((await google(undefined)).status).toBe(400);
    expect((await google({ a: 1 })).status).toBe(400);
    expect(await prisma.user.findUnique({ where: { email } })).toBeNull();
  });

  it("brak wyjscia do JWKS: podpis sprawdza tokeninfo, reszta nadal u nas", async () => {
    jwksUp = false;
    const sub = uniq("sub");
    const t = token({ sub, email: mail() });
    tokeninfo = () => new Response(JSON.stringify({ error: "invalid_token" }), { status: 400 });
    expect((await google(t)).status).toBe(401);
    tokeninfo = () => Response.json({ sub: "ktos-inny", aud: AUD });
    expect((await google(t)).status).toBe(401);
    tokeninfo = () => new Response("", { status: 503 });
    expect((await google(t)).status).toBe(503);
    tokeninfo = (x) => (x === t ? Response.json({ sub, aud: AUD }) : new Response("", { status: 400 }));
    expect((await google(t)).status).toBe(200);
    // Nieudane pobranie kluczy pamietane — nie czekamy na limit czasu przy kazdym logowaniu.
    expect(calls.filter((c) => c === "jwks")).toHaveLength(1);
    expect((await google(token({ sub, email: mail(), nonce: "zly" }))).status).toBe(401);
  });

  it("GOOGLE_MOBILE_CLIENT_IDS zastepuje ID klienta www; brak obu = 503 not_configured", async () => {
    process.env.GOOGLE_MOBILE_CLIENT_IDS = "a.apps.googleusercontent.com, b.apps.googleusercontent.com";
    expect((await google(token({ sub: uniq("sub"), email: mail(), aud: "b.apps.googleusercontent.com" }))).status).toBe(200);
    expect((await google(token({ sub: uniq("sub"), email: mail() }))).status).toBe(401);
    delete process.env.GOOGLE_MOBILE_CLIENT_IDS;
    delete process.env.GOOGLE_CLIENT_ID;
    const res = await google(token({ sub: uniq("sub"), email: mail() }));
    expect(res.status).toBe(503);
    expect((await res.json()).code).toBe("not_configured");
  });
});
