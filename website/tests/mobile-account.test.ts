// API aplikacji mobilnej — dane konta (Bearer): zamowienia z osia czasu,
// kalkulatory, tokeny, historia rozwiazan, notatki/sprawdziany, polecenia,
// program partnerski, powiadomienia. Izolacja kont.
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { prisma, seedOrder, uniq } from "./helpers/db";
import { issueMobileSession } from "@/lib/mobileSession";

function req(path: string, token: string | undefined, opts: { method?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json", "x-real-ip": "10.20.30.40" };
  if (token) headers.authorization = `Bearer ${token}`;
  return new NextRequest(`http://x${path}`, {
    method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"),
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
}

async function account() {
  const id = uniq("usr");
  const email = `${id}@example.test`;
  await prisma.user.create({ data: { id, email, emailVerified: new Date() } });
  await prisma.$executeRaw`UPDATE "User" SET "tokenBalance" = ${1_234_567} WHERE "id" = ${id}`.catch(() => {});
  const t = await issueMobileSession(id, { method: "password" });
  return { id, email, token: t.accessToken };
}

describe("GET /api/mobile/orders", () => {
  it("zamowienia konta + po e-mailu, bez danych wewnetrznych, os czasu i link sledzenia", async () => {
    const a = await account();
    const other = await account();
    const shipped = await seedOrder({ amount: 29900, email: a.email, status: "paid", fulfillmentStatus: "shipped", adminNotes: "TAJNE" });
    await prisma.order.update({
      where: { id: shipped },
      data: { userId: a.id, paidAt: new Date(), shippedAt: new Date(), trackingNumber: "123456789012345678901234", pickupPoint: "WAW01M" },
    });
    await seedOrder({ amount: 100, email: a.email, status: "pending" });
    await seedOrder({ amount: 999, email: other.email, status: "paid" });

    const { GET } = await import("@/app/api/mobile/orders/route");
    const res = await GET(req("/api/mobile/orders", a.token));
    expect(res.status).toBe(200);
    const { orders } = await res.json();
    expect(orders).toHaveLength(2);
    expect(JSON.stringify(orders)).not.toContain("TAJNE");
    const s = orders.find((o: { id: string }) => o.id === shipped);
    expect(s.stage).toBe("shipped");
    expect(s.steps.map((x: { key: string; done: boolean }) => `${x.key}:${x.done}`)).toEqual([
      "placed:true", "paid:true", "packing:true", "shipped:true", "delivered:false",
    ]);
    expect(s.tracking).toMatchObject({ carrier: "InPost" });
    expect(s.tracking.url).toContain("inpost.pl");
    const p = orders.find((o: { id: string }) => o.id !== shipped);
    expect(p.stage).toBe("placed");
    expect(p.tracking).toBeNull();

    expect((await GET(req("/api/mobile/orders", undefined))).status).toBe(401);
  });
});

describe("orderTimeline", () => {
  it("anulowane i dostarczone", async () => {
    const { orderTimeline } = await import("@/lib/mobileAccount");
    const base = { createdAt: new Date(), paidAt: null, shippedAt: null, deliveredAt: null };
    expect(orderTimeline({ ...base, status: "cancelled", fulfillmentStatus: null }).stage).toBe("cancelled");
    expect(orderTimeline({ ...base, status: "paid", fulfillmentStatus: "cancelled", paidAt: new Date() }).stage).toBe("cancelled");
    expect(orderTimeline({ ...base, status: "paid", fulfillmentStatus: "fulfilled", deliveredAt: new Date() }).stage).toBe("delivered");
    expect(orderTimeline({ ...base, status: "paid", fulfillmentStatus: "packing" }).stage).toBe("packing");
  });
});

describe("/api/mobile/devices", () => {
  it("lista tylko wlasnych kalkulatorow, odpiecie, cudzego nie da sie odpiac", async () => {
    const a = await account();
    const b = await account();
    const mine = `AA:${uniq("d").slice(-10)}`.toUpperCase();
    const theirs = `BB:${uniq("d").slice(-10)}`.toUpperCase();
    await prisma.device.create({ data: { deviceId: mine, userId: a.id, firmwareVersion: "3.1.0", unlockCode: "9876" } });
    await prisma.device.create({ data: { deviceId: theirs, userId: b.id } });

    const { GET, DELETE } = await import("@/app/api/mobile/devices/route");
    const list = await (await GET(req("/api/mobile/devices", a.token))).json();
    expect(list.devices.map((d: { deviceId: string }) => d.deviceId)).toEqual([mine]);
    expect(JSON.stringify(list)).not.toContain("9876"); // kod AI nigdy w odpowiedzi

    expect((await DELETE(req(`/api/mobile/devices?deviceId=${encodeURIComponent(theirs)}`, a.token, { method: "DELETE" }))).status).toBe(404);
    expect((await prisma.device.findUnique({ where: { deviceId: theirs } }))?.userId).toBe(b.id);
    expect((await DELETE(req(`/api/mobile/devices?deviceId=${encodeURIComponent(mine)}`, a.token, { method: "DELETE" }))).status).toBe(200);
    expect((await prisma.device.findUnique({ where: { deviceId: mine } }))?.userId).toBeNull();
  });

  it("parowanie kodem AI (te same reguly co www)", async () => {
    const a = await account();
    const id = `CC:${uniq("d").slice(-10)}`.toUpperCase();
    await prisma.device.create({ data: { deviceId: id } });
    await prisma.$executeRaw`UPDATE "Device" SET "unlockCode" = ${"4321"} WHERE "deviceId" = ${id}`;
    const { POST } = await import("@/app/api/mobile/devices/route");
    expect((await POST(req("/api/mobile/devices", a.token, { body: { deviceId: id, unlockCode: "0000" } }))).status).toBe(403);
    const ok = await POST(req("/api/mobile/devices", a.token, { body: { deviceId: id, unlockCode: "4321" } }));
    expect(ok.status).toBe(200);
    expect((await prisma.device.findUnique({ where: { deviceId: id } }))?.userId).toBe(a.id);
  });
});

describe("tokeny, historia, notatki, sprawdziany", () => {
  it("saldo i zuzycie, historia stronicowana, notatki/sprawdziany tylko wlasne", async () => {
    const a = await account();
    const b = await account();
    const dev = `DD:${uniq("d").slice(-10)}`.toUpperCase();
    await prisma.device.create({ data: { deviceId: dev, userId: a.id } });
    for (let i = 0; i < 3; i++) {
      await prisma.deviceSolve.create({
        data: { deviceId: dev, userId: a.id, question: `Zadanie ${i}: $x^2$`, answer: "$$x=2$$", createdAt: new Date(Date.now() - i * 1000) },
      });
    }
    await prisma.note.create({ data: { userId: a.id, title: "Wzory", content: "$a^2+b^2$", position: 0 } });
    await prisma.note.create({ data: { userId: b.id, title: "Cudza", content: "x", position: 0 } });
    await prisma.test.create({ data: { userId: a.id, title: "Sprawdzian", content: "1. ...", position: 0 } });

    const tokens = await (await (await import("@/app/api/mobile/tokens/route")).GET(req("/api/mobile/tokens", a.token))).json();
    expect(tokens).toMatchObject({ ok: true, balance: 1_234_567, solvesInPeriod: 3 });
    expect(tokens.usage[0].solves).toBe(3);

    const { GET: solves } = await import("@/app/api/mobile/solves/route");
    const p1 = await (await solves(req("/api/mobile/solves?limit=2", a.token))).json();
    expect(p1.items).toHaveLength(2);
    expect(p1.items[0].question).toBe("Zadanie 0: $x^2$");
    expect(p1.nextBefore).toBeTruthy();
    const p2 = await (await solves(req(`/api/mobile/solves?limit=2&before=${encodeURIComponent(p1.nextBefore)}`, a.token))).json();
    expect(p2.items).toHaveLength(1);
    expect(p2.nextBefore).toBeNull();
    expect((await (await solves(req("/api/mobile/solves", b.token))).json()).items).toHaveLength(0);

    const notes = await (await (await import("@/app/api/mobile/notes/route")).GET(req("/api/mobile/notes", a.token))).json();
    expect(notes.notes.map((n: { title: string }) => n.title)).toEqual(["Wzory"]);
    const tests = await (await (await import("@/app/api/mobile/tests/route")).GET(req("/api/mobile/tests", a.token))).json();
    expect(tests.tests.map((n: { title: string }) => n.title)).toEqual(["Sprawdzian"]);
  });
});

describe("zdjecia zadan", () => {
  it("solves podaje zdjecie zrobione przed rozwiazaniem; plik tylko dla wlasciciela", async () => {
    const { mkdir, writeFile, unlink } = await import("fs/promises");
    const path = (await import("path")).default;
    const { CAPTURES_DIR, ensureCaptureTable } = await import("@/lib/captures");
    const a = await account();
    const b = await account();
    const dev = uniq("D").replace(/[^A-Za-z0-9]/g, "").slice(-12);
    await prisma.device.create({ data: { deviceId: dev, userId: a.id } });
    await ensureCaptureTable();
    const now = Date.now();
    const cap = async (name: string, at: number, user: string) => {
      await prisma.$executeRaw`INSERT INTO "Capture" ("filename","deviceId","userId","createdAt","size","legacy")
        VALUES (${name}, ${dev}, ${user}, ${at}, 3, 0)`;
      return name;
    };
    const solve = (question: string, mode: string, at: number) =>
      prisma.deviceSolve.create({ data: { deviceId: dev, userId: a.id, mode, question, answer: "x", createdAt: new Date(at) } });
    const f1 = await cap(`t1_${dev}.jpg`, now - 600_000, a.id);
    await solve("[zdjecie kamery]", "image", now - 580_000);
    // zdjecie bez rozwiazania (blad AI), potem ponowienie — liczy sie ostatnie
    await cap(`t2_${dev}.jpg`, now - 100_000, a.id);
    const f3 = await cap(`t3_${dev}.jpg`, now - 60_000, a.id);
    await solve("[zdjecie kamery]", "image", now - 30_000);
    await solve("2+2", "text", now - 20_000);
    await cap(`t4_${dev}.jpg`, now - 5_000, b.id); // zdjecie innego konta z tego samego urzadzenia
    await solve("[zdjecie kamery]", "image", now - 1_000);

    const { GET: solves } = await import("@/app/api/mobile/solves/route");
    const { items } = await (await solves(req("/api/mobile/solves", a.token))).json();
    expect(items.map((s: { photo: string | null }) => s.photo)).toEqual([null, null, f3, f1]);

    await mkdir(CAPTURES_DIR, { recursive: true });
    const file = path.join(CAPTURES_DIR, f3);
    await writeFile(file, Buffer.from([0xff, 0xd8, 0xff]));
    try {
      const { GET } = await import("@/app/api/mobile/captures/[filename]/route");
      const get = (token: string | undefined, filename: string) =>
        GET(req(`/api/mobile/captures/${filename}`, token), { params: Promise.resolve({ filename }) });
      const ok = await get(a.token, f3);
      expect(ok.status).toBe(200);
      expect(ok.headers.get("content-type")).toBe("image/jpeg");
      expect((await ok.arrayBuffer()).byteLength).toBe(3);
      expect((await get(b.token, f3)).status).toBe(404);
      expect((await get(undefined, f3)).status).toBe(401);
      expect((await get(a.token, "../../.env")).status).toBe(404);
      expect((await get(a.token, f1)).status).toBe(404); // wiersz jest, plik skasowany
    } finally {
      await unlink(file).catch(() => {});
    }
  });
});

describe("polecenia, partner, powiadomienia, profil", () => {
  it("referral bez oplaconego zamowienia: brak kodu; z zamowieniem — kod i link", async () => {
    const a = await account();
    const { GET } = await import("@/app/api/mobile/referral/route");
    expect(await (await GET(req("/api/mobile/referral", a.token))).json()).toMatchObject({ ok: true, eligible: false, code: null });
    const o = await seedOrder({ amount: 29900, email: a.email, status: "paid" });
    await prisma.order.update({ where: { id: o }, data: { userId: a.id, paidAt: new Date() } });
    const r = await (await GET(req("/api/mobile/referral", a.token))).json();
    expect(r.eligible).toBe(true);
    expect(r.shareUrl).toBe(`https://kalkmate.pl/?ref=${r.code}`);
  });

  it("affiliate: bez kodu — puste dane; redeem bez kodu odrzucony", async () => {
    const a = await account();
    const { GET } = await import("@/app/api/mobile/affiliate/route");
    const s = await (await GET(req("/api/mobile/affiliate", a.token))).json();
    expect(s).toMatchObject({ ok: true, code: null, commissions: [], payouts: [] });
    const { POST } = await import("@/app/api/mobile/affiliate/redeem/route");
    const r = await POST(req("/api/mobile/affiliate/redeem", a.token, { body: { kind: "tokens", amountCents: 1000 } }));
    expect(r.status).toBe(400);
  });

  it("zgoda marketingowa: wlaczenie i wycofanie; podsumowania partnera tylko dla partnera", async () => {
    const a = await account();
    const { GET, POST } = await import("@/app/api/mobile/notifications/route");
    expect(await (await GET(req("/api/mobile/notifications", a.token))).json()).toMatchObject({ marketing: false, affiliateSummaries: null });
    expect(await (await POST(req("/api/mobile/notifications", a.token, { body: { marketing: true } }))).json()).toMatchObject({ marketing: true });
    expect(await (await POST(req("/api/mobile/notifications", a.token, { body: { marketing: false } }))).json()).toMatchObject({ marketing: false });
    expect((await POST(req("/api/mobile/notifications", a.token, { body: { affiliateSummaries: false } }))).status).toBe(400);
  });

  it("PATCH /me zmienia imie, za dlugie odrzuca", async () => {
    const a = await account();
    const { PATCH } = await import("@/app/api/mobile/me/route");
    const ok = await (await PATCH(req("/api/mobile/me", a.token, { method: "PATCH", body: { name: " Ola " } }))).json();
    expect(ok.user.name).toBe("Ola");
    expect((await PATCH(req("/api/mobile/me", a.token, { method: "PATCH", body: { name: "x".repeat(101) } }))).status).toBe(400);
  });
});

describe("rysunki w rozwiazaniach", () => {
  it("solves oddaje rysunki wyslane kalkulatorowi, w kolejnosci podpisow", async () => {
    const { recordSolveFigures } = await import("@/lib/solveFigures");
    const { figureLineToWire } = await import("@/lib/figures");
    const a = await account();
    const dev = uniq("D").replace(/[^A-Za-z0-9]/g, "").slice(-12);
    await prisma.device.create({ data: { deviceId: dev, userId: a.id } });
    const solve = (answer: string, at: number) =>
      prisma.deviceSolve.create({ data: { deviceId: dev, userId: a.id, mode: "text", question: "q", answer, createdAt: new Date(at) } });
    const now = Date.now();
    const plain = await solve("x = 2", now - 2000);
    const drawn = await solve("A\n[Rysunek]\nB\n[Rysunek]", now - 1000);
    const f1 = figureLineToWire('@RYS {"typ":"wykres","x":[-3,3],"funkcje":[{"f":"x^2"}]}');
    const f2 = figureLineToWire('@RYS {"typ":"rownia","kat":30,"sily":{"Q":"mg"}}');
    expect(f1.startsWith("@IMG 250 64 ")).toBe(true);
    await recordSolveFigures(plain.id, "x = 2");
    await recordSolveFigures(drawn.id, `A\n${f1}\nB\n${f2}\n@IMG zepsute`);

    const { GET } = await import("@/app/api/mobile/solves/route");
    const { items } = await (await GET(req("/api/mobile/solves", a.token))).json();
    expect(items.map((s: { figures: string[] }) => s.figures)).toEqual([[f1, f2], []]);
  });
});
