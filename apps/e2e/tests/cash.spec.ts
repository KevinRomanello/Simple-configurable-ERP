import { expect, test } from "@playwright/test";
import { ADMIN, as } from "./who";

// CASH REGISTER: a movement typed in the form is in the register, with its amount, after a reload.
test.use(as(ADMIN));

test("a movement added with the form is in the register, and stays there", async ({ page }) => {
  await page.goto("/");
  await page.locator("#sidebar").getByRole("link", { name: "CASH REGISTER" }).click();
  await page.getByRole("button", { name: "New movement" }).click();
  const form = page.locator(".form-panel");
  await form.getByLabel("Descrizione").fill("Stamps for the shipping");
  await form.getByLabel("Importo (€)").fill("12.50");
  await form.getByRole("button", { name: "Add movement" }).click();
  await expect(page.getByText(/^Added: Stamps for the shipping/)).toBeVisible();
  await page.reload();
  const row = page.getByRole("row").filter({ hasText: "Stamps for the shipping" });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("12,50");
});
