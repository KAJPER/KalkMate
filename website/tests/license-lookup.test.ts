// Wyszukiwanie licencji po wpisie klienta (lib/licenseTokens.ts): dokladne,
// bez kresek, rozmyte (l/i/1/|/!, 0/o) po kolumnie License."codeKey" z
// indeksem — zamiast czytania calej tabeli licencji przy kazdym chybieniu.
import { describe, expect, it } from "vitest";
import { prisma, uniq } from "./helpers/db";
import { activateLicenseForTokens, ensureLicenseCodeKey, fuzzyLicenseKey, normalizeLicenseInput } from "@/lib/licenseTokens";

async function seedLicense(code: string): Promise<string> {
  const id = uniq("lic");
  await prisma.license.create({ data: { id, code } });
  return id;
}

async function seedUser(): Promise<string> {
  const id = uniq("usr");
  await prisma.user.create({ data: { id, email: `${id}@example.test`, updatedAt: new Date() } });
  return id;
}

// Dawny algorytm (findMany calej tabeli + filtr w pamieci) — punkt odniesienia.
async function oldFuzzyHits(raw: string): Promise<string[]> {
  const code = normalizeLicenseInput(raw);
  const noDash = code.replace(/-/g, "");
  const key = fuzzyLicenseKey(code);
  const keyNoDash = fuzzyLicenseKey(noDash);
  const all = await prisma.license.findMany({ select: { code: true } });
  return all.filter((l) => { const k = fuzzyLicenseKey(l.code); return k === key || k === keyNoDash; }).map((l) => l.code);
}

describe("License.codeKey — kolumna, indeks, backfill", () => {
  it("kolumna i indeks istnieja (ensureSchema w szablonie bazy)", async () => {
    const cols = await prisma.$queryRawUnsafe<{ name: string }[]>(`PRAGMA table_info("License")`);
    expect(cols.map((c) => c.name)).toContain("codeKey");
    const idx = await prisma.$queryRawUnsafe<{ name: string }[]>(`PRAGMA index_list("License")`);
    expect(idx.map((i) => i.name)).toContain("License_codeKey_idx");
    const plan = await prisma.$queryRawUnsafe<{ detail: string }[]>(
      `EXPLAIN QUERY PLAN SELECT "code" FROM "License" WHERE "codeKey" IN ('a', 'b')`,
    );
    expect(plan.map((p) => p.detail).join(" ")).toMatch(/License_codeKey_idx/);
  });

  it("licencja dodana z pominieciem kodu aplikacji (codeKey NULL) dostaje klucz przy wyszukiwaniu", async () => {
    await seedLicense("abcl-efgh0jk+mn=p"); // Prisma create nie zna codeKey -> NULL
    const before = await prisma.$queryRaw<{ codeKey: string | null }[]>`SELECT "codeKey" FROM "License" WHERE "code" = 'abcl-efgh0jk+mn=p'`;
    expect(before[0].codeKey).toBeNull();
    const userId = await seedUser();
    // "l" wpisane jako "1", "0" jako "o" — tylko dopasowanie rozmyte to znajdzie.
    const res = await activateLicenseForTokens(userId, "ABC1-EFGHOJK+MN=P");
    expect(res).toMatchObject({ ok: true, code: "abcl-efgh0jk+mn=p", alreadyActivated: false });
    const after = await prisma.$queryRaw<{ codeKey: string | null }[]>`SELECT "codeKey" FROM "License" WHERE "code" = 'abcl-efgh0jk+mn=p'`;
    expect(after[0].codeKey).toBe(fuzzyLicenseKey("abcl-efgh0jk+mn=p"));
    expect(await ensureLicenseCodeKey()).toBe(0); // nic juz nie zostalo do uzupelnienia
  });
});

describe("activateLicenseForTokens — wyszukiwanie", () => {
  it("dokladne, ze spacjami/dlugimi kreskami, bez kresek (nowe kody w grupach)", async () => {
    await seedLicense("qwer-tyu+ipa%sdf");
    await seedLicense("zxcvbnmasdfghjkq");
    const u = await seedUser();
    expect(await activateLicenseForTokens(u, " QWER–TYU+IPA%SDF ")).toMatchObject({ ok: true, code: "qwer-tyu+ipa%sdf" });
    expect(await activateLicenseForTokens(u, "ZXCV-BNMA-SDFG-HJKQ")).toMatchObject({ ok: true, code: "zxcvbnmasdfghjkq" });
  });

  it("rozmyte dopasowanie niejednoznaczne = odrzucone; brak = odrzucone", async () => {
    await seedLicense("amb1guous-code=1");
    await seedLicense("ambiguous-code=l");
    const u = await seedUser();
    // Oba kody maja ten sam klucz rozmyty, a wpis nie pasuje dokladnie do zadnego.
    expect(await activateLicenseForTokens(u, "ambIguous-code=I")).toEqual({ ok: false, reason: "invalid" });
    expect(await activateLicenseForTokens(u, "no-such-license!")).toEqual({ ok: false, reason: "invalid" });
  });

  it("zbior trafien rozmytych = dawny algorytm (pelny skan) dla wielu wpisow", async () => {
    const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789-+=%";
    let seed = 1;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed / 2 ** 31; };
    const codes: string[] = [];
    for (let i = 0; i < 300; i++) {
      // Duzo l/i/1/0/o, zeby klucze rozmyte sie powtarzaly.
      const c = Array.from({ length: 16 }, () => (rnd() < 0.5 ? "li10o"[Math.floor(rnd() * 5)] : alphabet[Math.floor(rnd() * alphabet.length)])).join("");
      codes.push(c);
    }
    for (const c of new Set(codes)) {
      if (!(await prisma.license.findUnique({ where: { code: c } }))) await seedLicense(c);
    }
    await ensureLicenseCodeKey();
    const inputs = codes.slice(0, 120).map((c, i) => (i % 2 ? c.replace(/l/g, "1").replace(/0/g, "O") : c.replace(/i/g, "!").replace(/-/g, "")));
    for (const raw of inputs) {
      const code = normalizeLicenseInput(raw);
      const noDash = code.replace(/-/g, "");
      const rows = await prisma.$queryRaw<{ code: string }[]>`
        SELECT "code" FROM "License" WHERE "codeKey" IN (${fuzzyLicenseKey(code)}, ${fuzzyLicenseKey(noDash)})`;
      expect(rows.map((r) => r.code).sort()).toEqual((await oldFuzzyHits(raw)).sort());
    }
  });
});
