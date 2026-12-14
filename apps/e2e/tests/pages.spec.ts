import { expect, test } from "@playwright/test";
import { ADMIN, as } from "./who";

// Every page of the menu opens, with its title, and without an error of the page (an exception, a page that could not load).
test.use(as(ADMIN));

test("every page of the admin's menu opens", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`${page.url()}: ${error.message}`));
  await page.goto("/");
  await expect(page.locator("main h1")).toBeVisible();
  const links = [...new Set(await page.locator("#sidebar nav a[href^='/']").evaluateAll((as) => as.map((a) => a.getAttribute("href")!)))];
  expect(links.length).toBeGreaterThan(10);
  for (const href of links) {
    await page.goto(href);
    await expect(page.locator("main h1"), href).toBeVisible();
    await expect(page.getByText("This page could not be loaded"), href).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});
