import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { LICENSE_TOKENS } from "@/lib/tokenGrants";

// Model tokenowy (2026-10): licencja z pudelka kalkulatora = jednorazowe
// doladowanie LICENSE_TOKENS na konto, ktore ja aktywuje. Wspolne dla
// POST /api/user/license/claim i POST /api/subscription/redeem.
//
// Jednorazowosc: kolumna License."tokensGrantedAt" (poza Prisma schema,
// leniwie — patrz tez lib/dbInit.ts). Przyznanie tokenow = warunkowy UPDATE
// licencji (isUsed = 0 AND tokensGrantedAt IS NULL AND nie nalezy do innego
// konta) + UPDATE salda w JEDNEJ transakcji. Licencje wykorzystane w starym
// modelu (isUsed = 1) nie dostaja tokenow wstecz.

let _colReady = false;
export async function ensureLicenseTokensColumn(): Promise<void> {
  if (_colReady) return;
  try {
    const cols = await prisma.$queryRawUnsafe<{ name: string }[]>(`PRAGMA table_info("License")`);
    if (!cols.some((c) => c.name === "tokensGrantedAt")) {
      await prisma.$executeRawUnsafe(`ALTER TABLE "License" ADD COLUMN "tokensGrantedAt" TEXT`);
    }
    _colReady = true;
  } catch (e) {
    // Rownolegly ALTER z innego zadania ("duplicate column") — kolumna jest.
    const msg = String((e as Error)?.message || e);
    if (/duplicate column/i.test(msg)) {
      _colReady = true;
      return;
    }
    console.error("[licenseTokens] ensure column fail:", e);
    throw e;
  }
}

// === Klucz rozmyty licencji (kolumna License."codeKey") ===
// Kolumna poza Prisma schema (runtime ALTER, jak tokensGrantedAt) + indeks.
// Backfill: wszystkie wiersze z NULL — przy starcie (dbInit) i przed kazdym
// wyszukiwaniem rozmytym (zwykle 0 wierszy, zapytanie po indeksie), wiec
// licencje dodane dowolna sciezka (panel, skrypty) nie wypadaja z dopasowania.
// Kod licencji sie nie zmienia, wiec raz policzony klucz jest aktualny.
let _codeKeyColReady = false;
export async function ensureLicenseCodeKey(): Promise<number> {
  if (!_codeKeyColReady) {
    const cols = await prisma.$queryRawUnsafe<{ name: string }[]>(`PRAGMA table_info("License")`);
    if (!cols.some((c) => c.name === "codeKey")) {
      try {
        await prisma.$executeRawUnsafe(`ALTER TABLE "License" ADD COLUMN "codeKey" TEXT`);
      } catch (e) {
        // Rownolegly ALTER z innego zadania — kolumna jest; inny blad = rzuc.
        if (!/duplicate column/i.test(String((e as Error)?.message || e))) throw e;
      }
    }
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "License_codeKey_idx" ON "License" ("codeKey")`);
    _codeKeyColReady = true;
  }
  let filled = 0;
  for (;;) {
    const rows = await prisma.$queryRaw<{ id: string; code: string }[]>`
      SELECT "id", "code" FROM "License" WHERE "codeKey" IS NULL LIMIT 500`;
    if (!rows.length) return filled;
    await prisma.$transaction(
      rows.map((r) => prisma.$executeRaw`UPDATE "License" SET "codeKey" = ${fuzzyLicenseKey(r.code)} WHERE "id" = ${r.id}`),
    );
    filled += rows.length;
  }
}

export async function readLicenseTokensGrantedAt(licenseId: string): Promise<string | null> {
  await ensureLicenseTokensColumn();
  const rows = await prisma.$queryRaw<{ tokensGrantedAt: string | null }[]>`
    SELECT "tokensGrantedAt" FROM "License" WHERE "id" = ${licenseId} LIMIT 1
  `;
  return rows?.[0]?.tokensGrantedAt ?? null;
}

export type LicenseActivation =
  | { ok: false; reason: "invalid" }
  | {
      ok: true;
      code: string;
      tokensGranted: number;
      tokenBalance: number;
      alreadyActivated: boolean;
      message: string;
    };

export const LICENSE_INVALID_MSG =
  "Nieprawidłowy lub niedostępny kod licencji. Sprawdź znaki z kartki: kod ma 16 znaków, zwróć uwagę na - = + % oraz l / 1 / i. Jeśli nadal nie działa, napisz na kontakt@kalkmate.pl ze zdjęciem kartki.";

// === Tolerancja przepisywania kodu z kartki (2026-12-09) ===
// Stare kody (do 12.2026): 16 znakow z [a-z], [1-9] i "-+=%", drukowane
// Courierem 9 pt — klienci mylili l/1/i, 0/o, dlugie kreski z "-", dodawali
// spacje. Wpis jest najpierw normalizowany (spacje, kreski, wielkosc liter),
// a gdy dokladne trafienie nie wyjdzie, szukamy po "kluczu rozmytym"
// (l/i/1/| = jeden znak, 0 = o). Dopasowanie rozmyte tylko gdy JEDNOZNACZNE.
// Nowe kody (licenses/route.ts) maja alfabet bez mylacych znakow.
export function normalizeLicenseInput(raw: string): string {
  return String(raw || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[‐-―−⁃﹘﹣－]/g, "-") // kreski/minusy -> "-"
    .replace(/[\s ​]+/g, "");
}

export function fuzzyLicenseKey(code: string): string {
  return code.replace(/[li1|!]/g, "1").replace(/0/g, "o");
}

function maskCode(code: string): string {
  return code.length <= 4 ? "****" : `${code.slice(0, 2)}${"*".repeat(Math.max(0, code.length - 4))}${code.slice(-2)}`;
}

async function findLicenseByInput(raw: string) {
  const code = normalizeLicenseInput(raw);
  if (!code) return { license: null, code, fuzzy: false };
  const exact = await prisma.license.findUnique({ where: { code } });
  if (exact) return { license: exact, code, fuzzy: false };
  // Bez separatorow (nowe kody drukowane w grupach "ABCD EFGH ..." / "ABCD-EFGH-...").
  // Stare kody zawieraja "-" jako znak kodu, wiec probujemy obu wariantow.
  const noDash = code.replace(/-/g, "");
  if (noDash !== code && noDash.length === 16) {
    const byNoDash = await prisma.license.findUnique({ where: { code: noDash } });
    if (byNoDash) return { license: byNoDash, code: noDash, fuzzy: true };
  }
  // Rozmyte: po kolumnie License."codeKey" (= fuzzyLicenseKey(code)) z
  // indeksem — wczesniej kazde chybienie czytalo CALA tabele licencji do
  // pamieci (perf 2026-12). Wiersze bez klucza (nowe licencje z dowolnej
  // sciezki INSERT) sa uzupelniane tuz przed zapytaniem.
  const key = fuzzyLicenseKey(code);
  const keyNoDash = fuzzyLicenseKey(noDash);
  await ensureLicenseCodeKey();
  const hits = await prisma.$queryRaw<{ code: string }[]>`
    SELECT "code" FROM "License" WHERE "codeKey" IN (${key}, ${keyNoDash})`;
  if (hits.length === 1) {
    const license = await prisma.license.findUnique({ where: { code: hits[0].code } });
    return { license, code, fuzzy: true };
  }
  return { license: null, code, fuzzy: false, ambiguous: hits.length > 1 };
}

function fmtTokens(n: number): string {
  return n % 1_000_000 === 0 ? `${n / 1_000_000} mln` : n.toLocaleString("pl-PL");
}

// `onlyIf` — dodatkowy warunek SQL na wiersz "License", sprawdzany atomowo z
// przyznaniem (automatyczne tokeny z pudelka, lib/boxLicense.ts). Niespelniony =
// nic sie nie zmienia, licencja zostaje wolna do recznego wpisania.
export async function activateLicenseForTokens(
  userId: string,
  rawCode: string,
  onlyIf?: Prisma.Sql,
): Promise<LicenseActivation> {
  if (!normalizeLicenseInput(rawCode)) return { ok: false, reason: "invalid" };

  await ensureLicenseTokensColumn();

  const found = await findLicenseByInput(rawCode);
  const license = found.license;
  if (!license) {
    // Log (z zamaskowanym kodem) — wczesniej nieudane proby nie zostawialy
    // zadnego sladu i nie dalo sie ustalic, co klienci wpisuja.
    console.log(
      `[license] claim fail user=${userId} code=${maskCode(found.code)} len=${found.code.length} reason=${"ambiguous" in found && found.ambiguous ? "ambiguous" : "notfound"}`,
    );
    return { ok: false, reason: "invalid" };
  }
  if (found.fuzzy) console.log(`[license] dopasowanie tolerancyjne user=${userId} code=${maskCode(license.code)}`);
  // Licencja innego konta — ten sam komunikat (anty-enumeracja).
  if (
    (license.claimedByUserId && license.claimedByUserId !== userId) ||
    (license.usedBy && license.usedBy !== userId)
  ) {
    console.log(`[license] claim fail user=${userId} code=${maskCode(license.code)} reason=otherAccount`);
    return { ok: false, reason: "invalid" };
  }

  const now = new Date();
  const result = await prisma.$transaction(async (tx) => {
    // Warunkowe "zajecie" przyznania — tylko pierwsza aktywacja nieuzytej
    // licencji. Dwa rownolegle zadania: wygrywa jedno (drugie = 0 wierszy).
    const granted = await tx.$executeRaw`
      UPDATE "License" SET "tokensGrantedAt" = ${now.toISOString()}
      WHERE "id" = ${license.id}
        AND "isUsed" = 0
        AND "tokensGrantedAt" IS NULL
        AND ("claimedByUserId" IS NULL OR "claimedByUserId" = ${userId})
        AND ("usedBy" IS NULL OR "usedBy" = ${userId})
        ${onlyIf ? Prisma.sql`AND (${onlyIf})` : Prisma.empty}
    `;
    if (onlyIf && Number(granted) !== 1) throw new LicenseRaceError();
    // Przypiecie do konta (takze przy ponownej aktywacji tego samego kodu
    // przez to samo konto — idempotentne). Warunek wlasciciela w WHERE.
    const claimed = await tx.license.updateMany({
      where: {
        id: license.id,
        AND: [
          { OR: [{ claimedByUserId: null }, { claimedByUserId: userId }] },
          { OR: [{ usedBy: null }, { usedBy: userId }] },
        ],
      },
      data: {
        claimedByUserId: userId,
        isUsed: true,
        usedBy: userId,
        usedAt: license.usedAt ?? now,
      },
    });
    if (claimed.count !== 1) {
      // Wyscig z innym kontem — wycofaj cala transakcje.
      throw new LicenseRaceError();
    }
    const tokensGranted = Number(granted) === 1 ? LICENSE_TOKENS : 0;
    if (tokensGranted > 0) {
      await tx.$executeRaw`
        UPDATE "User" SET "tokenBalance" = COALESCE("tokenBalance", 0) + ${tokensGranted}
        WHERE "id" = ${userId}
      `;
    }
    const rows = await tx.$queryRaw<{ tokenBalance: number | bigint | null }[]>`
      SELECT "tokenBalance" FROM "User" WHERE "id" = ${userId} LIMIT 1
    `;
    return { tokensGranted, tokenBalance: Number(rows?.[0]?.tokenBalance ?? 0) };
  }).catch((e) => {
    if (e instanceof LicenseRaceError) return null;
    throw e;
  });

  if (!result) {
    console.log(`[license] claim fail user=${userId} code=${maskCode(license.code)} reason=race`);
    return { ok: false, reason: "invalid" };
  }

  const alreadyActivated = result.tokensGranted === 0;
  return {
    ok: true,
    code: license.code,
    tokensGranted: result.tokensGranted,
    tokenBalance: result.tokenBalance,
    alreadyActivated,
    message: alreadyActivated
      ? "Ta licencja była już wcześniej aktywowana — tokeny przyznaje się tylko raz na licencję."
      : `Licencja aktywowana! Dodano ${fmtTokens(result.tokensGranted)} tokenów AI do Twojego konta.`,
  };
}

class LicenseRaceError extends Error {}
