import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    include: ["src/**/*.test.ts"],
    fileParallelism: false,
    // Tests use their own throwaway database, never your dev.db.
    env: { DATABASE_URL: "file:./test.db", CALENDAR_PROVIDER: "mock", APP_URL: "http://localhost:3000" },
    globalSetup: ["./src/test/global-setup.ts"],
  },
});
