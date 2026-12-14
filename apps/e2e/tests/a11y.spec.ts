import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { ADMIN, apiAs, as, json } from "./who";

// Accessibility (axe, the rules of WCAG 2.2 A and AA): the pages people use most, and a public form (used by people from outside),
// have no serious or critical problem (a missing label, a button without a name…). The contrast of the colours axe can often not
// work out on these backgrounds ("incomplete"): that one is checked by hand (docs/stile-interfaccia.md).
const PAGES = ["/", "/budget/sw", "/budget/rt", "/to-pay", "/registry", "/settings"];

async function seriousProblems(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  return violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.help} (${v.nodes.length}× e.g. ${v.nodes[0]?.target.join(" ")})`);
}

test.describe("signed in", () => {
  test.use(as(ADMIN));
  for (const path of PAGES) {
    test(`${path} has no serious accessibility problem`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator("main h1")).toBeVisible();
      expect(await seriousProblems(page)).toEqual([]);
    });
  }
});

test.describe("from outside", () => {
  test.use(as());
  test.beforeAll(async () => {
    const admin = await apiAs(ADMIN);
    const tables = await json<{ name: string }[]>(await admin.get("/api/registry/tables"));
    if (!tables.some((t) => t.name === "Applications")) {
      await json(await admin.post("/api/registry/tables", { data: { name: "Applications" } }));
      await json(await admin.post("/api/registry/tables/Applications/fields", { data: { name: "Email", type: "email" } }));
      await json(await admin.post("/api/registry/tables/Applications/views", { data: { name: "Apply", type: "form", slug: "apply", config: { form: { access: { kind: "public" }, mode: "create", fields: [{ fieldId: "Name", required: true }, { fieldId: "Email" }] } } } }));
    }
    await admin.dispose();
  });

  test("a public form has no serious accessibility problem", async ({ page }) => {
    await page.goto("/forms/apply");
    await expect(page.getByRole("button", { name: "Submit" })).toBeVisible();
    expect(await seriousProblems(page)).toEqual([]);
  });
});
