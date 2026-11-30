import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ADMIN, createUser, resetData, testApp, type Person } from "../../test/helpers";
import { db } from "../db/client";
import { withoutUndo } from "./changes";
import { runWrite } from "./tx";

// The numbers of the saves (Ctrl+Z, docs/accesso-e-storico.md, §8.4): a write that can be undone takes a number, the history keeps it
// on each of its rows, and the answer says it in `X-Change-Ids`. Pictures, files, keys and imports take none.

const api = testApp();
afterAll(() => api.close());
beforeEach(resetData);

const VIEWER: Person = { email: "viewer@team.test", role: "viewer" };

/** The save numbers an answer carries. */
const idsOf = (reply: { headers: Record<string, unknown> }) => String(reply.headers["x-change-ids"] ?? "").split(",").filter(Boolean).map(Number);

/** The tables of the history rows of these saves. */
async function tablesOf(changeIds: number[]) {
  const rows = (await db.execute(sql`select table_name from audit_log where change_id in (${sql.join(changeIds.map((id) => sql`${id}`), sql`, `)})`)).rows as { table_name: string }[];
  return [...new Set(rows.map((r) => r.table_name))].sort();
}

/** A line of the budget bought by the team fund, in the first project of the area. */
async function newLine(item: string) {
  const projects = (await api.get("/api/budget/areas/mt-dmt/sheet")).body.projects as { id: number }[];
  const projectId = projects[0]?.id ?? (await api.post("/api/budget/projects", { areaCode: "mt-dmt", name: "Parts" })).body.id;
  const team = ((await api.get("/api/budget/funds")).body as { id: number; kind: string }[]).find((f) => f.kind === "team")!;
  return api.post(`/api/budget/projects/${projectId}/lines`, {
    item,
    figures: { actual: { quantity: 1, unitNetCost: "10", sponsorType: "none", vatRate: 22, fundIds: [team.id], purchaseDate: "2026-10-01" } },
  });
}

describe("the number of a save", () => {
  it("is in the answer of a write and on every history row of it: a new line, its figures and its funds are one save", async () => {
    const created = await newLine("Sensor");
    expect(created.status).toBe(201);
    const ids = idsOf(created);
    expect(ids).toHaveLength(1);
    expect(await tablesOf(ids)).toEqual(["budget_line", "line_figures", "line_fund"]);

    // the next save has its own number
    const renamed = await api.patch(`/api/budget/lines/${created.body.id}`, { item: "Pressure sensor", version: created.body.version });
    expect(renamed.status).toBe(200);
    expect(idsOf(renamed)).toHaveLength(1);
    expect(idsOf(renamed)[0]).toBeGreaterThan(ids[0]!);
  });

  it("is not in a reading, in a refused write, or in a write that changed nothing", async () => {
    expect((await api.get("/api/budget/areas/mt-dmt/sheet")).headers["x-change-ids"]).toBeUndefined();
    const refused = await api.as(VIEWER).post("/api/budget/suppliers", { name: "Acme" });
    expect(refused.status).toBe(403);
    expect(refused.headers["x-change-ids"]).toBeUndefined();
    const invalid = await newLine("");
    expect(invalid.status).toBe(400);
    expect(invalid.headers["x-change-ids"]).toBeUndefined();

    // an order changed by nothing: the transaction ran, but there is nothing to undo
    const [a, b] = [(await newLine("A")).body.id, (await newLine("B")).body.id];
    const order = (await api.post("/api/treasury-budget/orders", { name: "Parts", lineIds: [a, b] })).body;
    const nothing = await api.patch(`/api/treasury-budget/orders/${order.id}`, {});
    expect(nothing.status).toBe(204);
    expect(nothing.headers["x-change-ids"]).toBeUndefined();
  });
});

describe("the writes that cannot be undone", () => {
  it("take no number: a key of a service, a picture, a table made from a CSV", async () => {
    const service = await createUser({ email: "n8n@team.test", role: "viewer" });
    const token = await api.post("/api/tokens", { name: "n8n", userId: service.id });
    expect(token.status).toBe(201);
    expect(token.headers["x-change-ids"]).toBeUndefined();

    const item = (await api.post("/api/inventory/items", { name: "Drill", category: "Asset" })).body;
    const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const picture = await api.put(`/api/inventory/items/${item.id}/image`, { mime: "image/png", full: png, thumb: png });
    expect(picture.status).toBe(204);
    expect(picture.headers["x-change-ids"]).toBeUndefined();

    const imported = await api.post("/api/registry/tables/import", { name: "Candidates", csv: "Name,Score\nAnna,7\nLuca,6\n" });
    expect(imported.status).toBe(201);
    expect(imported.headers["x-change-ids"]).toBeUndefined();

    // the history has them, without a number
    const numbered = (await db.execute(sql`select count(*)::int as n from audit_log where table_name in ('api_token', 'reg_table', 'reg_field', 'reg_record') and change_id is not null`)).rows[0] as { n: number };
    expect(numbered.n).toBe(0);
  });

  it("take no number inside `withoutUndo`, whatever function makes them (the import from NocoDB)", async () => {
    const admin = await createUser(ADMIN);
    const add = (name: string) => runWrite(admin, (tx) => tx.execute(sql`insert into supplier (name) values (${name})`));
    await add("Numbered");
    await withoutUndo(() => add("Imported"));
    const rows = (await db.execute(sql`select after->>'name' as name, change_id from audit_log where table_name = 'supplier' and after->>'name' in ('Numbered', 'Imported')`)).rows as { name: string; change_id: string | null }[];
    expect(Object.fromEntries(rows.map((r) => [r.name, r.change_id !== null]))).toEqual({ Numbered: true, Imported: false });
  });
});
