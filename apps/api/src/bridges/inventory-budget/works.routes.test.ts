import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { resetData, testApp } from "../../../test/helpers";

// What is bought and never goes on a shelf (a machining): its line is waited for nowhere, and says which item it was done on.

const api = testApp();
afterAll(() => api.close());
beforeEach(resetData);

const newItem = async (name: string) => (await api.post("/api/inventory/items", { name, category: "Components", unit: "pcs" })).body.id as number;
const works = async (itemId: number) => (await api.get(`/api/inventory/items/${itemId}`)).body.works;
const tie = (lineId: number, itemId: number | null) => api.put(`/api/inventory-budget/lines/${lineId}/item`, { itemId });

/** The category «Lavorazioni» without the tick, and a line of it that was bought: 2 at 50 euros net. */
async function machining() {
  const category = (await api.post("/api/settings/categories", { name: "Lavorazioni" })).body.id as number;
  expect((await api.patch(`/api/settings/categories/${category}`, { onShelf: false })).status).toBe(204);
  const project = (await api.post("/api/budget/projects", { areaCode: "sw", name: "Brakes" })).body;
  const actual = { quantity: 2, unitNetCost: 50, vatRate: 22, purchaseDate: "2026-10-01" };
  const line = (await api.post(`/api/budget/projects/${project.id}/lines`, { item: "Anodising", category: "Lavorazioni", figures: { actual } })).body;
  return { category, lineId: line.id as number };
}
const sheetLine = async () => (await api.get("/api/budget/areas/sw/sheet")).body.projects[0].lines[0];

describe("a category that does not go on the shelf", () => {
  it("is said by Settings and by the lookups", async () => {
    const { category } = await machining();
    expect((await api.get("/api/lookups/categories/off-shelf")).body).toEqual(["Lavorazioni"]);
    const listed = (await api.get("/api/settings")).body.categories;
    expect(listed.find((c: { id: number }) => c.id === category).onShelf).toBe(false);
    expect(listed.find((c: { name: string }) => c.name === "Components").onShelf).toBe(true);
  });

  it("is waited for nowhere and cannot be received, while its cost stays in the budget; with the tick it is a purchase like the others", async () => {
    const { category, lineId } = await machining();
    expect(await sheetLine()).toMatchObject({ offShelf: true, arrival: { status: "planned" }, actual: { amounts: { netCents: 10_000 } } });
    expect((await api.get("/api/inventory-budget/pending")).body).toEqual([]);
    const refused = await api.post(`/api/inventory-budget/pending/${lineId}/receive`, { itemId: await newItem("Plate"), quantity: "1", receivedOn: "2026-10-02", location: "s1-r1" });
    expect([refused.status, refused.body.error]).toEqual([400, '"Lavorazioni" does not go on the shelf: there is nothing to receive']);

    await api.patch(`/api/settings/categories/${category}`, { onShelf: true });
    expect(await sheetLine()).toMatchObject({ offShelf: false, arrival: { status: "ordered" } });
    expect((await api.get("/api/inventory-budget/pending")).body).toHaveLength(1);
  });
});

describe("the item a line was done on", () => {
  it("shows the work in the history of the item, with what it cost, and moves nothing", async () => {
    const { lineId } = await machining();
    const [plate, frame] = [await newItem("Plate"), await newItem("Frame")];
    expect((await tie(lineId, plate)).status).toBe(204);
    expect((await api.get(`/api/inventory-budget/lines/${lineId}/item`)).body).toEqual({ itemId: plate });
    expect(await works(plate)).toEqual([
      expect.objectContaining({ lineId, item: "Anodising", category: "Lavorazioni", on: "2026-10-01", quantityMilli: 2000, unitNetE4: 500_000, netCents: 10_000, projectName: "Brakes" }),
    ]);
    const detail = (await api.get(`/api/inventory/items/${plate}`)).body;
    expect([detail.onHandMilli, detail.unitE4, detail.movements]).toEqual([0, null, []]);

    // one item per line: another one takes its place, none takes it away
    await tie(lineId, frame);
    expect([await works(plate), (await works(frame)).length]).toEqual([[], 1]);
    await tie(lineId, null);
    expect(await works(frame)).toEqual([]);
  });

  it("does not show what is only planned, and goes away with its line", async () => {
    const { lineId } = await machining();
    const plate = await newItem("Plate");
    await tie(lineId, plate);
    const { version } = await sheetLine();
    await api.patch(`/api/budget/lines/${lineId}`, { version, figures: { actual: { quantity: 0 } } });
    expect(await works(plate)).toEqual([]);
    expect((await api.del(`/api/budget/lines/${lineId}`)).status).toBe(204);
    expect((await api.get(`/api/inventory-budget/lines/${lineId}/item`)).body).toEqual({ itemId: null });
  });

  it("comes back with its line when the deletion is undone, and Ctrl+Z on the choice takes it away", async () => {
    const { lineId } = await machining();
    const plate = await newItem("Plate");
    const tied = await tie(lineId, plate);
    const undo = (reply: { headers: Record<string, unknown> }) => api.post("/api/changes/undo", { ids: String(reply.headers["x-change-ids"]).split(",").map(Number) });
    expect((await undo(tied)).status).toBe(200);
    expect(await works(plate)).toEqual([]);
    await tie(lineId, plate);
    expect((await undo(await api.del(`/api/budget/lines/${lineId}`))).status).toBe(200);
    expect(await works(plate)).toHaveLength(1);
  });

  it("is refused for a line or an item that is not there, and to who cannot change the line", async () => {
    const { lineId } = await machining();
    const plate = await newItem("Plate");
    expect([(await tie(999_999, plate)).status, (await tie(lineId, 999_999)).status]).toEqual([404, 400]);
    const viewer = api.as({ email: "viewer@team.test", role: "viewer" });
    expect((await viewer.put(`/api/inventory-budget/lines/${lineId}/item`, { itemId: plate })).status).toBe(403);
    expect(await works(plate)).toEqual([]);
  });
});
