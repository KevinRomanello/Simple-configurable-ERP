import { defineConfig, devices } from "@playwright/test";

// The browser tests (docs/collaudo.md, «Le prove nel browser»): they start their own API and site on a database of their own
// (erp_e2e, made from scratch at every run), so they can run next to the development stack without touching it.
// Who is signed in is said with the header of the login proxy (X-Email), as in production behind the organisation's proxy.

const owner = process.env.DATABASE_OWNER_URL ?? "postgres://erp:erp_dev_password@localhost:5432/erp";
const e2eDb = (user?: string, password?: string) => {
  const url = new URL(owner);
  url.pathname = "/erp_e2e";
  if (user) [url.username, url.password] = [user, password!];
  return url.toString();
};
const API = 3100;
const SITE = 5174;

export default defineConfig({
  testDir: "tests",
  // one database for all: the tests run one after the other
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: `http://localhost:${SITE}`, trace: "retain-on-failure" },
  // every test in Chrome; in Firefox and Safari (WebKit) the ones that do not make data with fixed names (one database for all),
  // and the tour of the pages on a phone
  projects: [
    { name: "chromium", use: devices["Desktop Chrome"] },
    { name: "firefox", use: devices["Desktop Firefox"], testMatch: /(pages|roles|budget)\.spec\.ts/ },
    { name: "webkit", use: devices["Desktop Safari"], testMatch: /(pages|roles|budget)\.spec\.ts/ },
    { name: "phone", use: devices["Pixel 7"], testMatch: /pages\.spec\.ts/ },
  ],
  webServer: [
    {
      command: "pnpm --filter @erp/api exec tsx ../e2e/setup-db.ts && pnpm --filter @erp/api start",
      url: `http://localhost:${API}/api/health`,
      timeout: 120_000,
      reuseExistingServer: false,
      env: {
        DATABASE_OWNER_URL: owner,
        DATABASE_URL: e2eDb("erp_app_test", "erp_app_test_password"),
        PORT: String(API),
        PUBLIC_URL: `http://localhost:${SITE}`,
        TRUSTED_EMAIL_HEADER: "X-Email",
        ADMIN_EMAILS: "admin@e2e.test",
        // the .env of development may set these: empty here, so only the header signs people in
        DEV_LOGIN_EMAIL: "",
        GOOGLE_CLIENT_ID: "",
        GOOGLE_CLIENT_SECRET: "",
        GOOGLE_ALLOWED_DOMAIN: "",
        JWT_SECRET: "",
        TRUST_PROXY: "false",
      },
    },
    {
      command: `pnpm --filter @erp/web exec vite --port ${SITE} --strictPort`,
      url: `http://localhost:${SITE}`,
      timeout: 120_000,
      reuseExistingServer: false,
      env: { API_URL: `http://localhost:${API}` },
    },
  ],
});
