import { getTableName, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { cookieFor, createUser, resetData, testApp, type Person } from "../../../test/helpers";
import { testOwnerUrl } from "../../../test/db-urls";
import { ALL_ACTIVE, contracts } from "../../core/contracts";
import { SCHEMA_FILES } from "../../architecture.map";
import { undoRules } from "../platform.public";

// Ctrl+Z on the server (docs/accesso-e-storico.md, §8.5): a save, named by the number its answer carried, is put back as it was; redoing
// is undoing the undo. Refused when it is somebody else's, too old, changed again afterwards, when it would change more than its own
// rows, and when the person could not make the change today.

const api = testApp();
const owner = new pg.Pool({ connectionString: testOwnerUrl });
afterAll(async () => {
  await api.close();
  await owner.end();
});
beforeEach(resetData);

const PM_MT: Person = { email: "pm-mt@team.test", role: "pm", areas: ["mt-dmt"] };
const TREASURER: Person = { email: "treasury@team.test", role: "pm", treasury: true };

/** The save numbers an answer carries. */
const idsOf = (reply: { headers: Record<string, unknown> }) => String(reply.headers["x-change-ids"] ?? "").split(",").filter(Boolean).map(Number);
const undo = (ids: number[], person?: Person) => (person ? api.as(person) : api).post("/api/changes/undo", { ids });
/** Undoing as the person is now (`api.as` would give them back the areas and boxes of `Person`). */
async function undoAsNow(userId: number, ids: number[]) {
  const reply = await api.app.inject({ method: "POST", url: "/api/changes/undo", headers: { cookie: await cookieFor(userId) }, payload: { ids } });
  return { status: reply.statusCode, body: reply.json() };
}

/** A line of `area` bought by the team fund, in the first project of the area. */
async function newLine(item: string, area = "mt-dmt", person?: Person) {
  const as = person ? api.as(person) : api;
  const projects = (await api.get(`/api/budget/areas/${area}/sheet`)).body.projects as { id: number }[];
  const projectId = projects[0]?.id ?? (await api.post("/api/budget/projects", { areaCode: area, name: `Parts ${area}` })).body.id;
  const team = ((await api.get("/api/budget/funds")).body as { id: number; kind: string }[]).find((f) => f.kind === "team")!;
  const created = await as.post(`/api/budget/projects/${projectId}/lines`, {
    item,
    figures: { actual: { quantity: 2, unitNetCost: "10", sponsorType: "none", vatRate: 22, fundIds: [team.id], purchaseDate: "2026-10-01" } },
  });
  expect(created.status).toBe(201);
  return created;
}

/** A line as the sheet of its area shows it, or undefined. */
async function lineOf(id: number, area = "mt-dmt") {
  const projects = (await api.get(`/api/budget/areas/${area}/sheet`)).body.projects as { lines: { id: number; item: string; version: number }[] }[];
  return projects.flatMap((p) => p.lines).find((l) => l.id === id);
}

describe("undoing a save", () => {
  it("puts a cell of the budget back, with the version one up, and redoing puts it forward again", async () => {
    const line = (await newLine("Brake pads")).body;
    const renamed = await api.patch(`/api/budget/lines/${line.id}`, { item: "Brake discs", version: line.version });
    expect(renamed.status).toBe(200);

    const undone = await undo(idsOf(renamed));
    expect(undone.status).toBe(200);
    expect(undone.body.summary).toEqual(['"Brake pads": item Brake discs → Brake pads']);
    const back = await lineOf(line.id);
    expect(back).toMatchObject({ item: "Brake pads", version: renamed.body.version + 1 });
    // the undo is a save of its own: its number is in the answer, and undoing it is redoing
    expect(idsOf(undone)).toEqual([undone.body.changeId]);
    expect((await undo([undone.body.changeId])).status).toBe(200);
    expect(await lineOf(line.id)).toMatchObject({ item: "Brake discs", version: renamed.body.version + 2 });
  });

  it("brings a deleted line back with its figures and its funds, with the same ids; undoing a new line takes it away", async () => {
    const line = (await newLine("Sensor")).body;
    const before = (await api.get("/api/budget/areas/mt-dmt/sheet")).body;
    const deleted = await api.del(`/api/budget/lines/${line.id}`);
    expect(deleted.status).toBe(204);
    expect(await lineOf(line.id)).toBeUndefined();

    expect((await undo(idsOf(deleted))).status).toBe(200);
    expect((await api.get("/api/budget/areas/mt-dmt/sheet")).body.projects).toEqual(before.projects.map((p: { lines: object[] }) => ({ ...p, lines: p.lines.map((l) => ({ ...l, version: (l as { version: number }).version + 1 })) })));

    const created = await newLine("Cable");
    expect((await undo(idsOf(created))).body.summary).toContain('"Cable" taken away');
    expect(await lineOf(created.body.id)).toBeUndefined();
  });

  it("brings back a payment of the register with the lines it paid, and takes an order away with its lines", async () => {
    const [a, b] = [(await newLine("A")).body.id, (await newLine("B")).body.id];
    const paid = await api.post("/api/treasury-budget/to-pay/pay", { on: "2026-11-30", account: "bank", lines: [{ lineId: a, amount: "24.40" }] });
    expect(paid.status).toBe(201);
    const deleted = await api.del(`/api/treasury/entries/${paid.body.id}`);
    expect(deleted.status).toBe(204);
    expect((await undo(idsOf(deleted))).status).toBe(200);
    const links = (await api.get("/api/treasury-budget/payable-lines")).body as { lineId: number; paidCents: number }[];
    expect(links.find((l) => l.lineId === a)?.paidCents).toBe(2440);

    const order = await api.post("/api/treasury-budget/orders", { name: "Amazon", lineIds: [a, b] });
    expect((await undo(idsOf(order))).status).toBe(200);
    expect((await api.get("/api/treasury-budget/to-pay")).body.orders).toEqual([]);
  });

  it("brings a deleted item back without its data sheets, and says so", async () => {
    const item = (await api.post("/api/inventory/items", { name: "Drill", category: "Asset" })).body as { id: number };
    const cookie = await cookieFor((await createUser({ email: "admin@team.test", role: "admin" })).id);
    const sheet = await api.app.inject({ method: "POST", url: `/api/inventory/items/${item.id}/datasheets?name=Manual`, headers: { cookie, "content-type": "application/pdf" }, payload: Buffer.from("%PDF-1.4\n%%EOF\n") });
    expect(sheet.statusCode).toBe(201);
    const deleted = await api.del(`/api/inventory/items/${item.id}`);
    expect(deleted.status).toBe(204);

    const undone = await undo(idsOf(deleted));
    expect(undone.status).toBe(200);
    expect(undone.body.summary).toEqual(['"Drill" put back', '"Manual" does not come back', "Pictures and data sheet files do not come back"]);
    const back = (await api.get(`/api/inventory/items/${item.id}`)).body;
    expect(back.item.name).toBe("Drill");
    expect(back.datasheets).toEqual([]);
  });
});

describe("undoing a save of the registry", () => {
  it("puts a record back, and nobody else can undo the change of its author", async () => {
    expect((await api.post("/api/registry/tables", { name: "People" })).status).toBe(201);
    const anna = (await api.post("/api/registry/tables/People/records", { fields: { Name: "Anna" } })).body as { id: number };
    const renamed = await api.patch(`/api/registry/tables/People/records/${anna.id}`, { fields: { Name: "Anna Bianchi" } });
    expect(renamed.status).toBe(200);
    expect((await undo(idsOf(renamed))).status).toBe(200);
    expect((await api.get(`/api/registry/tables/People/records/${anna.id}`)).body.fields).toMatchObject({ Name: "Anna" });

    const viewer = await createUser({ email: "viewer@team.test", role: "viewer" });
    expect((await undoAsNow(viewer.id, idsOf(renamed))).status).toBe(404);
  });
});

describe("what is refused", () => {
  it("refuses a save changed again afterwards, and one that would change more than its own rows: nothing changes", async () => {
    const line = (await newLine("Pads")).body;
    const first = await api.patch(`/api/budget/lines/${line.id}`, { item: "Pads 2", version: line.version });
    await api.patch(`/api/budget/lines/${line.id}`, { item: "Pads 3", version: first.body.version });
    const again = await undo(idsOf(first));
    expect(again.status).toBe(409);
    expect(again.body.error).toMatch(/^"Pads 3" was changed again afterwards by .*: change it by hand$/);
    expect(await lineOf(line.id)).toMatchObject({ item: "Pads 3" });

    // a line created, then paid: taking the line away would take the payment's link too
    const created = await newLine("Bolt");
    await api.post("/api/treasury-budget/to-pay/pay", { on: "2026-11-30", account: "bank", lines: [{ lineId: created.body.id, amount: "1" }] });
    const cascade = await undo(idsOf(created));
    expect(cascade.status).toBe(409);
    expect(cascade.body.error).toMatch(/^Undoing this would also change ".*": change it by hand$/);
    expect(await lineOf(created.body.id)).toMatchObject({ item: "Bolt" });
  });

  it("does not find the save of somebody else, nor one older than a day", async () => {
    const line = await newLine("Sensor");
    expect((await undo(idsOf(line), PM_MT)).status).toBe(404);
    expect((await undo([999_999])).status).toBe(404);
    await owner.query("update audit_log set at = now() - interval '25 hours' where change_id = $1", [idsOf(line)[0]]);
    const old = await undo(idsOf(line));
    expect(old.status).toBe(409);
    expect(old.body.error).toBe("This change is older than a day: change it by hand (the History shows what it was)");
  });

  it("refuses what the person could not do today: a closed season, an area taken away, the register without the treasury box, a module that is off", async () => {
    const mine = await newLine("Pedal", "mt-dmt", PM_MT);
    const pm = await createUser({ ...PM_MT, areas: [] });
    const refused = await undoAsNow(pm.id, idsOf(mine));
    expect(refused.status).toBe(403);
    expect(refused.body.error).toBe("You cannot change the budget of this area");

    const line = await newLine("Sensor");
    const season = (await api.get("/api/seasons/current")).body as { id: number };
    await api.patch(`/api/seasons/${season.id}`, { readOnly: true });
    expect((await undo(idsOf(line))).status).toBe(409);
    await api.patch(`/api/seasons/${season.id}`, { readOnly: false });

    const entry = await api.as(TREASURER).post("/api/treasury/entries", { on: "2026-11-30", account: "cash", direction: "out", amount: "5", description: "Stamps" });
    expect(entry.status).toBe(201);
    const treasurer = await createUser({ ...TREASURER, treasury: false });
    expect((await undoAsNow(treasurer.id, idsOf(entry))).status).toBe(403);

    const table = await api.post("/api/registry/tables", { name: "People" });
    expect(table.status).toBe(201);
    expect((await api.patch("/api/modules/registry", { enabled: false })).status).toBe(204);
    const off = await undo(idsOf(table));
    expect(off.status).toBe(404);
    expect(off.body.code).toBe("module-off");
  });
});

describe("the rules of the owners", () => {
  it("cover every table with a history once, and each owner declares only its own tables", async () => {
    const audited = (await owner.query("select distinct event_object_table as t from information_schema.triggers where trigger_name like 'audit\\_%' order by 1")).rows.map((r) => r.t as string);
    const declared = contracts.declaredBy(undoRules).flatMap(({ owner: who, value }) => [...value.tables, ...(value.never ?? [])].map((table) => ({ who, table })));
    expect(declared.map((d) => d.table).sort()).toEqual(audited);

    // the owner of a table is the owner of its schema file (architecture.map.ts)
    const ownerOf = new Map<string, string>();
    for (const file of SCHEMA_FILES) {
      for (const value of Object.values(await import(`../../db/schema/${file}`))) if (is(value, PgTable)) ownerOf.set(getTableName(value), file);
    }
    expect(declared.filter((d) => ownerOf.get(d.table) !== d.who)).toEqual([]);
    expect(contracts.declared(undoRules, ALL_ACTIVE).length).toBe(contracts.declaredBy(undoRules).length);
  });

  it("can put rows back in any order: every foreign key is deferrable (a new one must be made so in its migration, like 0045)", async () => {
    const stiff = (await owner.query("select conrelid::regclass::text as t, conname from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace and not condeferrable order by 1, 2")).rows;
    expect(stiff).toEqual([]);
  });
});
