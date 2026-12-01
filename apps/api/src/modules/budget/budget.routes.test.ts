import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { resetData, sponsorId, testApp } from "../../../test/helpers";

const api = testApp();
afterAll(() => api.close());
beforeEach(resetData);

async function project(name = "Steering", areaCode = "mt-dmt") {
  return (await api.post("/api/budget/projects", { areaCode, name })).body;
}
async function sheet(areaCode = "mt-dmt") {
  return (await api.get(`/api/budget/areas/${areaCode}/sheet`)).body;
}

describe("projects", () => {
  it("adds projects at the end of an area, with their owner", async () => {
    const first = await api.post("/api/budget/projects", { areaCode: "mt-dmt", name: "Steering", ownerName: "Someone" });
    expect(first.status).toBe(201);
    await project("Brakes");
    const { projects } = await sheet();
    expect(projects.map((p: any) => [p.name, p.ownerName])).toEqual([["Steering", "Someone"], ["Brakes", null]]);
  });

  it("renames, changes the owner and deletes with all the lines", async () => {
    const created = await project();
    await api.post(`/api/budget/projects/${created.id}/lines`, { item: "Sensor" });
    const patched = await api.patch(`/api/budget/projects/${created.id}`, { name: "Steering 2", ownerName: "Ann" });
    expect(patched.body).toMatchObject({ name: "Steering 2", ownerName: "Ann" });
    expect((await api.del(`/api/budget/projects/${created.id}`)).status).toBe(204);
    expect((await sheet()).projects).toEqual([]);
  });

  it("rejects an unknown area and an empty name", async () => {
    expect((await api.post("/api/budget/projects", { areaCode: "nope", name: "X" })).status).toBe(404);
    expect((await api.post("/api/budget/projects", { areaCode: "sw", name: "  " })).status).toBe(400);
    expect((await api.patch("/api/budget/projects/9999", { name: "X" })).status).toBe(404);
  });
});

describe("lines", () => {
  it("creates a line with figures and shows the computed amounts", async () => {
    const { id } = await project();
    const created = await api.post(`/api/budget/projects/${id}/lines`, {
      item: "Torquemeter",
      category: "Asset",
      priority: "High",
      figures: { estimate: { quantity: 10, unitNetCost: "100", sponsorType: "none", vatRate: 22 } },
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ item: "Torquemeter", version: 1, position: 1 });

    const [line] = (await sheet()).projects[0].lines;
    expect(line.estimate.amounts).toMatchObject({ netCents: 100_000, vatCents: 22_000, grossCents: 122_000, outflowCents: 122_000 });
    expect(line.actual.amounts.outflowCents).toBe(0);
  });

  it("keeps the brand and the model of what is bought, and shows them on the sheet", async () => {
    const { id } = await project();
    const created = await api.post(`/api/budget/projects/${id}/lines`, { item: "Drill", brand: " Bosch ", model: "GBH 2-26" });
    expect(created.body).toMatchObject({ brand: "Bosch", model: "GBH 2-26" }); // the spaces around are not kept
    const [line] = (await sheet()).projects[0].lines;
    expect(line).toMatchObject({ item: "Drill", brand: "Bosch", model: "GBH 2-26" });
    // a line made without them has none
    await api.post(`/api/budget/projects/${id}/lines`, { item: "Bolt" });
    expect((await sheet()).projects[0].lines[1]).toMatchObject({ brand: null, model: null });
  });

  it("changes the brand and the model one at a time, and an empty text takes them away", async () => {
    const { id } = await project();
    const line = (await api.post(`/api/budget/projects/${id}/lines`, { item: "Drill", brand: "Bosch", model: "GBH 2-26" })).body;
    const changed = await api.patch(`/api/budget/lines/${line.id}`, { version: 1, model: "GBH 18V" });
    expect(changed.body).toMatchObject({ brand: "Bosch", model: "GBH 18V", version: 2 }); // the brand was left alone
    expect((await api.patch(`/api/budget/lines/${line.id}`, { version: 2, brand: "   ", model: null })).body).toMatchObject({ brand: null, model: null });
    expect((await sheet()).projects[0].lines[0]).toMatchObject({ brand: null, model: null });
  });

  it("refuses a brand or a model that is too long", async () => {
    const { id } = await project();
    const line = (await api.post(`/api/budget/projects/${id}/lines`, { item: "A" })).body;
    expect((await api.post(`/api/budget/projects/${id}/lines`, { item: "B", brand: "x".repeat(201) })).status).toBe(400);
    expect((await api.patch(`/api/budget/lines/${line.id}`, { version: 1, model: "x".repeat(201) })).status).toBe(400);
    expect((await api.patch(`/api/budget/lines/${line.id}`, { version: 1, model: "x".repeat(200) })).status).toBe(200);
  });

  it("subtotals the project and the area", async () => {
    const { id } = await project();
    const figures = { estimate: { quantity: 1, unitNetCost: "50", sponsorType: "none", vatRate: 0 } };
    await api.post(`/api/budget/projects/${id}/lines`, { item: "A", figures });
    await api.post(`/api/budget/projects/${id}/lines`, { item: "B", figures });
    const result = await sheet();
    expect(result.projects[0].subtotal.estimate.netCents).toBe(10_000);
    expect(result.total.estimate.outflowCents).toBe(10_000);
  });

  it("updates fields and bumps the version", async () => {
    const { id } = await project();
    const line = (await api.post(`/api/budget/projects/${id}/lines`, { item: "A" })).body;
    const updated = await api.patch(`/api/budget/lines/${line.id}`, {
      version: 1,
      item: "A2",
      note: "hello",
      figures: { actual: { quantity: "2", unitNetCost: "10.5", sponsorType: "none", vatRate: 11, purchaseDate: "2026-11-20" } },
    });
    expect(updated.body).toMatchObject({ item: "A2", note: "hello", version: 2 });
    const [fromSheet] = (await sheet()).projects[0].lines;
    expect(fromSheet.actual).toMatchObject({ purchaseDate: "2026-11-20" });
    expect(fromSheet.actual.amounts.netCents).toBe(2_100);
  });

  it("merges a partial change into existing figures and lets null clear a field", async () => {
    const { id } = await project();
    const line = (await api.post(`/api/budget/projects/${id}/lines`, {
      item: "A",
      figures: { estimate: { quantity: 3, unitNetCost: "10", sponsorType: "none", vatRate: 22, purchaseDate: "2026-11-20" } },
    })).body;
    await api.patch(`/api/budget/lines/${line.id}`, { version: 1, figures: { estimate: { quantity: 4, purchaseDate: null } } });
    const [fromSheet] = (await sheet()).projects[0].lines;
    expect(fromSheet.estimate.amounts.netCents).toBe(4_000); // new quantity, unit cost kept
    expect(fromSheet.estimate.purchaseDate).toBeNull();
  });

  it("refuses a write made on an outdated version (409) and keeps the other person's change", async () => {
    const { id } = await project();
    const line = (await api.post(`/api/budget/projects/${id}/lines`, { item: "A" })).body;
    expect((await api.patch(`/api/budget/lines/${line.id}`, { version: 1, item: "first" })).status).toBe(200);
    const stale = await api.patch(`/api/budget/lines/${line.id}`, { version: 1, item: "second" });
    expect(stale.status).toBe(409);
    expect((await sheet()).projects[0].lines[0].item).toBe("first");
  });

  it("deletes a line; unknown lines are 404", async () => {
    const { id } = await project();
    const line = (await api.post(`/api/budget/projects/${id}/lines`, { item: "A" })).body;
    expect((await api.del(`/api/budget/lines/${line.id}`)).status).toBe(204);
    expect((await api.del(`/api/budget/lines/${line.id}`)).status).toBe(404);
    expect((await api.patch("/api/budget/lines/9999", { version: 1, item: "x" })).status).toBe(404);
  });
});

describe("copying EXPECTED into ACTUAL", () => {
  const copy = (...lineIds: number[]) => api.post("/api/budget/lines/copy-to-actual", { lineIds });
  const add = async (projectId: number, item: string, figures: object) => (await api.post(`/api/budget/projects/${projectId}/lines`, { item, figures })).body.id as number;
  const EXPECTED = { quantity: 3, unitNetCost: "10.50", sponsorType: "none", vatRate: 22, purchaseDate: "2027-03-15", arrivalDate: "2027-04-01" };
  const lines = async () => (await sheet()).projects[0].lines as any[];

  it("copies all of it but the arrival date, on as many lines as asked, and is undone as one change", async () => {
    const { id } = await project();
    const supplierId = (await api.post("/api/budget/suppliers", { name: "Shop" })).body.id;
    const team = (await api.get("/api/budget/funds")).body.find((f: any) => f.kind === "team").id;
    const first = await add(id, "Sensor", { estimate: { ...EXPECTED, supplierId, fundIds: [team] } });
    const second = await add(id, "Cable", { estimate: { quantity: 1, unitGrossCost: "12.20", vatRate: 22 } });
    const saved = await copy(first, second);
    expect([saved.status, saved.body]).toEqual([200, { copied: 2 }]);
    const [sensor, cable] = await lines();
    expect(sensor.actual.figures).toEqual({ ...sensor.estimate.figures, arrivalDate: null });
    expect(sensor.actual).toMatchObject({ supplierName: "Shop", fundName: sensor.estimate.fundName });
    expect(sensor.version).toBe(2);
    expect(cable.actual.figures).toMatchObject({ quantityMilli: 1000, unitGrossE4: 122_000 }); // a price typed with the VAT stays one
    expect(cable.actual.amounts).toEqual(cable.estimate.amounts);

    const ids = String(saved.headers["x-change-ids"]).split(",").map(Number);
    expect((await api.post("/api/changes/undo", { ids })).status).toBe(200);
    expect((await lines()).map((l) => l.actual.figures)).toEqual([null, null]);
  });

  it("keeps the several funds of a line, in their order", async () => {
    const { id } = await project();
    const [a, b] = [await sponsorId(api, "Alpha", { group: "G" }), await sponsorId(api, "Beta", { group: "G" })];
    const line = await add(id, "Motor", { estimate: { ...EXPECTED, fundIds: [b, a] } });
    await copy(line);
    expect((await lines())[0].actual.figures.fundIds).toEqual([b, a]);
  });

  it("leaves what is bought, or not expected, as it is; and what ACTUAL has already stays", async () => {
    const { id } = await project();
    const bought = await add(id, "Bought", { estimate: EXPECTED, actual: { quantity: 1, unitNetCost: "9" } });
    const priced = await add(id, "Priced", { estimate: EXPECTED, actual: { unitNetCost: "9" } });
    const nothing = await add(id, "Nothing", { estimate: { unitNetCost: "5" } });
    const dated = await add(id, "Dated", { estimate: EXPECTED, actual: { purchaseDate: "2026-11-02" } });
    const before = await lines();
    expect((await copy(bought, priced, nothing, dated)).body).toEqual({ copied: 1 });
    const after = await lines();
    expect(after.slice(0, 3)).toEqual(before.slice(0, 3));
    expect(after[3].actual.figures).toMatchObject({ quantityMilli: 3000, purchaseDate: "2026-11-02" });
  });

  it("is for who may change the area, all or nothing", async () => {
    const mine = await add((await project("Steering", "mt-dmt")).id, "Mine", { estimate: EXPECTED });
    const other = await add((await project("Server", "sw")).id, "Other", { estimate: EXPECTED });
    const pm = api.as({ email: "pm-mt@team.test", role: "pm", areas: ["mt-dmt"] });
    expect((await pm.post("/api/budget/lines/copy-to-actual", { lineIds: [mine, other] })).status).toBe(403);
    expect((await lines())[0].actual.figures).toBeNull();
    expect((await pm.post("/api/budget/lines/copy-to-actual", { lineIds: [mine] })).body).toEqual({ copied: 1 });
    expect((await api.as({ email: "v@team.test", role: "viewer" }).post("/api/budget/lines/copy-to-actual", { lineIds: [mine] })).status).toBe(403);
    expect([(await copy(99_999)).status, (await api.post("/api/budget/lines/copy-to-actual", { lineIds: [] })).status]).toEqual([404, 400]);
  });
});

describe("validation", () => {
  async function newLine() {
    const { id } = await project();
    return (await api.post(`/api/budget/projects/${id}/lines`, {
      item: "A",
      figures: { estimate: { quantity: 10, unitNetCost: "100", sponsorType: "none", vatRate: 22 } },
    })).body;
  }
  const patch = async (lineId: number, figures: object, extra: object = {}) =>
    api.patch(`/api/budget/lines/${lineId}`, { version: 1, figures: { estimate: figures }, ...extra });

  it("takes the arrival date in EXPECTED, and never in ACTUAL (it comes from the arrivals of PENDING)", async () => {
    const line = await newLine();
    expect((await patch(line.id, { arrivalDate: "2026-12-01" })).status).toBe(200);
    expect((await sheet()).projects[0].lines[0].estimate.arrivalDate).toBe("2026-12-01");
    const typed = await api.patch(`/api/budget/lines/${line.id}`, { version: 2, figures: { actual: { arrivalDate: "2026-12-05" } } });
    expect(typed.status).toBe(400);
    expect(typed.body.error).toMatch(/not typed/);
    const created = await api.post(`/api/budget/projects/${(await project()).id}/lines`, { item: "B", figures: { actual: { quantity: 1, arrivalDate: "2026-12-05" } } });
    expect(created.status).toBe(400);
    expect((await sheet()).projects[0].lines[0].actual.arrivalDate).toBeNull();
  });

  it("only accepts known categories and VAT rates", async () => {
    const { id } = await project();
    expect((await api.post(`/api/budget/projects/${id}/lines`, { item: "A", category: "Nonsense" })).status).toBe(400);
    const line = await newLine();
    expect((await patch(line.id, { vatRate: 15 })).status).toBe(400);
    expect((await patch(line.id, { vatRate: 11 })).status).toBe(200);
  });

  it("rejects negative numbers, too many decimals and impossible dates", async () => {
    const line = await newLine();
    expect((await patch(line.id, { quantity: -1 })).status).toBe(400);
    expect((await patch(line.id, { unitNetCost: "1.23456" })).status).toBe(400);
    expect((await patch(line.id, { purchaseDate: "2026-02-30" })).status).toBe(400);
    expect((await patch(line.id, { purchaseDate: "20/11/2026" })).status).toBe(400);
  });

  it("keeps a partial sponsor above zero and within the net cost", async () => {
    const line = await newLine(); // net 1000.00
    expect((await patch(line.id, { sponsorType: "partial", sponsorValue: "1000.01" })).status).toBe(400);
    expect((await patch(line.id, { sponsorType: "partial", sponsorValue: "0" })).status).toBe(400);
    expect((await patch(line.id, { sponsorType: "partial", sponsorValue: "400" })).status).toBe(200);
    const [fromSheet] = (await sheet()).projects[0].lines;
    expect(fromSheet.estimate.amounts).toMatchObject({ sponsorCents: 40_000, vatCents: 13_200, outflowCents: 73_200 });
  });

  it("forgets the typed sponsor value when the type stops being partial", async () => {
    const line = await newLine();
    await patch(line.id, { sponsorType: "partial", sponsorValue: "400" });
    await api.patch(`/api/budget/lines/${line.id}`, { version: 2, figures: { estimate: { sponsorType: "total" } } });
    const [fromSheet] = (await sheet()).projects[0].lines;
    expect(fromSheet.estimate.amounts.sponsorCents).toBe(100_000); // the whole net, not 400
  });

  it("re-checks the sponsor when quantity or cost change", async () => {
    const line = await newLine();
    await patch(line.id, { sponsorType: "partial", sponsorValue: "900" });
    expect((await api.patch(`/api/budget/lines/${line.id}`, { version: 2, figures: { estimate: { quantity: 1 } } })).status).toBe(400);
  });

  it("refuses a fund or supplier that does not exist", async () => {
    const line = await newLine();
    expect((await patch(line.id, { fundIds: [9999] })).status).toBe(409);
  });
});

describe("the funds that pay a line", () => {
  /** A sponsor with a contract of `euros` in the estimate; extra settings are passed through. */
  async function fund(name: string, euros: number, extra: object = {}) {
    const fundId = await sponsorId(api, name, extra);
    if (euros > 0) await api.put(`/api/budget/funds/${fundId}/contracts/estimate`, { amount: String(euros) });
    return fundId;
  }
  /** A line of `net` euros, paid by the funds in `fundIds`; gives back its estimate as the sheet shows it. */
  async function paid(fundIds: number[], net = 1000, projectName = "P") {
    const { id } = await project(projectName);
    const created = await api.post(`/api/budget/projects/${id}/lines`, {
      item: "Part",
      figures: { estimate: { quantity: 1, unitNetCost: String(net), fundIds, vatRate: 22 } },
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const lines = (await sheet()).projects.flatMap((p: any) => p.lines);
    return { lineId: created.body.id as number, estimate: lines.find((l: any) => l.id === created.body.id).estimate };
  }

  it("draws a line from one fund, then from the next when the first runs out", async () => {
    const a = await fund("A", 600, { group: "g" });
    const b = await fund("B", 5000, { group: "G", vatRate: 11 });
    const { estimate } = await paid([a, b], 1000);
    expect(estimate.fundName).toBe("A + B");
    expect(estimate.shares.map((s: any) => [s.fundName, s.netCents, s.vatCents])).toEqual([
      ["A", 49_180, 10_820], // all of its 600.00: the net that fits with 22% VAT
      ["B", 50_820, 5_590], // the rest, with 11% VAT
    ]);
    expect(estimate.amounts.vatCents).toBe(16_410); // each part with its own sponsor's rate
    expect(estimate.shortCents).toBe(0);
  });

  it("flags the line when the funds cannot cover it, and stops when more funds are added", async () => {
    const a = await fund("A", 600, { group: "g" });
    const b = await fund("B", 100, { group: "g" });
    const { lineId, estimate } = await paid([a], 1000);
    expect(estimate.shortCents).toBe(62_000); // 1 220.00 with its VAT, on a 600.00 contract
    const both = await api.patch(`/api/budget/lines/${lineId}`, { version: 1, figures: { estimate: { fundIds: [a, b] } } });
    expect(both.status).toBe(200);
    const [line] = (await sheet()).projects[0].lines;
    expect(line.estimate.shortCents).toBe(52_000); // B only had 100.00 of the 620.00 left to cover
    expect(line.estimate.figures.fundIds).toEqual([a, b]);

    await api.patch(`/api/budget/lines/${lineId}`, { version: 2, figures: { estimate: { fundIds: [] } } });
    expect((await sheet()).projects[0].lines[0].estimate.figures.fundIds).toEqual([]);
  });

  it("takes the VAT rate from the sponsor, and from the line for the team fund", async () => {
    const sponsor = await fund("S", 5000, { vatRate: 11 });
    const team = (await api.get("/api/budget/funds")).body[0].id;
    expect((await paid([sponsor], 1000)).estimate.amounts.vatCents).toBe(11_000); // the 22% typed is ignored
    expect((await paid([team], 1000, "Q")).estimate.amounts.vatCents).toBe(22_000);
    // in the totals the VAT is counted twice, as it is on the lines, but the team's own is only the one of its fund
    expect((await sheet()).total.estimate).toMatchObject({ vatCents: 33_000, teamVatCents: 22_000 });
  });

  it("a gift covers the whole line; a gift with counter-invoice leaves the VAT to the team", async () => {
    const gift = await fund("Gift", 0, { type: "gift" });
    const barter = await fund("Barter", 0, { type: "gift_vat", vatRate: 11 });
    expect((await paid([gift], 1000)).estimate.amounts).toMatchObject({ sponsorCents: 100_000, vatCents: 0, outflowCents: 0 });
    const withVat = (await paid([barter], 1000, "Q")).estimate;
    expect(withVat.amounts).toMatchObject({ sponsorCents: 100_000, vatCents: 11_000, outflowCents: 11_000 });
    expect(withVat.teamVatCents).toBe(11_000);
    expect((await sheet()).total.estimate).toMatchObject({ vatCents: 11_000, teamVatCents: 11_000 }); // the gift has no VAT; the counter-invoice is the team's
  });

  describe("goods from a sponsor are bought from it", () => {
    /** The line, as the sheet shows it (with its version), and what a phase says about fund and supplier. */
    const lineOf = async (lineId: number) => (await sheet()).projects.flatMap((p: any) => p.lines).find((l: any) => l.id === lineId);
    const change = async (lineId: number, figures: object, phase = "estimate", as = api) =>
      as.patch(`/api/budget/lines/${lineId}`, { version: (await lineOf(lineId)).version, figures: { [phase]: figures } });
    const supplierNamed = async (name: string) => ((await api.get("/api/budget/suppliers")).body as any[]).find((s) => s.name === name).id as number;

    it("choosing the sponsor as the fund chooses it as the supplier, replacing the one that was there", async () => {
      const barter = await fund("Barter", 0, { type: "gift_vat" });
      const amazon = (await api.post("/api/budget/suppliers", { name: "Amazon" })).body.id;
      const team = (await api.get("/api/budget/funds")).body[0].id;
      const { lineId } = await paid([team], 100);
      await change(lineId, { supplierId: amazon });
      expect((await lineOf(lineId)).estimate).toMatchObject({ fundName: "Team's fund", supplierName: "Amazon" });

      expect((await change(lineId, { fundIds: [barter] })).status).toBe(200);
      const line = await lineOf(lineId);
      expect(line.estimate).toMatchObject({ fundName: "Barter", supplierName: "Barter" });
      expect(line.actual.supplierName).toBeNull(); // the other phase is its own
    });

    it("a line made already paid by the sponsor has it as the supplier too", async () => {
      const gift = await fund("Gift", 0, { type: "gift" });
      const { lineId } = await paid([gift], 100);
      expect((await lineOf(lineId)).estimate.supplierName).toBe("Gift");
    });

    it("choosing that supplier chooses the sponsor as the fund, replacing the one that was there", async () => {
      const barter = await fund("Barter", 0, { type: "gift_vat" });
      const money = await fund("Money", 5000);
      const { lineId } = await paid([money], 100);
      expect((await change(lineId, { supplierId: await supplierNamed("Barter") })).status).toBe(200);
      const line = await lineOf(lineId);
      expect(line.estimate).toMatchObject({ fundName: "Barter", supplierName: "Barter" });
      expect(line.estimate.figures.fundIds).toEqual([barter]);
    });

    it("does nothing for what is not goods from a sponsor", async () => {
      const gift = await fund("Gift", 0, { type: "gift" });
      const money = await fund("Money", 5000);
      const amazon = (await api.post("/api/budget/suppliers", { name: "Amazon" })).body.id;
      const { lineId } = await paid([gift], 100); // fund Gift, supplier Gift
      await change(lineId, { supplierId: amazon }); // a supplier that is no sponsor: the fund stays
      expect((await lineOf(lineId)).estimate).toMatchObject({ fundName: "Gift", supplierName: "Amazon" });
      await change(lineId, { fundIds: [money] }); // a fund that gives money: the supplier stays
      expect((await lineOf(lineId)).estimate).toMatchObject({ fundName: "Money", supplierName: "Amazon" });
      await change(lineId, { fundIds: [gift] });
      await change(lineId, { supplierId: null }); // taking the supplier away leaves the fund
      expect((await lineOf(lineId)).estimate).toMatchObject({ fundName: "Gift", supplierName: null });
      await change(lineId, { fundIds: [] }); // and the other way round
      expect((await lineOf(lineId)).estimate.supplierName).toBeNull();
    });

    it("keeps both when both are chosen together", async () => {
      const barter = await fund("Barter", 0, { type: "gift_vat" });
      const amazon = (await api.post("/api/budget/suppliers", { name: "Amazon" })).body.id;
      const { lineId } = await paid([]);
      await change(lineId, { fundIds: [barter], supplierId: amazon });
      expect((await lineOf(lineId)).estimate).toMatchObject({ fundName: "Barter", supplierName: "Amazon" });
    });

    it("works for a project manager of the area, who may add suppliers", async () => {
      const barter = await fund("Barter", 0, { type: "gift_vat" });
      const { lineId } = await paid([]);
      const pm = api.as({ email: "pm-md@team.test", role: "pm", areas: ["mt-dmt"] });
      expect((await change(lineId, { fundIds: [barter] }, "estimate", pm as any)).status).toBe(200);
      expect((await lineOf(lineId)).estimate.supplierName).toBe("Barter");
    });
  });

  it("refuses funds that cannot work together, with a clear reason", async () => {
    const a = await fund("A", 100, { group: "g" });
    const b = await fund("B", 100, { group: "g" });
    const other = await fund("Other", 100, { group: "h" });
    const loner = await fund("Loner", 100);
    const gift = await fund("Gift", 0, { type: "gift" });
    const team = (await api.get("/api/budget/funds")).body[0].id;
    const { lineId } = await paid([]);
    const set = (fundIds: number[]) => api.patch(`/api/budget/lines/${lineId}`, { version: 1, figures: { estimate: { fundIds } } });

    const refused = [
      await set([a, other]), // another group
      await set([a, loner]), // no group at all
      await set([loner, a]),
      await set([a, a]), // twice
      await set([team, a]), // the team's own money never completes a fund...
      await set([a, team]), // ...in whatever order
      await set([a, gift]),
      await set([gift, a]),
      await set([a, b, other]),
      await set([a, b, a, b, a]), // twice
      await set(Array.from({ length: 11 }, (_, i) => 1000 + i)), // too many
    ];
    expect(refused.map((r) => r.status)).toEqual(refused.map(() => 400));
    expect((await set([a, b])).status).toBe(200); // sponsors of one group
    expect((await set([9999])).status).toBe(409);
    // ...and a refused change leaves the line as it was
    expect((await sheet()).projects[0].lines[0].estimate.figures.fundIds).toEqual([a, b]);
  });

  it("goes on with as many funds as it takes, one after the other, until the line is covered", async () => {
    const names = ["F1", "F2", "F3", "F4", "F5", "F6"];
    const ids: number[] = [];
    for (const name of names) ids.push(await fund(name, 100, { group: "g" }));
    const { lineId, estimate } = await paid([ids[0]!], 450);
    expect(estimate.shortCents).toBe(44_900); // 450.00 and its 99.00 of VAT, on a 100.00 contract
    let version = 1;
    // each added fund covers about its 100.00 (VAT included) and the line is short by less, until the sixth one covers it
    for (const [count, shortCents] of [[2, 34_901], [3, 24_902], [4, 14_903], [5, 4_904], [6, 0]] as const) {
      const answer = await api.patch(`/api/budget/lines/${lineId}`, { version, figures: { estimate: { fundIds: ids.slice(0, count) } } });
      expect(answer.status).toBe(200);
      version += 1;
      const line = (await sheet()).projects[0].lines[0];
      expect([count, line.estimate.shortCents]).toEqual([count, shortCents]);
      expect(line.estimate.shares).toHaveLength(count);
    }
  });

  it("follows a fund that changes: the next sheet already uses the new rate", async () => {
    const s = await fund("S", 5000, { vatRate: 22 });
    await paid([s], 1000);
    await api.patch(`/api/budget/funds/${s}`, { vatRate: 0 });
    expect((await sheet()).projects[0].lines[0].estimate.amounts.vatCents).toBe(0);
  });
});

// A price typed with the VAT in it (docs/prezzo-lordo.md)
describe("a price typed with the VAT", () => {
  const phaseOf = async () => (await sheet()).projects[0].lines[0].actual;
  async function lineWith(figures: object) {
    const { id } = await project();
    const created = await api.post(`/api/budget/projects/${id}/lines`, { item: "Receipt", figures: { actual: figures } });
    expect(created.status).toBe(201);
    return created.body.id as number;
  }

  it("takes the VAT out at the main rate when none is chosen, and the line starts without a sponsor", async () => {
    await lineWith({ quantity: 1, unitGrossCost: "122" });
    const actual = await phaseOf();
    expect(actual.figures).toMatchObject({ unitCostE4: 0, unitGrossE4: 1_220_000, vatRate: 22, sponsorType: "none" });
    expect(actual.amounts).toMatchObject({ netCents: 10_000, vatCents: 2_200, grossCents: 12_200, outflowCents: 12_200, complete: true });
    expect(actual.unitPriceE4).toEqual({ net: 1_000_000, gross: 1_220_000 });
  });

  it("keeps the number typed when the rate changes: the gross stays and the net moves", async () => {
    const lineId = await lineWith({ quantity: 1, unitGrossCost: "10.01" });
    expect((await phaseOf()).amounts).toMatchObject({ grossCents: 1_001, netCents: 820, vatCents: 181 });
    await api.patch(`/api/budget/lines/${lineId}`, { version: 1, figures: { actual: { vatRate: 11 } } });
    expect((await phaseOf()).amounts).toMatchObject({ grossCents: 1_001, netCents: 902, vatCents: 99 });
  });

  it("typing a net price takes the line back to a price without VAT, which is kept as typed", async () => {
    const lineId = await lineWith({ quantity: 1, unitGrossCost: "122" });
    expect((await api.patch(`/api/budget/lines/${lineId}`, { version: 1, figures: { actual: { unitNetCost: "100" } } })).status).toBe(200);
    const actual = await phaseOf();
    expect(actual.figures).toMatchObject({ unitCostE4: 1_000_000, unitGrossE4: null });
    expect(actual.amounts).toMatchObject({ netCents: 10_000, vatCents: 2_200, grossCents: 12_200 });
    // and the other way again
    await api.patch(`/api/budget/lines/${lineId}`, { version: 2, figures: { actual: { unitGrossCost: "50" } } });
    expect((await phaseOf()).figures).toMatchObject({ unitCostE4: 0, unitGrossE4: 500_000 });
  });

  it("a fund that pays a decided VAT decides the rate: 111,00 at the 11% of the fund is 100,00 and 11,00", async () => {
    const fundId = await sponsorId(api, "Eleven", { vatRate: 11 });
    await lineWith({ quantity: 1, unitGrossCost: "111", fundIds: [fundId] });
    const actual = await phaseOf();
    expect(actual.amounts).toMatchObject({ netCents: 10_000, vatCents: 1_100, grossCents: 11_100 });
    expect(actual.shares[0]).toMatchObject({ drawnCents: 11_100 });
  });

  it("refuses both prices at once, and a partial sponsor with a price with VAT (in both orders)", async () => {
    const { id } = await project();
    const both = await api.post(`/api/budget/projects/${id}/lines`, { item: "X", figures: { actual: { unitNetCost: "1", unitGrossCost: "1" } } });
    expect(both.status).toBe(400);

    const withVat = (await api.post(`/api/budget/projects/${id}/lines`, { item: "Y", figures: { actual: { quantity: 1, unitGrossCost: "100" } } })).body;
    const partial = await api.patch(`/api/budget/lines/${withVat.id}`, { version: 1, figures: { actual: { sponsorType: "partial", sponsorValue: "10" } } });
    expect(partial.status).toBe(400);
    expect(partial.body.error).toMatch(/net price/);

    const net = (await api.post(`/api/budget/projects/${id}/lines`, { item: "Z", figures: { actual: { quantity: 1, unitNetCost: "100", sponsorType: "partial", sponsorValue: "10", vatRate: 22 } } })).body;
    expect((await api.patch(`/api/budget/lines/${net.id}`, { version: 1, figures: { actual: { unitGrossCost: "100" } } })).status).toBe(400);
  });

  it("limits the cost of a line with VAT like the net one, and refuses a negative or untidy price", async () => {
    const { id } = await project();
    const post = (figures: object) => api.post(`/api/budget/projects/${id}/lines`, { item: "Big", figures: { actual: figures } });
    expect((await post({ quantity: 20, unitGrossCost: "9000000" })).status).toBe(400);
    expect((await post({ quantity: 1, unitGrossCost: "-1" })).status).toBe(400);
    expect((await post({ quantity: 1, unitGrossCost: "1.23456" })).status).toBe(400);
  });
});

describe("lines paid from a fund with no limit", () => {
  const setup = async () => {
    const free = (await api.post("/api/budget/funds", { name: "Free", vatRate: 22, group: "g", unlimited: true })).body;
    const small = await sponsorId(api, "Small", { group: "g" });
    await api.put(`/api/budget/funds/${small}/contracts/actual`, { amount: "122" }); // covers 100,00 net with its VAT
    const created = (await project()).id;
    const added = (await api.post(`/api/budget/projects/${created}/lines`, { item: "Part", figures: { actual: { quantity: 1, unitNetCost: "1000" } } })).body;
    return { free: free.id as number, small, line: added.id as number };
  };
  const patch = (line: number, version: number, figures: object) => api.patch(`/api/budget/lines/${line}`, { version, figures });

  it("pays in ACTUAL: VAT covered, nothing short, whatever the price", async () => {
    const { free, line } = await setup();
    expect((await patch(line, 1, { actual: { fundIds: [free] } })).status).toBe(200);
    const actual = (await sheet()).projects[0].lines[0].actual;
    expect(actual.figures.fundIds).toEqual([free]);
    expect(actual).toMatchObject({ shortCents: 0, teamVatCents: 0, amounts: { netCents: 100_000, vatCents: 22_000, outflowCents: 122_000 } });
  });

  it("pays in EXPECTED too: what is expected to be spent with it, VAT covered, nothing short", async () => {
    const { free, line } = await setup();
    expect((await patch(line, 1, { estimate: { quantity: 1, unitNetCost: "10", fundIds: [free] } })).status).toBe(200);
    const estimate = (await sheet()).projects[0].lines[0].estimate;
    expect(estimate.figures.fundIds).toEqual([free]);
    expect(estimate).toMatchObject({ shortCents: 0, teamVatCents: 0, amounts: { netCents: 1_000, vatCents: 220, outflowCents: 1_220 } });
    const onCreate = await api.post(`/api/budget/projects/${(await sheet()).projects[0].id}/lines`, {
      item: "New", figures: { estimate: { quantity: 1, unitNetCost: "10", fundIds: [free] } },
    });
    expect(onCreate.status).toBe(201);
  });

  it("pays what a fund of its group cannot cover, when chosen after it", async () => {
    const { free, small, line } = await setup();
    expect((await patch(line, 1, { actual: { fundIds: [small, free] } })).status).toBe(200);
    const shares = (await sheet()).projects[0].lines[0].actual.shares;
    expect(shares.map((x: any) => [x.fundName, x.drawnCents])).toEqual([["Small", 12_200], ["Free", 109_800]]);
    expect((await sheet()).projects[0].lines[0].actual.shortCents).toBe(0);
  });
});

describe("the addresses", () => {
  it("are the budget's (/api/budget): the old ones are gone, with no redirect, and the core keeps its own", async () => {
    const old = ["/api/areas/sw/sheet", "/api/funds", "/api/suppliers", "/api/inflows?phase=estimate", "/api/bank", "/api/views/totals", "/api/lookups/priorities", "/api/lookups/settings"];
    for (const url of old) expect((await api.get(url)).status, url).toBe(404);
    const now = ["/api/budget/areas/sw/sheet", "/api/budget/funds", "/api/budget/suppliers", "/api/budget/inflows?phase=estimate", "/api/budget/bank", "/api/budget/views/totals", "/api/budget/lookups/priorities", "/api/budget/lookups/settings"];
    for (const url of now) expect((await api.get(url)).status, url).toBe(200);
    // the core's lists and pages stay where they are
    for (const url of ["/api/areas", "/api/lookups/categories", "/api/lookups/vat-rates", "/api/settings"]) expect((await api.get(url)).status, url).toBe(200);
  });
});
