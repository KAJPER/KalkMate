// Raz na `npm test`: buduje szablonowa baze SQLite (prisma db push — offline,
// bez generowania klienta) i dokłada tabele/kolumny z runtime'owego ensureSchema()
// (dbInit.ts). Pliki testowe kopiuja ten szablon (setupEnv.ts) — szybko i izolowanie.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export default async function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kalkmate-tpl-"));
  const tpl = path.join(dir, "template.db");
  const url = `file:${tpl}`;
  const root = path.resolve(__dirname, "../..");

  execFileSync(
    process.execPath,
    [path.join(root, "node_modules/prisma/build/index.js"), "db", "push", "--skip-generate", "--accept-data-loss"],
    { cwd: root, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" },
  );

  // Kolumny/tabele tworzone przez aplikacje w runtime (raw SQL).
  process.env.DATABASE_URL = url;
  const { ensureSchema } = await import("../../src/lib/dbInit");
  const { prisma } = await import("../../src/lib/db");
  const noop = () => {};
  const saved = { log: console.log, warn: console.warn, error: console.error };
  console.log = noop; console.warn = noop; console.error = noop; // dbInit logs every ALTER
  try { await ensureSchema(); } finally { Object.assign(console, saved); }
  // Zmiana journal_mode z WAL wymaga wylacznego dostepu — inne polaczenie z puli
  // Prismy (jeszcze otwarte po ensureSchema) dawalo losowo "database is locked"
  // (zdarzalo sie juz przed 2026-12, ok. co drugi `npm test` pod obciazeniem).
  // Zamykamy pule i ponawiamy na swiezym polaczeniu.
  for (let attempt = 1; ; attempt++) {
    await prisma.$disconnect();
    try {
      await prisma.$queryRawUnsafe("PRAGMA wal_checkpoint(TRUNCATE)");
      await prisma.$queryRawUnsafe("PRAGMA journal_mode=DELETE");
      break;
    } catch (e) {
      if (attempt >= 10 || !/database is locked/i.test(String((e as Error)?.message))) throw e;
      await new Promise((r) => setTimeout(r, 100 * attempt));
    }
  }
  await prisma.$disconnect();

  process.env.KM_TEST_TEMPLATE_DB = tpl;

  return () => {
    fs.rmSync(dir, { recursive: true, force: true });
  };
}
