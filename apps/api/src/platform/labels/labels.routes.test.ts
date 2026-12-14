import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { type Person, resetData, testApp } from "../../../test/helpers";

// The labels (docs/etichette.md): the colours of the lists and the names and colours of the states, which an admin chooses.
const api = testApp();
afterAll(async () => {
  await resetData();
  await api.close();
});
beforeEach(resetData);

const pm: Person = { email: "pm-sw@team.test", role: "pm", areas: ["sw"], treasury: true };
const viewer: Person = { email: "viewer@team.test", role: "viewer" };

type Value = { key: string; ref: string; name: string | null; color: string | null };
const kind = async (name: string): Promise<{ fixed: boolean; values: Value[] } | undefined> =>
  (await api.get("/api/labels")).body.kinds.find((k: { kind: string }) => k.kind === name);
const labelValue = async (name: string, key: string) => (await kind(name))!.values.find((v) => v.key === key);

describe("reading the labels", () => {
  it("gives the states with the names and colours they start with, and every entry of a list with its colour", async () => {
    expect(await labelValue("arrival", "ordered")).toEqual({ key: "ordered", ref: "ordered", name: "Pending", color: "amber" });
    expect(await labelValue("payment", "due")).toEqual({ key: "due", ref: "due", name: "To pay", color: "amber" });
    // the register starts with the colours of the sheet (migration 0049): a Voce pale when it is money in, strong when it is a cost
    expect((await kind("cash-method"))!.values.map((v) => [v.ref, v.color])).toEqual([["1", "deep-green"], ["2", "deep-blue"], ["3", "green"], ["4", "blue"], ["5", "red"]]);
    expect([await labelValue("voce", "1"), await labelValue("voce", "18")].map((v) => v?.color)).toEqual(["violet", "deep-violet"]);
    // the priorities of the old sheet are red, orange and green; the rows hold their names
    expect((await kind("priority"))!.values.map((v) => [v.ref, v.color])).toEqual([["High", "red"], ["Medium", "amber"], ["Low", "green"]]);
  });

  it("gives an entry nobody coloured one to start with: the same at every reading, another one for the entry after it", async () => {
    await api.post("/api/treasury/methods", { name: "Satispay" });
    await api.post("/api/treasury/methods", { name: "Assegno" });
    const [satispay, assegno] = [await labelValue("cash-method", "6"), await labelValue("cash-method", "7")];
    expect(satispay!.color).not.toBeNull();
    expect(assegno!.color).not.toBe(satispay!.color);
    expect(await labelValue("cash-method", "6")).toEqual(satispay);
  });

  it("is for everybody who signs in, and leaves the names of a list to the list (a viewer does not see the register)", async () => {
    await api.put("/api/labels/cash-method/1", { color: "teal" });
    const seen = await api.as(viewer).get("/api/labels");
    expect(seen.status).toBe(200);
    expect(seen.body.kinds.find((k: { kind: string }) => k.kind === "cash-method").values[0]).toEqual({ key: "1", ref: "1", name: null, color: "teal" });
    for (const list of ["cash-method", "voce"]) {
      expect(seen.body.kinds.find((k: { kind: string }) => k.kind === list).values.every((v: Value) => v.name === null && v.ref === v.key)).toBe(true);
    }
    expect((await api.anonymous().get("/api/labels")).status).toBe(401);
  });

  it("leaves out the labels of a module that is off, and of its bridges", async () => {
    await api.patch("/api/modules/treasury", { enabled: false });
    expect([await kind("account"), await kind("payment")]).toEqual([undefined, undefined]);
    expect(await kind("arrival")).toBeDefined();
    expect((await api.put("/api/labels/account/cash", { color: "pink" })).status).toBe(404);
    await api.patch("/api/modules/treasury", { enabled: true });
  });
});

describe("changing a label", () => {
  it("is the admin's, whoever keeps the list", async () => {
    for (const person of [pm, viewer]) {
      const as = api.as(person);
      expect((await as.put("/api/labels/cash-method/1", { color: "teal" })).status).toBe(403);
      expect((await as.put("/api/labels/arrival/ordered", { name: "Waiting" })).status).toBe(403);
    }
    expect((await api.put("/api/labels/cash-method/1", { color: "teal" })).status).toBe(204);
  });

  it("changes the name and the colour of a state, one at a time, and back to what they start with", async () => {
    await api.put("/api/labels/arrival/ordered", { name: "Waiting" });
    await api.put("/api/labels/arrival/ordered", { color: "pink" });
    expect(await labelValue("arrival", "ordered")).toMatchObject({ name: "Waiting", color: "pink" });
    await api.put("/api/labels/arrival/ordered", { color: null });
    expect(await labelValue("arrival", "ordered")).toMatchObject({ name: "Waiting", color: "amber" });
    await api.put("/api/labels/arrival/ordered", { name: null });
    expect(await labelValue("arrival", "ordered")).toMatchObject({ name: "Pending", color: "amber" });
  });

  it("takes the colour of an entry away, which is not the one it starts with", async () => {
    await api.put("/api/labels/cash-method/1", { color: null });
    expect((await labelValue("cash-method", "1"))!.color).toBeNull();
    await api.put("/api/labels/category/1", { color: null });
    expect((await labelValue("category", "1"))!.color).toBeNull();
    await api.put("/api/labels/category/1", {}); // nothing to change
    expect((await labelValue("category", "1"))!.color).toBeNull();
  });

  it("takes the strong tone of a colour too", async () => {
    expect((await api.put("/api/labels/voce/1", { color: "deep-teal" })).status).toBe(204);
    expect((await labelValue("voce", "1"))!.color).toBe("deep-teal");
  });

  it("follows the category that is renamed, and is not told any more when it is deleted", async () => {
    await api.put("/api/labels/category/2", { color: "violet" });
    await api.patch("/api/settings/categories/2", { name: "Machining" });
    expect(await labelValue("category", "2")).toEqual({ key: "2", ref: "Machining", name: null, color: "violet" });
    await api.del("/api/settings/categories/2");
    expect(await labelValue("category", "2")).toBeUndefined();
  });

  it("refuses a colour that is not one of the palette, a value that is not there, and the name of a list", async () => {
    const tries = [
      await api.put("/api/labels/arrival/ordered", { color: "#ff0000" }),
      await api.put("/api/labels/arrival/nothing", { color: "red" }),
      await api.put("/api/labels/nothing/1", { color: "red" }),
      await api.put("/api/labels/cash-method/one", { color: "red" }),
      await api.put("/api/labels/cash-method/1", { name: "Card" }),
      await api.put("/api/labels/arrival/ordered", { name: " " }),
    ];
    expect(tries.map((r) => r.status)).toEqual([400, 404, 404, 404, 400, 400]);
  });

  it("is in the history and can be undone by an admin", async () => {
    const saved = await api.put("/api/labels/arrival/ordered", { color: "pink" });
    const row = (await api.get("/api/audit?table=label")).body.entries[0];
    expect(row).toMatchObject({ table: "label", action: "insert", label: "label ordered (arrival)" });
    const ids = String(saved.headers["x-change-ids"]).split(",").map(Number);
    expect((await api.post("/api/changes/undo", { ids })).status).toBe(200);
    expect(await labelValue("arrival", "ordered")).toMatchObject({ color: "amber" });
  });
});
