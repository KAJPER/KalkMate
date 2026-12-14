import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    globalSetup: ["tests/helpers/globalSetup.ts"],
    setupFiles: ["tests/helpers/setupEnv.ts"],
    // Kazdy plik testowy = osobny worker (fork) z wlasna baza SQLite i wlasnym
    // stanem modulow (cache "table ready" w lib/coupons.ts itd.).
    pool: "forks",
    isolate: true,
    testTimeout: 20_000,
    hookTimeout: 60_000,
    restoreMocks: false,
  },
});
