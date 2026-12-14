import { expect, test } from "@playwright/test";
import { ADMIN, apiAs, as, json } from "./who";

// A public form filled in by somebody without an account: after an area, only its projects; the record is saved with them.
/** The question boxes have the id q-<field id>. */
const box: Record<string, string> = {};
test.beforeAll(async () => {
  const admin = await apiAs(ADMIN);
  const post = async (url: string, data: unknown) => json(await admin.post(`/api${url}`, { data }));
  await post("/registry/tables", { name: "Areas" });
  await post("/registry/tables/Areas/records", [{ fields: { Name: "Chassis" } }, { fields: { Name: "Software" } }]);
  await post("/registry/tables", { name: "Projects" });
  const projectArea = await post("/registry/tables/Projects/fields", { name: "Area", type: "link", options: { tableId: "Areas", multiple: false }, inverseName: "Projects" });
  const [chassis, software] = (await json(await admin.get("/api/registry/tables/Areas/records"))).records;
  await post("/registry/tables/Projects/records", [{ fields: { Name: "Frame", Area: [chassis.id] } }, { fields: { Name: "Telemetry", Area: [software.id] } }]);
  const candidates = await post("/registry/tables", { name: "Candidates" });
  box.Name = `#q-${candidates.fields[0].id}`;
  box.Area = `#q-${(await post("/registry/tables/Candidates/fields", { name: "Area", type: "link", options: { tableId: "Areas", multiple: false } })).id}`;
  box.Project = `#q-${(await post("/registry/tables/Candidates/fields", { name: "Project", type: "link", options: { tableId: "Projects", multiple: false } })).id}`;
  await post("/registry/tables/Candidates/views", {
    name: "Join", type: "form", slug: "join",
    config: { form: { access: { kind: "public" }, mode: "create", successMessage: "Thank you", fields: [{ fieldId: "Name", required: true }, { fieldId: "Area" }, { fieldId: "Project", choicesFrom: { fieldId: "Area", matchFieldId: projectArea.id } }] } },
  });
  await admin.dispose();
});

test.use(as());

test("a public form offers the projects of the area chosen, and saves the answers", async ({ page }) => {
  await page.goto("/forms/join");
  await page.locator(box.Name!).fill("Giulia");
  await expect(page.getByText("Answer Area first.")).toBeVisible();
  await page.locator(box.Area!).click();
  await page.getByRole("option", { name: "Chassis" }).click();
  await page.locator(box.Project!).click();
  await expect(page.getByRole("option", { name: "Frame" })).toBeVisible();
  await expect(page.getByRole("option", { name: "Telemetry" })).toHaveCount(0);
  await page.getByRole("option", { name: "Frame" }).click();
  await page.getByRole("button", { name: "Submit" }).click();
  await expect(page.getByText("Thank you")).toBeVisible();

  const admin = await apiAs(ADMIN);
  const saved = (await json(await admin.get("/api/registry/tables/Candidates/records"))).records;
  expect(saved).toHaveLength(1);
  expect(saved[0].fields).toMatchObject({ Name: "Giulia", Area: [expect.objectContaining({ name: "Chassis" })], Project: [expect.objectContaining({ name: "Frame" })] });
  await admin.dispose();
});
