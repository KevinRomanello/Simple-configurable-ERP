import { expect, test } from "@playwright/test";
import { ADMIN, apiAs, as, json } from "./who";

// TO PAY: an order is closed until somebody opens it, and open while something is searched (it may be in one of its lines).
test.use(as(ADMIN));

const stamp = Date.now();
const ORDER = `Order ${stamp}`;
const LINE = `Hinge ${stamp}`;

test.beforeAll(async () => {
  const admin = await apiAs(ADMIN);
  const project = await json(await admin.post("/api/budget/projects", { data: { areaCode: "cm", name: `Doors ${stamp}` } }));
  // what the team pays out of its own fund
  const team = (await json<{ id: number; kind: string }[]>(await admin.get("/api/budget/funds"))).find((f) => f.kind === "team")!;
  const lineIds: number[] = [];
  for (const item of [LINE, `Handle ${stamp}`]) {
    const figures = { actual: { quantity: "1", unitNetCost: "10", vatRate: 22, sponsorType: "none", fundIds: [team.id], purchaseDate: "2026-12-01" } };
    lineIds.push((await json(await admin.post(`/api/budget/projects/${project.id}/lines`, { data: { item, figures } }))).id);
  }
  await json(await admin.post("/api/treasury-budget/orders", { data: { name: ORDER, lineIds } }));
  await admin.dispose();
});

test("an order starts closed, opens with its arrow or a click on its row, and shows the line that is searched", async ({ page }) => {
  await page.goto("/to-pay");
  const line = page.getByText(LINE, { exact: true });
  await expect(page.getByText(ORDER, { exact: true })).toBeVisible();
  await expect(line).toHaveCount(0);
  await page.getByRole("button", { name: `Open the order ${ORDER}` }).click();
  await expect(line).toBeVisible();
  await page.getByRole("button", { name: `Close the order ${ORDER}` }).click();
  await expect(line).toHaveCount(0);
  const row = page.getByRole("row").filter({ hasText: ORDER });
  await row.getByText("Order · 2 lines").click();
  await expect(line).toBeVisible();
  // a box of the row keeps its own click
  await row.getByRole("checkbox").click();
  await expect(line).toBeVisible();
  await row.getByText("Order · 2 lines").click();
  await expect(line).toHaveCount(0);

  await page.locator("#to-pay-search").fill(LINE);
  await expect(line).toBeVisible();
  await page.locator("#to-pay-search").fill("");
  await expect(line).toHaveCount(0);
});
