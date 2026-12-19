// Sciezki bledow, ktore dawniej byly polykane po cichu:
//  - lib/dbInit.ts ensureSchema(): blad konczyl sie sukcesem (undefined),
//  - POST /api/user/license/claim: blad linkowania DeviceSolve znikal w catch {}.
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma, uniq } from "./helpers/db";

let sessionEmail: string | null = null;
vi.mock("next-auth/next", () => ({ getServerSession: async () => (sessionEmail ? { user: { email: sessionEmail } } : null) }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));

// PrismaClient to Proxy — vi.spyOn(...).mockRestore() zostawia po sobie
// undefined zamiast metody. Podmieniamy wlasna wlasciwoscia i ja usuwamy.
const restores: (() => void)[] = [];
afterEach(() => { while (restores.length) restores.pop()!(); });
function override<T extends object, K extends keyof T>(obj: T, key: K, impl: T[K]): void {
  Object.defineProperty(obj, key, { value: impl, configurable: true, writable: true });
  restores.push(() => { delete (obj as Record<PropertyKey, unknown>)[key as PropertyKey]; });
}

describe("ensureSchema — blad nie jest polykany", () => {
  it("initDatabase: start serwera nie wstrzymuje konserwacji, blad idzie do wywolujacego", async () => {
    // Pierwszy test w pliku: ensureSchema nie bylo jeszcze wolane w tym procesie.
    const db = { prisma };
    const { initDatabase } = await import("@/lib/dbInit");
    const g = globalThis as unknown as { __kalkMaintenanceStarted?: boolean };
    g.__kalkMaintenanceStarted = false;
    const orig = db.prisma.$queryRawUnsafe.bind(db.prisma);
    override(db.prisma, "$queryRawUnsafe", ((sql: string, ...args: unknown[]) =>
      /PRAGMA table_info\("Device"\)/.test(sql) ? Promise.reject(new Error("disk I/O error (test)")) : orig(sql, ...args)) as typeof db.prisma.$queryRawUnsafe);
    await expect(initDatabase()).rejects.toThrow(/disk I\/O/);
    expect(g.__kalkMaintenanceStarted).toBe(true);
  });

  it("odrzuca przy bledzie, a kolejne wywolanie probuje od nowa i przechodzi", async () => {
    const { ensureSchema } = await import("@/lib/dbInit");
    const orig = prisma.$queryRawUnsafe.bind(prisma);
    let failed = false;
    override(prisma, "$queryRawUnsafe", ((sql: string, ...args: unknown[]) => {
      if (!failed && /PRAGMA table_info\("User"\)/.test(sql)) {
        failed = true;
        return Promise.reject(new Error("SQLITE_BUSY: database is locked (test)"));
      }
      return orig(sql, ...args);
    }) as typeof prisma.$queryRawUnsafe);
    await expect(ensureSchema()).rejects.toThrow(/SQLITE_BUSY/);
    expect(console.error).toHaveBeenCalledWith("[dbInit] ensureSchema fail:", expect.any(Error));
    // Obietnica wyzerowana — ponowienie wykonuje schemat od nowa (i juz przechodzi).
    await expect(ensureSchema()).resolves.toBeUndefined();
  });
});

describe("POST /api/user/license/claim — bledy po przyznaniu tokenow", () => {
  async function setup(code: string) {
    const userId = uniq("usr");
    sessionEmail = `${userId}@example.test`;
    await prisma.user.create({ data: { id: userId, email: sessionEmail, updatedAt: new Date() } });
    await prisma.license.create({ data: { id: uniq("lic"), code } });
    const deviceId = `DE:AD:${uniq("d").slice(-8)}`;
    await prisma.device.create({ data: { deviceId, licenseCode: code } });
    await prisma.deviceSolve.create({ data: { deviceId, licenseCode: code, question: "2+2", answer: "4" } });
    return { userId, deviceId };
  }
  const post = (code: string) =>
    new NextRequest("http://x/api/user/license/claim", {
      method: "POST",
      body: JSON.stringify({ code }),
      headers: { "content-type": "application/json", "x-forwarded-for": `10.0.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` },
    });

  it("bez bledu: brak warning, DeviceSolve i kalkulator podpiete — takze przy wpisie dopasowanym tolerancyjnie", async () => {
    const { userId, deviceId } = await setup("fuzzy0case-codel");
    const { POST } = await import("@/app/api/user/license/claim/route");
    // "0" wpisane jako "O", "l" jako "1" — kod kanoniczny z bazy musi trafic do Device/DeviceSolve.
    const res = await POST(post("FUZZYOCASE-CODE1"));
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, code: "fuzzy0case-codel" });
    expect(body.warning).toBeUndefined();
    expect((await prisma.deviceSolve.findFirst({ where: { deviceId } }))?.userId).toBe(userId);
    expect((await prisma.device.findUnique({ where: { deviceId } }))?.userId).toBe(userId);
  });

  it("blad DeviceSolve.updateMany: ok + warning + console.warn (dawniej cisza)", async () => {
    const { userId } = await setup("warn-case-code01");
    const { POST } = await import("@/app/api/user/license/claim/route");
    // OSTATNI test w pliku: spy na delegacie Prismy psuje kolejne wywolania
    // tego delegata (Proxy), a mockRestore zostawia undefined — patrz override().
    const spy = vi.spyOn(prisma.deviceSolve, "updateMany").mockRejectedValueOnce(new Error("SQLITE_BUSY (test)"));
    const res = await POST(post("warn-case-code01"));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body).toMatchObject({ ok: true, alreadyActivated: false });
    expect(body.warning).toMatch(/historii rozwiązań/);
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining(`linkowanie DeviceSolve nieudane user=${userId}`), expect.any(Error));
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
