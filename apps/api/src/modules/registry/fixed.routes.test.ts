import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ADMIN, type Person, resetData, testApp } from "../../../test/helpers";
import { ensureFixedTables } from "./fixed.service";

// The tables of the site in the registry (docs/registry-tabelle-fisse.md): the same numbers as the pages, seen by who sees the pages, and
// changed only there.
const api = testApp();
afterAll(async () => {
  await resetData();
  await api.close();
});
beforeEach(async () => {
  await resetData();
  await ensureFixedTables();
});

const treasurer: Person = { email: "treasurer@team.test", role: "pm", treasury: true };
const pm: Person = { email: "pm-sw@team.test", role: "pm", areas: ["sw"] };
const viewer: Person = { email: "viewer@team.test", role: "viewer" };

type Listed = { id: number; name: string; section: string; level: string; fixed: boolean };
const fixedOf = async (as: { get: typeof api.get } = api) => ((await as.get("/api/registry/tables")).body as Listed[]).filter((t) => t.fixed);
const tableNamed = async (name: string) => (await fixedOf()).find((t) => t.name === name)!;
const records = async (table: string, query = "", as: { get: typeof api.get } = api) => (await as.get(`/api/registry/tables/${encodeURIComponent(table)}/records?limit=1000${query}`)).body;

const movement = (on: string, description: string, account: string, direction: string, amount: string, extra: object = {}) =>
  api.post("/api/treasury/entries", { on, description, categoryId: null, methodId: null, account, direction, amount, invoiceChecked: false, sponsorship: false, ...extra });

async function someMovements() {
  await api.put("/api/treasury/openings", { year: 2026, account: "bank", amount: "1000" });
  await movement("2026-02-01", "Screws", "bank", "out", "12.50", { categoryId: 18, methodId: 2, invoiceChecked: true });
  await movement("2026-02-03", "Fee", "cash", "in", "20", { categoryId: 1 });
  await movement("2027-01-05", "Paint", "paypal", "out", "7.10");
}
async function someLines() {
  const project = (await api.post("/api/budget/projects", { areaCode: "sw", name: "Server" })).body.id;
  await api.post(`/api/budget/projects/${project}/lines`, { item: "Rack", category: "Asset", priority: "High", figures: { estimate: { quantity: 2, unitNetCost: "100", sponsorType: "none", vatRate: 22, purchaseDate: "2026-12-01" } } });
  await api.post(`/api/budget/projects/${project}/lines`, { item: "Cable", figures: { actual: { quantity: 1.5, unitNetCost: "3.3333", sponsorType: "none", vatRate: 22 } } });
}

describe("what is listed", () => {
  it("is every table the owners publish, with its columns and a view, under the name of its part; listing again changes nothing", async () => {
    expect((await fixedOf()).map((t) => [t.section, t.name, t.level])).toEqual([["Budget", "Budget lines", "manage"], ["Inventory", "Items", "manage"], ["Treasury", "Movements", "manage"]]);
    const before = (await api.get("/api/registry/tables/Movements")).body;
    expect(before).toMatchObject({ page: "/register", writable: [], views: [{ name: "All", type: "grid" }] });
    expect(before.fields.map((f: any) => f.name).slice(0, 5)).toEqual(["Data", "Descrizione", "Voce", "Metodo di pagamento", "Conto"]);
    await ensureFixedTables();
    expect((await api.get("/api/registry/tables/Movements")).body).toEqual(before);
  });

  it("keeps the name of a table of the team that is called the same, and the names people gave", async () => {
    const movements = await tableNamed("Movements");
    await api.patch(`/api/registry/tables/${movements.id}`, { name: "Cash", icon: "💶" });
    const field = (await api.get("/api/registry/tables/Cash")).body.fields[1];
    await api.patch(`/api/registry/fields/${field.id}`, { name: "What" });
    await ensureFixedTables();
    expect((await fixedOf()).map((t) => t.name)).toEqual(["Budget lines", "Items", "Cash"]);
    expect((await api.get("/api/registry/tables/Cash")).body.fields[1]).toMatchObject({ name: "What", type: "text" });
  });

  it("is named apart when a table of the team has its name already", async () => {
    await resetData();
    await api.post("/api/registry/tables", { name: "movements" });
    await ensureFixedTables();
    expect((await fixedOf()).map((t) => t.name)).toEqual(["Budget lines", "Items", "Movements (Treasury)"]);
  });
});

describe("the records", () => {
  it("are the movements of the register, of every year, with the same balances as the page", async () => {
    await someMovements();
    const seen = await records("Movements");
    expect(seen).toMatchObject({ total: 3, canCreate: false });
    const page = [...(await api.get("/api/treasury/register?year=2026")).body.entries, ...(await api.get("/api/treasury/register?year=2027")).body.entries];
    const euros = (cents: number) => cents / 100;
    expect(seen.records.map((r: any) => [r.id, r.fields.Data, r.fields.Descrizione, r.fields.Importo, r.fields["Progressivo del conto"], r.fields.Progressivo])).toEqual(
      expect.arrayContaining(page.map((e: any) => [e.id, e.on, e.description, euros(e.cents), euros(e.balances[e.account]), euros(e.total)])),
    );
    expect(seen.records.find((r: any) => r.fields.Descrizione === "Screws").fields).toMatchObject({ Voce: "1.1 Attrezzature", "Metodo di pagamento": "Completato visa", Conto: "BANCA", "Check fattura": true, Sponsorship: false });
  });

  it("are the lines of the budget, with the same amounts as the page of the area", async () => {
    await someLines();
    const seen = await records("Budget lines");
    const page = (await api.get("/api/budget/areas/sw/sheet")).body.projects[0].lines;
    for (const line of page) {
      const { fields } = seen.records.find((r: any) => r.id === line.id);
      expect(fields).toMatchObject({ Season: "2026-2027", Area: line.areaName, Project: "Server", Item: line.item });
      for (const [phase, name] of [["estimate", "Expected"], ["actual", "Actual"]] as const) {
        const written = line[phase].figures !== null;
        expect([fields[`${name} net`], fields[`${name} VAT`], fields[`${name} outflow`]]).toEqual(written ? [line[phase].amounts.netCents / 100, line[phase].amounts.vatCents / 100, line[phase].amounts.outflowCents / 100] : [null, null, null]);
      }
    }
    expect(seen.records.find((r: any) => r.fields.Item === "Cable").fields).toMatchObject({ "Actual qty": 1.5, "Actual net unit cost": 3.3333, "Expected qty": null });
  });

  it("are the items of the inventory, with the stock and the price INVENTORY shows", async () => {
    const categoryId = (await api.get("/api/settings")).body.categories[0].id;
    const type = (await api.post("/api/inventory/types", { name: "Fixing", areaId: null, hazards: true, categoryId })).body;
    const screw = (await api.post("/api/inventory/items", { name: "Screw", brand: "Acme", typeId: type.id, purpose: "Brackets", flammable: true })).body;
    await api.post("/api/inventory/items", { name: "Frame", origin: "made" });
    expect((await api.post("/api/inventory/receive", { itemId: screw.id, quantity: "10", unitNet: "0.1234", vatRate: 22, receivedOn: "2026-09-01", location: "s1-r1" })).status).toBe(201);
    const seen = (await records("Items")).records;
    const page = (await api.get("/api/inventory/items")).body.find((i: any) => i.id === screw.id);
    expect(seen.find((r: any) => r.id === screw.id).fields).toMatchObject({
      Item: "Screw", Brand: "Acme", Model: null, Qty: page.onHandMilli / 1000, Bought: 10, Unit: "pcs", Type: "Fixing", "Net unit price": page.unitE4 / 10_000, Value: page.valueCents / 100,
      Where: page.places.join(", "), Flammable: true, Toxic: false, "Made by the team": false, "What it is for": "Brackets",
    });
    expect(seen.find((r: any) => r.fields.Item === "Frame").fields).toMatchObject({ "Made by the team": true, Qty: 0, Bought: null, "Net unit price": null, Value: null });
  });

  it("are filtered, sorted, grouped and added up like any other, and open by their own id", async () => {
    await someMovements();
    const out = await records("Movements", `&where=${encodeURIComponent("(Importo,lt,0)")}&sort=-Importo&aggregate=sum:Importo`);
    expect(out.records.map((r: any) => r.fields.Descrizione)).toEqual(["Paint", "Screws"]);
    expect(out.aggregates).toEqual([{ field: "Importo", fn: "sum", value: -19.6 }]);
    expect((await records("Movements", "&groupBy=Conto")).groups.map((g: any) => [g.key, g.count])).toEqual(expect.arrayContaining([["BANCA", 1], ["CASSA", 1], ["PAYPAL", 1]]));
    const one = out.records[0];
    expect((await api.get(`/api/registry/tables/Movements/records/${one.id}`)).body).toMatchObject({ id: one.id, canEdit: false, writable: [], fields: { Descrizione: "Paint" } });
    expect((await api.get("/api/registry/tables/Movements/records/99999")).status).toBe(404);
  });

  it("have the choices of the lists with the colours of their labels", async () => {
    await someMovements();
    const fields = (await api.get("/api/registry/tables/Movements")).body.fields;
    const voce = fields.find((f: any) => f.name === "Voce").options.choices;
    expect(voce[0]).toEqual({ name: "1. QUOTE ASSOCIATIVE", color: "violet" });
    expect(voce).toHaveLength(48);
    expect(fields.find((f: any) => f.name === "Conto").options.choices).toEqual([{ name: "CASSA", color: "orange" }, { name: "BANCA", color: "amber" }, { name: "PAYPAL", color: "blue" }]);
  });

  it("show in a view that is saved", async () => {
    await someMovements();
    const movements = await tableNamed("Movements");
    const view = (await api.post(`/api/registry/tables/${movements.id}/views`, { name: "Out", type: "grid", config: { filter: { join: "and", items: [{ field: "Importo", op: "lt", value: 0 }] }, sorts: [{ field: "Data", dir: "desc" }], hidden: ["Inflow received"] } })).body;
    const seen = await records("Movements", `&view=${view.id}`);
    expect(seen.records.map((r: any) => r.fields.Descrizione)).toEqual(["Paint", "Screws"]);
    expect(Object.keys(seen.records[0].fields)).not.toContain("Inflow received");
  });
});

describe("who sees them", () => {
  it("is who sees the pages: the movements are the treasury's, the budget and the inventory are everybody's", async () => {
    await someMovements();
    const seenBy = async (person: Person) => (await fixedOf(api.as(person))).map((t) => [t.name, t.level]);
    expect(await seenBy(ADMIN)).toEqual([["Budget lines", "manage"], ["Items", "manage"], ["Movements", "manage"]]);
    expect(await seenBy(treasurer)).toEqual([["Budget lines", "read"], ["Items", "read"], ["Movements", "manage"]]);
    expect(await seenBy(pm)).toEqual([["Budget lines", "read"], ["Items", "read"]]);
    expect(await seenBy(viewer)).toEqual([["Budget lines", "read"], ["Items", "read"]]);
    for (const path of ["", "/records", "/records/1", "/names", "/count", "/export.csv", "/export.json"]) {
      const status = (await api.as(pm).get(`/api/registry/tables/Movements${path}`)).status;
      expect([path, [403, 404].includes(status)]).toEqual([path, true]);
    }
    expect((await api.as(viewer).get("/api/registry/tables/Budget%20lines/records")).status).toBe(200);
    expect((await api.anonymous().get("/api/registry/tables/Budget%20lines/records")).status).toBe(401);
    expect(JSON.stringify((await api.as(pm).get("/api/registry/openapi.json")).body)).not.toContain("Movements");
  });

  it("is nobody while the owner is off, whose rows are not asked for", async () => {
    await api.patch("/api/modules/treasury", { enabled: false });
    expect((await fixedOf()).map((t) => t.name)).toEqual(["Budget lines", "Items"]);
    expect((await api.get("/api/registry/tables/Movements/records")).status).toBe(404);
    await api.patch("/api/modules/treasury", { enabled: true });
    expect((await fixedOf()).map((t) => t.name)).toEqual(["Budget lines", "Items", "Movements"]);
  });
});

describe("what is refused", () => {
  it("is every write of a record and every change of the table but its names, its order and its views", async () => {
    await someMovements();
    const t = "/api/registry/tables/Movements";
    const table = (await api.get(t)).body;
    const id = (await records("Movements")).records[0].id;
    const field = table.fields[1];
    const own = (await api.post("/api/registry/tables", { name: "Refunds" })).body;
    const tries = {
      create: await api.post(`${t}/records`, { fields: { Descrizione: "x" } }),
      update: await api.patch(`${t}/records/${id}`, { fields: { Descrizione: "x" } }),
      updateMany: await api.patch(`${t}/records`, [{ id, fields: { Descrizione: "x" } }]),
      upsert: await api.post(`${t}/records/upsert`, { key: "Descrizione", records: [{ fields: { Descrizione: "x" } }] }),
      remove: await api.del(`${t}/records/${id}`),
      duplicate: await api.post(`${t}/records/${id}/duplicate`, {}),
      import: await api.post(`${t}/import`, { csv: "Descrizione\nx", mode: "add" }),
      comment: await api.post(`${t}/records/${id}/comments`, { text: "x" }),
      addField: await api.post(`${t}/fields`, { name: "Extra", type: "text" }),
      fieldType: await api.patch(`/api/registry/fields/${field.id}`, { type: "longtext" }),
      fieldRequired: await api.patch(`/api/registry/fields/${field.id}`, { required: true }),
      fieldCopy: await api.post(`/api/registry/fields/${field.id}/duplicate`, {}),
      fieldGone: await api.del(`/api/registry/fields/${field.id}`),
      access: await api.patch(t, { access: [{ who: { kind: "everyone" }, level: "read" }] }),
      section: await api.patch(t, { section: "Mine" }),
      primary: await api.patch(t, { primaryFieldId: field.id }),
      form: await api.post(`${t}/views`, { name: "Form", type: "form", slug: "form-x", config: { form: { title: "x", access: { kind: "public" }, mode: "create", fields: [] } } }),
      shared: await api.post(`${t}/views`, { name: "Shared", type: "grid", slug: "shared-x", config: { shared: true } }),
      sharedLater: await api.patch(`/api/registry/views/${table.views[0].id}`, { slug: "shared-y", config: { shared: true } }),
      webhook: await api.post(`${t}/webhooks`, { name: "x", url: "https://example.test/x", events: ["create"] }),
      tableCopy: await api.post(`${t}/duplicate`, {}),
      tableGone: await api.del(t),
      people: await api.put("/api/registry/settings", { peopleTableId: table.id, emailFieldId: null }),
      link: await api.post(`/api/registry/tables/${own.id}/fields`, { name: "Movement", type: "link", options: { tableId: table.id } }),
    };
    for (const [what, reply] of Object.entries(tries)) expect([what, reply.status >= 400 && reply.status < 500, reply.status]).toEqual([what, true, reply.status]);
    const after = (await api.get(t)).body;
    expect(after).toEqual(table);
    expect((await records("Movements")).total).toBe(3);
  });

  it("is not for who may only look: the names and the views are of who manages it", async () => {
    const lines = await tableNamed("Budget lines");
    const as = api.as(pm);
    expect((await as.patch(`/api/registry/tables/${lines.id}`, { name: "Mine" })).status).toBe(403);
    expect((await as.post(`/api/registry/tables/${lines.id}/views`, { name: "Mine", type: "grid" })).status).toBe(403);
    const movements = await tableNamed("Movements");
    expect((await api.as(treasurer).post(`/api/registry/tables/${movements.id}/views`, { name: "Mine", type: "grid" })).status).toBe(201);
  });
});
