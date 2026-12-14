import { expect, test } from "@playwright/test";
import { ADMIN, apiAs, as, json } from "./who";

// What each role sees in the browser: the rules are the server's (and its tests), here they are seen from the person's side.
const PM = "pm@e2e.test";
const VIEWER = "viewer@e2e.test";

test.beforeAll(async () => {
  // a User (pm) of the area SW, made by the admin as in the Users page
  const admin = await apiAs(ADMIN);
  // made once: Playwright runs this again in a new worker after a failure
  const users = await json<{ id: number; email: string }[]>(await admin.get("/api/users"));
  const pm = users.find((u) => u.email === PM) ?? (await json<{ id: number; email: string }>(await admin.post("/api/users", { data: { email: PM, name: "A User", role: "pm" } })));
  const areas = await json<{ id: number; code: string }[]>(await admin.get("/api/areas"));
  await json(await admin.patch(`/api/users/${pm.id}`, { data: { areaIds: [areas.find((a) => a.code === "sw")!.id] } }));
  await admin.dispose();
});

test.describe("a viewer", () => {
  test.use(as(VIEWER));
  test("reads the budget, changes nothing, and does not manage the users", async ({ page }) => {
    await page.goto("/budget/sw");
    await expect(page.getByText("No projects yet.", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "New project" })).toHaveCount(0);
    // Settings is everyone's (the look of the site); Users is not
    await expect(page.locator("#sidebar").getByRole("link", { name: "Users" })).toHaveCount(0);
  });
});

test.describe("a User of one area", () => {
  test.use(as(PM));
  test("adds projects in their area and only reads the others", async ({ page }) => {
    await page.goto("/budget/sw");
    await expect(page.getByText("No projects yet: add the first one with New project.")).toBeVisible();
    await page.goto("/budget/hw");
    await expect(page.getByText("No projects yet.", { exact: true })).toBeVisible();
  });
});

test.describe("an admin", () => {
  test.use(as(ADMIN));
  test("adds projects anywhere and manages the users", async ({ page }) => {
    await page.goto("/budget/hw");
    await expect(page.getByText("No projects yet: add the first one with New project.")).toBeVisible();
    await expect(page.locator("#sidebar").getByRole("link", { name: "Users" })).toBeVisible();
  });
});
