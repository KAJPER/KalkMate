import { prisma } from "@/lib/db";
import { ensureCaptureTable, ensureCapturesIndexed, purgeOldCaptures, captureRetentionDays } from "@/lib/captures";
import { ensureDailyUsageTable, purgeOldDailyUsage } from "@/lib/aiCost";
import { ensureDeviceTokenHashColumn } from "@/lib/device-auth";
import { ensureDeviceLogTable } from "@/lib/deviceLog";
import { ensureDeviceSwitchColumns } from "@/lib/deviceSwitch";
import { ensureProductSerialTables } from "@/lib/productSerial";
import { purgeOldFunnelEvents } from "@/lib/funnel";
import { ensureShopPriceTables } from "@/lib/shopPrice";
import { ensureBannerTable } from "@/lib/siteBanners";
import { ensureInventorySchema } from "@/lib/inventory";
import { ensureLicenseCodeKey } from "@/lib/licenseTokens";
import { ensureBoxLicenseColumns } from "@/lib/boxLicense";

// Inicjalizacja bazy przy starcie serwera (wolane z src/instrumentation.ts).
//
// Baza produkcyjna NIE jest zarzadzana migracjami Prismy — czesc kolumn
// istnieje tylko dzieki recznym/leniwym ALTER TABLE i jest uzywana wylacznie
// przez $queryRaw/$executeRaw (patrz komentarz na gorze prisma/schema.prisma).
// ensureSchema() idempotentnie dodaje brakujace kolumny (PRAGMA table_info),
// ustawia PRAGMA dla SQLite i zaklada indeksy. Nic tu nie usuwa ani nie
// przepisuje danych.

type ColumnSpec = [column: string, ddl: string];

// Kolumny uzywane raw SQL-em w website/src (grep $queryRaw/$executeRaw).
// Typy/defaulty zgodne z uzyciem w kodzie. Kolumny obecne tez w schema.prisma
// (np. Device.unlockCode/deviceToken) sa tu dla starszych kopii bazy — ALTER
// wykona sie tylko gdy kolumny brak.
const RAW_COLUMNS: Record<string, ColumnSpec[]> = {
  User: [
    ["tokenBalance", "INTEGER DEFAULT 0"], // saldo efektywnych tokenow AI
    ["aiModel", "TEXT"],                   // wybrany model OpenRouter ("default" | "<vendor>/<model>")
    ["aiMode", "TEXT"],                    // "matura" | "raw" | "custom"
    ["aiCustomPrompt", "TEXT"],            // wlasny system prompt (tryb "custom"), lib/aiCustomPrompt.ts
  ],
  Device: [
    ["unlockCode", "TEXT"],
    ["deviceToken", "TEXT"],
    ["deviceTokenHash", "TEXT"],          // sha256(deviceToken) hex — lib/device-auth.ts
    ["promptMode", "TEXT"],               // legacy per-device tryb prompta
    ["failedPairs", "INTEGER DEFAULT 0"], // anty brute-force parowania
    ["lockedUntil", "TEXT"],              // ISO — blokada parowania
    ["rentalUntil", "DATETIME"],          // lib/deviceRental.ts
    ["rentalLocked", "INTEGER DEFAULT 0"],
    ["firmwareVersion", "TEXT"],
    ["lastIp", "TEXT"],
    ["otaChannel", "TEXT"],               // "stable" | "beta" | NULL (= stable) — lib/firmwareChannels.ts
    ["lastTransport", "TEXT"],            // "wifi" | "ble" — lib/deviceTransport.ts (BLE relay)
    ["lastBleRelayAt", "BIGINT"],        // ms — ostatnie zadanie przez telefon
    ["lastRelayApp", "TEXT"],             // "<platforma>/<wersja>" aplikacji relay
  ],
  DeviceSolve: [
    ["transport", "TEXT"],                // "wifi" | "ble" | NULL (= Wi-Fi) — lib/deviceTransport.ts
    ["relayApp", "TEXT"],
  ],
  Order: [
    ["personalizedCode", "TEXT"], // lib/orderPersonalization.ts
    ["personalizedName", "TEXT"],
    ["quantity", "INTEGER NOT NULL DEFAULT 1"], // zamowienie wielu sztuk
    ["personalizationJson", "TEXT"],             // [{"code","name"}] per sztuka
    ["readyToShipAt", "INTEGER"],                // unix s — „Zrobione — zostało wysłać" (lib/orderReadyToShip.ts)
  ],
  Visit: [
    ["host", "TEXT"],
    ["landing", "INTEGER"], // lib/attribution.ts
    ["channel", "TEXT"],
    ["source", "TEXT"],
    ["medium", "TEXT"],
    ["campaign", "TEXT"],
  ],
  EmailVerification: [
    ["targetEmail", "TEXT"], // migracja 20260624000002
  ],
  License: [
    ["tokensGrantedAt", "TEXT"], // ISO — jednorazowe LICENSE_TOKENS (lib/licenseTokens.ts)
  ],
};

// [nazwa, tabela, kolumny] — tworzone tylko gdy tabela i wszystkie kolumny istnieja.
const INDEXES: [string, string, string[]][] = [
  ["DeviceSolve_createdAt_idx", "DeviceSolve", ["createdAt"]],
  ["ChatMessage_role_createdAt_idx", "ChatMessage", ["role", "createdAt"]],
  ["Visit_createdAt_idx", "Visit", ["createdAt"]],
  // Order (perf 2026-12): statystyki (analytics, funnel, conversion, newsletter)
  // filtruja po status + paidAt/createdAt, lista w panelu sortuje po createdAt,
  // zakladki filtruja po fulfillmentStatus — bez indeksow kazde z tych zapytan
  // to pelny skan tabeli zamowien.
  ["Order_status_paidAt_idx", "Order", ["status", "paidAt"]],
  ["Order_status_createdAt_idx", "Order", ["status", "createdAt"]],
  ["Order_createdAt_idx", "Order", ["createdAt"]],
  ["Order_fulfillmentStatus_idx", "Order", ["fulfillmentStatus"]],
  // Liczniki zakladek listy zamowien (groupBy status, fulfillmentStatus) —
  // indeks pokrywajacy: skan indeksu zamiast tabeli (lib/adminOrderViews.ts).
  ["Order_status_fulfillmentStatus_idx", "Order", ["status", "fulfillmentStatus"]],
];

// Tabele z prisma/schema.prisma, ktore NIGDY nie przeszly przez migracje (brak
// pliku w prisma/migrations/) — dodane 2026-10-16 wraz z /panel (Note, Test),
// ale dbInit.ts tworzyl dotad tylko kolumny w istniejacych tabelach. Bez tego
// prisma.note.findMany()/prisma.test.findMany() rzuca P2021 "table does not
// exist" (zweryfikowane na produkcji po przelaczeniu wersji 2026-10-17).
// DDL zgodny ze stylem istniejacych migracji (patrz np. 20260222005742_add_conversations).
const TABLES: [name: string, createSql: string, indexes: [string, string][]][] = [
  [
    "Note",
    `CREATE TABLE "Note" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "userId" TEXT NOT NULL,
      "title" TEXT NOT NULL DEFAULT '',
      "content" TEXT NOT NULL DEFAULT '',
      "position" INTEGER NOT NULL DEFAULT 0,
      "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATETIME NOT NULL,
      CONSTRAINT "Note_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
    )`,
    [["Note_userId_position_idx", `"userId", "position"`]],
  ],
  [
    "Test",
    `CREATE TABLE "Test" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "userId" TEXT NOT NULL,
      "title" TEXT NOT NULL DEFAULT '',
      "content" TEXT NOT NULL DEFAULT '',
      "position" INTEGER NOT NULL DEFAULT 0,
      "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATETIME NOT NULL,
      CONSTRAINT "Test_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
    )`,
    [["Test_userId_position_idx", `"userId", "position"`]],
  ],
];

async function tableColumns(table: string): Promise<Set<string> | null> {
  const rows = await prisma.$queryRawUnsafe<{ name: string }[]>(`PRAGMA table_info("${table}")`);
  if (!rows.length) return null; // tabela nie istnieje
  return new Set(rows.map((r) => r.name));
}

async function pragma(sql: string): Promise<void> {
  try {
    // PRAGMA zwraca wiersz — $executeRaw w SQLite odrzuca zapytania z wynikiem.
    await prisma.$queryRawUnsafe(sql);
  } catch (e) {
    console.error(`[dbInit] ${sql} fail:`, e);
  }
}

let _schemaPromise: Promise<void> | null = null;

// Blad NIE jest juz polykany (dawniej obietnica konczyla sie sukcesem z
// undefined i wywolujacy nie mial jak sie dowiedziec, ze schemat jest
// niepelny). Teraz: log + odrzucenie; obietnica jest zerowana, wiec kolejne
// wywolanie probuje od nowa (blad przejsciowy, np. SQLITE_BUSY, nie zostaje
// "na zawsze"). Jedyny wywolujacy w aplikacji to initDatabase() (start
// serwera) — patrz komentarz tam, dlaczego start mimo to nie pada.
export function ensureSchema(): Promise<void> {
  if (!_schemaPromise) {
    _schemaPromise = runEnsureSchema().catch((e) => {
      console.error("[dbInit] ensureSchema fail:", e);
      _schemaPromise = null;
      throw e;
    });
  }
  return _schemaPromise;
}

async function runEnsureSchema(): Promise<void> {
  // journal_mode=WAL jest trwaly (zapisany w pliku bazy). busy_timeout i
  // synchronous dzialaja per polaczenie — tu ustawiamy je dla polaczenia z
  // puli, ktore wykona te zapytania (best effort).
  await pragma(`PRAGMA journal_mode=WAL`);
  await pragma(`PRAGMA busy_timeout=5000`);
  await pragma(`PRAGMA synchronous=NORMAL`);

  for (const [table, cols] of Object.entries(RAW_COLUMNS)) {
    const have = await tableColumns(table);
    if (!have) {
      console.warn(`[dbInit] tabela "${table}" nie istnieje — pomijam kolumny`);
      continue;
    }
    for (const [column, ddl] of cols) {
      if (have.has(column)) continue;
      try {
        await prisma.$executeRawUnsafe(`ALTER TABLE "${table}" ADD COLUMN "${column}" ${ddl}`);
        console.log(`[dbInit] dodano kolumne ${table}.${column}`);
      } catch (e) {
        console.error(`[dbInit] ALTER ${table}.${column} fail:`, e);
      }
    }
  }

  for (const [table, createSql, indexes] of TABLES) {
    const have = await tableColumns(table);
    if (have) continue; // tabela juz istnieje — nic do zrobienia
    try {
      await prisma.$executeRawUnsafe(createSql);
      console.log(`[dbInit] utworzono tabele ${table}`);
      for (const [idxName, cols] of indexes) {
        await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "${idxName}" ON "${table}" (${cols})`);
      }
    } catch (e) {
      console.error(`[dbInit] CREATE TABLE ${table} fail:`, e);
    }
  }

  for (const [name, table, cols] of INDEXES) {
    const have = await tableColumns(table);
    if (!have || !cols.every((c) => have.has(c))) continue;
    try {
      await prisma.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS "${name}" ON "${table}" (${cols.map((c) => `"${c}"`).join(", ")})`
      );
    } catch (e) {
      console.error(`[dbInit] index ${name} fail:`, e);
    }
  }

  // Tabele poza Prisma schema tworzone przez moduly (idempotentne).
  await ensureDeviceTokenHashColumn();
  await ensureDeviceSwitchColumns(); // Device.pairAccountId/pairChangedAt (blokada zmiany konta)
  await ensureCaptureTable();
  await ensureDailyUsageTable();
  await ensureDeviceLogTable();
  await ensureProductSerialTables(); // AppSetting + ProductSerial (SN na etykiecie produktowej)
  await ensureShopPriceTables(); // ShopPriceHistory + Order.unitCents (cena z panelu, lib/shopPrice.ts)
  await ensureBannerTable(); // SiteBanner (banery promocyjne, lib/siteBanners.ts)
  await ensureInventorySchema(); // Inventory (kind/perUnit/required/minAlert) + InventoryMovement + seed BOM
  await ensureBoxLicenseColumns(); // License.box* + indeksy UNIQUE (licencja <-> kalkulator, lib/boxLicense.ts)
  const keys = await ensureLicenseCodeKey(); // License.codeKey + indeks (dopasowanie rozmyte kodu, lib/licenseTokens.ts)
  if (keys > 0) console.log(`[dbInit] uzupelniono License.codeKey dla ${keys} licencji`);

  // Statystyki planera dla nowych indeksow (patrz refreshPlannerStats).
  if (await indexesMissingStats()) await refreshPlannerStats();
}

// === Statystyki planera zapytan (ANALYZE) ===
// Bez sqlite_stat1 planer SQLite zgaduje selektywnosc i woli KAZDY indeks z
// rownoscia na pierwszej kolumnie — po dodaniu Order(status, ...) zapytanie
// "userId IN (...) AND status = 'paid'" (lista kont w panelu) przeszlo z
// indeksu userId na skan wszystkich oplaconych (0.2 ms -> 9 ms, zmierzone na
// bazie z 20 tys. zamowien). ANALYZE z analysis_limit = ograniczony koszt
// (probkowanie ~1000 wierszy na indeks), wiec tez na duzej bazie to ulamek
// sekundy. Uruchamiane przy starcie, gdy ktorys indeks z INDEXES nie ma
// jeszcze statystyk, i raz na dobe w runMaintenance(). Transakcja wsadowa =
// jedno polaczenie z puli (analysis_limit jest per polaczenie).
async function indexesMissingStats(): Promise<boolean> {
  const stat = await prisma.$queryRawUnsafe<{ n: number | bigint }[]>(
    `SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'sqlite_stat1'`
  );
  if (!Number(stat[0]?.n)) return true;
  const rows = await prisma.$queryRawUnsafe<{ idx: string | null }[]>(`SELECT "idx" FROM sqlite_stat1`);
  const have = new Set(rows.map((r) => r.idx));
  const existing = await prisma.$queryRawUnsafe<{ name: string }[]>(`SELECT name FROM sqlite_master WHERE type = 'index'`);
  const exists = new Set(existing.map((r) => r.name));
  return INDEXES.some(([name]) => exists.has(name) && !have.has(name));
}

export async function refreshPlannerStats(): Promise<void> {
  await prisma.$transaction([
    prisma.$queryRawUnsafe(`PRAGMA analysis_limit=1000`),
    prisma.$executeRawUnsafe(`ANALYZE`),
  ]);
}

// --- Zadania okresowe (raz na dobe) ---------------------------------------
const DAY_MS = 24 * 60 * 60 * 1000;

async function runMaintenance(): Promise<void> {
  try {
    await ensureCapturesIndexed();
    await purgeOldCaptures(captureRetentionDays());
  } catch (e) {
    console.error("[dbInit] capture retention fail:", e);
  }
  try {
    await purgeOldDailyUsage(90);
  } catch (e) {
    console.error("[dbInit] daily usage purge fail:", e);
  }
  try {
    const n = await purgeOldFunnelEvents();
    if (n > 0) console.log(`[dbInit] usunieto ${n} starych zdarzen lejka`);
  } catch (e) {
    console.error("[dbInit] funnel purge fail:", e);
  }
  try {
    await refreshPlannerStats();
  } catch (e) {
    console.error("[dbInit] ANALYZE fail:", e);
  }
}

export function startMaintenance(): void {
  const g = globalThis as unknown as { __kalkMaintenanceStarted?: boolean };
  if (g.__kalkMaintenanceStarted) return;
  g.__kalkMaintenanceStarted = true;
  // Pierwszy przebieg chwile po starcie (nie spowalnia rozruchu), potem co dobe.
  const first = setTimeout(() => void runMaintenance(), 60_000);
  first.unref?.();
  const every = setInterval(() => void runMaintenance(), DAY_MS);
  every.unref?.();
}

// Ponawianie ensureSchema po nieudanym starcie (blad przejsciowy, np. baza
// zablokowana przez backup). Wykladniczo do 30 min.
const SCHEMA_RETRY_MS = [30_000, 120_000, 600_000, 1_800_000];

function scheduleSchemaRetry(attempt: number): void {
  const delay = SCHEMA_RETRY_MS[Math.min(attempt, SCHEMA_RETRY_MS.length - 1)];
  const t = setTimeout(() => {
    ensureSchema().then(
      () => console.log(`[dbInit] ensureSchema udane przy ponowieniu #${attempt + 1}`),
      () => scheduleSchemaRetry(attempt + 1),
    );
  }, delay);
  t.unref?.();
}

// Wybor (2026-12): start serwera NIE pada, gdy ensureSchema sie nie uda.
// Wszystkie kolumny/tabele z ensureSchema maja tez wlasne leniwe ensure*()
// w modulach, ktore ich uzywaja (ensureLicenseTokensColumn, ensureCaptureTable,
// ensureRentalColumns, ...), a zdecydowana wiekszosc zadan (sklep, webhooki
// platnosci, /api/device/*) nie zalezy od nowych kolumn — zabicie procesu przy
// przejsciowym SQLITE_BUSY zamieniloby drobny problem w calkowita niedostepnosc
// (systemd restartuje, ale webhooki Stripe/P24 w tym czasie dostaja 502).
// Zamiast tego: blad jest logowany i propagowany do instrumentation.ts (tam
// tez log), konserwacja startuje normalnie, a ensureSchema jest ponawiane w tle.
// Kto potrzebuje gwarancji schematu (testy, skrypty), wola ensureSchema()
// bezposrednio — ta odrzuca blad (fail closed).
export async function initDatabase(): Promise<void> {
  try {
    await ensureSchema();
  } catch (e) {
    scheduleSchemaRetry(0);
    startMaintenance();
    throw e;
  }
  startMaintenance();
}
