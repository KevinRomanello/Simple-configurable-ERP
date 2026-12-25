import { expect, test } from "@playwright/test";
import { ADMIN, apiAs, as, json } from "./who";

// A machining bought in the budget: no brand and model to write, and it shows in the history of the item it was done on. The category
// «Lavorazioni» is the one the migration adds.
test.use(as(ADMIN));

test("a machining is tied to an item from the form of the line, and shows in what happened to the item", async ({ page }) => {
  const stamp = Date.now();
  const admin = await apiAs(ADMIN);
  const item = await json<{ id: number }>(await admin.post("/api/inventory/items", { data: { name: `Plate ${stamp}`, category: "Components", unit: "pcs" } }));
  const project = `Machining ${stamp}`;
  await json(await admin.post("/api/budget/projects", { data: { areaCode: "mt-dmt", name: project } }));
  await admin.dispose();

  await page.goto("/budget/mt-dmt");
  await page.getByRole("button", { name: "Add item" }).last().click();
  await page.getByLabel("Item", { exact: true }).fill(`Anodising ${stamp}`);
  await page.getByRole("group", { name: "Fill in" }).getByText("ACTUAL", { exact: true }).click();
  await expect(page.getByLabel(/^Brand/)).toBeVisible();
  const pick = async (label: RegExp, option: string) => {
    await page.getByLabel(label).click();
    await page.getByRole("option", { name: option }).click();
  };
  await pick(/^Category/, "Lavorazioni");
  await expect(page.getByLabel(/^Brand/)).toHaveCount(0);
  await pick(/^Done on/, `Plate ${stamp}`);
  await page.getByLabel("Quantity").fill("2");
  await page.getByLabel("Net unit cost").fill("50");
  await page.getByRole("button", { name: "Add item" }).last().click();
  await expect(page.getByText(`Anodising ${stamp}`).first()).toBeVisible();
  // the form closes once the item is saved too
  await expect(page.getByLabel(/^Done on/)).toHaveCount(0);

  await page.goto(`/inventory/items/${item.id}`);
  const row = page.getByRole("row", { name: new RegExp(`Anodising ${stamp}`) });
  await expect(row).toContainText("Lavorazioni");
  await expect(row).toContainText("50,00");
  await expect(page.getByText("Work done on it:")).toContainText("100,00");
});
