import { expect, test, type Page } from "@playwright/test";
import { ADMIN, apiAs, as, json } from "./who";

// The budget as it is used every day: a project added from the page, a cell of the grid changed, kept after a reload and taken
// back with Ctrl+Z. Areas of their own (MGT, RT), so the other tests still find theirs empty.
test.use(as(ADMIN));

let lineId = 0;
test.beforeAll(async () => {
  const admin = await apiAs(ADMIN);
  // made once: Playwright runs this again in a new worker after a failure
  const sheet = await json<{ projects: { id: number; name: string }[] }>(await admin.get("/api/budget/areas/rt/sheet"));
  const project = sheet.projects.find((p) => p.name === "Grid project") ?? (await json<{ id: number; name: string }>(await admin.post("/api/budget/projects", { data: { areaCode: "rt", name: "Grid project" } })));
  const line = await json(await admin.post(`/api/budget/projects/${project.id}/lines`, { data: { item: `Bolts ${Date.now()}`, figures: { estimate: { quantity: "2", unitNetCost: "10", vatRate: 22, purchaseDate: "2026-12-01" } } } }));
  lineId = line.id;
  await admin.dispose();
});

/** The quantity of EXPECTED of the line, in the grid of all the columns. */
const quantity = (page: Page) => page.locator(`[row-id="${lineId}"] [col-id="estimate.quantity"]`).first();

test("a project added from the page appears with its name", async ({ page }) => {
  await page.goto("/budget/mgt");
  await page.getByRole("button", { name: "New project" }).click();
  await page.locator("#project-name").fill("Brakes");
  await page.getByRole("button", { name: "Add project" }).click();
  // the name is in the heading of the project and in its list
  await expect(page.getByText("Brakes", { exact: true }).first()).toBeVisible();
});

test("a cell of the grid is saved, kept after a reload, and Ctrl+Z takes the change back", async ({ page }) => {
  await page.goto("/budget/rt");
  await page.getByText("All columns", { exact: true }).click();
  await expect(quantity(page)).toHaveText("2");

  const change = async (to: string) => {
    await quantity(page).click();
    await quantity(page).locator("input").fill(to);
    await quantity(page).locator("input").press("Enter");
    await expect(quantity(page)).toHaveText(to);
  };
  await change("3");
  await page.reload();
  await expect(quantity(page)).toHaveText("3");

  await change("4");
  // the undo keys work on the page, not inside a box being typed in
  await page.locator("main h1").click();
  // ⌘ where the browser says it is a Mac (Safari), Ctrl elsewhere: the site reads it from the browser, not from the computer
  const mac = await page.evaluate(() => /Mac|iPhone|iPad/.test(navigator.userAgent));
  await page.keyboard.press(mac ? "Meta+z" : "Control+z");
  await expect(page.getByText(/^Undone/)).toBeVisible();
  await expect(quantity(page)).toHaveText("3");
});
