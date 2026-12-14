import { expect, test } from "@playwright/test";
import { ADMIN, apiAs, as, json } from "./who";

// REGISTRY: a CSV file chosen from the computer is checked first (nothing saved), then imported; the records are there.
test.use(as(ADMIN));

let tableId = 0;
test.beforeAll(async () => {
  const admin = await apiAs(ADMIN);
  const table = await json(await admin.post("/api/registry/tables", { data: { name: "Suppliers to import" } }));
  await json(await admin.post("/api/registry/tables/Suppliers to import/fields", { data: { name: "City", type: "text" } }));
  tableId = table.id;
  await admin.dispose();
});

test("a CSV is checked, then imported", async ({ page }) => {
  await page.goto(`/registry/${tableId}/settings/import`);
  await page.getByLabel("File to import").setInputFiles({ name: "suppliers.csv", mimeType: "text/csv", buffer: Buffer.from("Name,City\nAcme,Trento\nBolt & Co,Bolzano\n") });
  await page.getByRole("button", { name: "Check" }).click();
  await expect(page.getByText("It would make 2 new, 0 changed, of 2 rows.")).toBeVisible();
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.getByText("Imported: 2 new, 0 changed, of 2 rows.")).toBeVisible();

  const admin = await apiAs(ADMIN);
  const records = (await json(await admin.get(`/api/registry/tables/${tableId}/records`))).records;
  expect(records.map((r: { fields: { Name: string; City: string } }) => [r.fields.Name, r.fields.City])).toEqual([["Acme", "Trento"], ["Bolt & Co", "Bolzano"]]);
  await admin.dispose();
});
