import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { type Person, resetData, testApp } from "../../../test/helpers";

// The priorities of the lines, a list of the budget kept by the admins (docs/impostazioni.md).
const api = testApp();
afterAll(async () => {
  await resetData();
  await api.close();
});
beforeEach(resetData);

const pm: Person = { email: "pm-sw@team.test", role: "pm", areas: ["sw"] };
const names = async () => (await api.get("/api/budget/lookups/priorities")).body as string[];

/** A line of the area `sw` with a priority. */
async function lineOf(priority: string, item = "Part") {
  const project = (await api.post("/api/budget/projects", { areaCode: "sw", name: "P" })).body;
  return api.post(`/api/budget/projects/${project.id}/lines`, { item, category: "Components", priority });
}

describe("the list of the priorities", () => {
  it("starts with the ones of the old sheet, and an admin adds, renames, orders and deletes them", async () => {
    expect(await names()).toEqual(["High", "Medium", "Low"]);
    const { body } = await api.post("/api/budget/settings/priorities", { name: "Critical" });
    expect((await api.put("/api/budget/settings/priorities/order", { ids: [body.id, 1, 2, 3] })).status).toBe(204);
    expect(await names()).toEqual(["Critical", "High", "Medium", "Low"]);
    expect((await api.patch(`/api/budget/settings/priorities/${body.id}`, { name: "Urgent" })).status).toBe(204);
    expect((await api.del("/api/budget/settings/priorities/2")).status).toBe(204);
    expect(await names()).toEqual(["Urgent", "High", "Low"]);
  });

  it("is the admins' to change, and everybody's to read", async () => {
    const as = api.as(pm);
    const tries = [
      await as.get("/api/budget/settings/priorities"),
      await as.post("/api/budget/settings/priorities", { name: "Critical" }),
      await as.patch("/api/budget/settings/priorities/1", { name: "Top" }),
      await as.del("/api/budget/settings/priorities/1"),
      await as.put("/api/budget/settings/priorities/order", { ids: [3, 2, 1] }),
    ];
    expect(tries.map((r) => r.status)).toEqual([403, 403, 403, 403, 403]);
    expect((await as.get("/api/budget/lookups/priorities")).body).toEqual(["High", "Medium", "Low"]);
  });

  it("refuses a name that is there already (any case) and an order that is not all of it", async () => {
    expect((await api.post("/api/budget/settings/priorities", { name: "high" })).status).toBe(409);
    expect((await api.patch("/api/budget/settings/priorities/2", { name: "HIGH" })).status).toBe(409);
    expect((await api.patch("/api/budget/settings/priorities/2", { name: "MEDIUM" })).status).toBe(204); // its own name, in capitals
    expect((await api.put("/api/budget/settings/priorities/order", { ids: [1, 2] })).status).toBe(400);
    expect((await api.patch("/api/budget/settings/priorities/99", { name: "Top" })).status).toBe(404);
  });
});

describe("the priority of a line", () => {
  it("must be one of the list", async () => {
    expect((await lineOf("Low")).status).toBe(201);
    const refused = await lineOf("Someday");
    expect([refused.status, refused.body.error]).toEqual([400, 'Unknown priority "Someday"']);
  });

  it("is renamed with it, and keeps it from being deleted", async () => {
    const line = (await lineOf("High")).body;
    await api.patch("/api/budget/settings/priorities/1", { name: "Urgent" });
    const items = (await api.get("/api/budget/views/items")).body.rows;
    expect(items.map((r: { lineId: number; priority: string }) => [r.lineId, r.priority])).toEqual([[line.id, "Urgent"]]);
    expect((await api.get("/api/budget/settings/priorities")).body[0]).toEqual({ id: 1, name: "Urgent", usedBy: 1 });
    expect((await api.del("/api/budget/settings/priorities/1")).status).toBe(409);
  });

  it("filters and sorts the items by the order of the list", async () => {
    await api.post("/api/budget/settings/priorities", { name: "Critical" }); // id 4, put first
    await api.put("/api/budget/settings/priorities/order", { ids: [4, 1, 2, 3] });
    for (const p of ["Low", "Critical", "High"]) await lineOf(p, p);
    const items = async (priority: string) => (await api.get(`/api/budget/views/items?priority=${priority}`)).body.rows.map((r: { item: string }) => r.item);
    expect(await items("high-to-low")).toEqual(["Critical", "High", "Low"]);
    expect(await items("Critical")).toEqual(["Critical"]);
  });
});
