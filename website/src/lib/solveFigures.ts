// Rysunki z rozwiazan (lib/figures) zapisane przy DeviceSolve, zeby aplikacja mobilna
// mogla je pokazac. W `answer` stoi podpis "[Rysunek]"; n-ty podpis = n-ty rysunek.
// Kolumna poza Prisma schema (jak transport w lib/deviceTransport.ts): JSON z liniami
// "@IMG <szer> <wys> <base64 XBM>" — dokladnie tymi, ktore dostal kalkulator.
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

const MAX_FIGURES = 4;
const IMG_LINE = /^@IMG \d{1,3} \d{1,3} [A-Za-z0-9+/]+=*$/;

let _ready = false;
async function ensureFiguresColumn(): Promise<void> {
  if (_ready) return;
  const has = async () =>
    (await prisma.$queryRawUnsafe<{ name: string }[]>(`PRAGMA table_info("DeviceSolve")`)).some((c) => c.name === "figures");
  if (!(await has())) {
    try {
      await prisma.$executeRawUnsafe(`ALTER TABLE "DeviceSolve" ADD COLUMN "figures" TEXT`);
    } catch (e) {
      if (!(await has())) throw e; // rownolegle zadanie moglo dodac kolumne pierwsze
    }
  }
  _ready = true;
}

/** `solution` = tekst wyslany kalkulatorowi (z liniami @IMG). Bez rysunkow nic nie zapisuje. */
export async function recordSolveFigures(solveId: string, solution: string): Promise<void> {
  if (!solution.includes("@IMG ")) return;
  const figures = solution.split("\n").filter((l) => IMG_LINE.test(l)).slice(0, MAX_FIGURES);
  if (!figures.length) return;
  await ensureFiguresColumn();
  await prisma.$executeRaw`UPDATE "DeviceSolve" SET "figures" = ${JSON.stringify(figures)} WHERE "id" = ${solveId}`;
}

export async function figuresForSolves(ids: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (!ids.length) return out;
  await ensureFiguresColumn();
  const rows = await prisma.$queryRaw<{ id: string; figures: string }[]>`
    SELECT "id", "figures" FROM "DeviceSolve" WHERE "figures" IS NOT NULL AND "id" IN (${Prisma.join(ids)})`;
  for (const r of rows) {
    try {
      const f: unknown = JSON.parse(r.figures);
      if (Array.isArray(f)) out.set(r.id, f.filter((x): x is string => typeof x === "string"));
    } catch { /* uszkodzony wpis — rozwiazanie bez rysunku */ }
  }
  return out;
}
