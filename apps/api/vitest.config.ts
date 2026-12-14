import { defineConfig } from "vitest/config";
import { testOwnerUrl, testUrl } from "./test/db-urls.ts";

export default defineConfig({
  test: {
    globalSetup: ["./test/global-setup.ts"],
    // pg must not be sent two queries at once on one connection (test/no-pg-queue.ts)
    setupFiles: ["./test/no-pg-queue.ts"],
    env: {
      // the API's limited user; the owner is only for what a test must do beyond it (emptying tables)
      DATABASE_URL: testUrl,
      DATABASE_OWNER_URL: testOwnerUrl,
      NODE_ENV: "test",
      JWT_SECRET: "test-secret-test-secret-test-secret-123456",
      PUBLIC_URL: "http://localhost:5173",
      ADMIN_EMAILS: "boss@team.test",
    },
    // All test files share one database, so they must not run at the same time.
    fileParallelism: false,
    // `pnpm coverage` (docs/collaudo.md, «Quanto coprono le prove»): the scripts run by hand are not the app, and are left out;
    // the thresholds are today's coverage, so it can only go up
    coverage: {
      include: ["src/**"],
      exclude: ["**/*.test.ts", "src/main.ts", "src/db/migrate.ts", "src/db/roles.ts", "src/db/seed.ts", "src/db/seed-demo.ts", "src/db/seed-registry.ts", "src/db/import-nocodb.ts"],
      reporter: ["text-summary", "json-summary", "html"],
      thresholds: { lines: 94, branches: 80 },
    },
  },
});
