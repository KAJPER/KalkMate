// Wykonywane w kazdym workerze PRZED importami testu: osobna kopia bazy +
// testowe zmienne srodowiskowe (czytane przez moduly przy imporcie).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, vi } from "vitest";

const tpl = process.env.KM_TEST_TEMPLATE_DB;
if (!tpl) throw new Error("KM_TEST_TEMPLATE_DB missing — globalSetup did not run");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kalkmate-db-"));
const dbFile = path.join(dir, "test.db");
fs.copyFileSync(tpl, dbFile);

process.env.DATABASE_URL = `file:${dbFile}`;
(process.env as Record<string, string>).NODE_ENV = "test";
process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_secret_for_unit_tests";
process.env.P24_MERCHANT_ID = "12345";
process.env.P24_POS_ID = "12345";
process.env.P24_CRC = "test-crc-key";
process.env.P24_API_KEY = "test-api-key";
process.env.P24_SANDBOX = "true";
process.env.ADMIN_SESSION_TOKEN = "test-admin-session-secret";
process.env.ADMIN_2FA_SECRET = "JBSWY3DPEHPK3PXP";
process.env.ADMIN_ALERT_EMAIL = "alerts@example.test";
delete process.env.FISCAL_AUTO_ENQUEUE;

// Nic nie wychodzi w siec: mailer zawsze zamockowany globalnie.
vi.mock("@/lib/mailer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/mailer")>()),
  CONTACT_EMAIL: "kontakt@example.test",
  sendMail: vi.fn(async () => ({ ok: true })),
}));

// Ucisz logi aplikacji (zostaw errory testow vitesta).
vi.spyOn(console, "log").mockImplementation(() => {});
vi.spyOn(console, "warn").mockImplementation(() => {});
vi.spyOn(console, "error").mockImplementation(() => {});

afterAll(() => {
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
});
