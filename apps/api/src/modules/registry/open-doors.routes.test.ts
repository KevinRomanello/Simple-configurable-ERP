import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ADMIN, createUser, resetData, testApp } from "../../../test/helpers";
import { db } from "../../db/client";

// The entrances of the registry that anybody can reach without signing in: the public forms (candidates), the shared views (the
// website) and the services with a token (/ext/). Hostile answers must stay plain values or be refused with a sentence, never a 500,
// never a write beyond the form's own fields (docs/sicurezza.md, S30–S36).

const api = testApp();
afterAll(() => api.close());
beforeEach(async () => {
  await resetData();
  await createUser(ADMIN);
});

const ok = <T = any>(reply: { status: number; body: any }, status = 200): T => {
  if (reply.status !== status) throw new Error(`Expected ${status}, got ${reply.status}: ${JSON.stringify(reply.body)}`);
  return reply.body as T;
};

const HOSTILE = [
  "'; drop table reg_record; --",
  "' OR '1'='1",
  "x' UNION SELECT email FROM app_user --",
  "<script>alert(1)</script>",
  "{{constructor.constructor('return process')()}}",
  "../../../etc/passwd",
  "‮evil",
];

/** A table with a public form, a shared view and the fields a form asks. */
async function openDoors() {
  ok(await api.post("/api/registry/tables", { name: "Areas" }), 201);
  ok(await api.post("/api/registry/tables/Areas/records", [{ fields: { Name: "One" } }]), 201);
  ok(await api.post("/api/registry/tables", { name: "People" }), 201);
  const field = async (body: object) => ok(await api.post("/api/registry/tables/People/fields", body), 201);
  await field({ name: "Email", type: "email", unique: true });
  await field({ name: "Count", type: "number" });
  await field({ name: "Secret", type: "text" });
  await field({ name: "Area", type: "link", options: { tableId: "Areas", multiple: false } });
  ok(await api.post("/api/registry/tables/People/views", {
    name: "Apply", type: "form", slug: "apply",
    config: { form: { access: { kind: "public" }, mode: "create", fields: [{ fieldId: "Name", required: true }, { fieldId: "Email" }, { fieldId: "Count" }, { fieldId: "Area" }] } },
  }), 201);
  ok(await api.post("/api/registry/tables/People/views", { name: "Website", type: "grid", slug: "site", config: { shared: true, hidden: ["Secret"], sharedPassword: "right horse battery" } }), 201);
}

const records = async () => (await db.execute(sql`select data from reg_record r join reg_table t on t.id = r.table_id where t.name = 'People'`)).rows as { data: Record<string, unknown> }[];
const tablesLeft = async () => Number((await db.execute(sql`select count(*)::int as n from information_schema.tables where table_schema = 'public' and table_name in ('reg_record','reg_table','reg_field','app_user','audit_log')`)).rows[0]!.n);

describe("a public form, attacked", () => {
  it("keeps hostile text as plain text, and writes only the form's own fields", async () => {
    await openDoors();
    const nobody = api.anonymous();
    for (const [i, text] of HOSTILE.entries()) {
      ok(await nobody.post("/api/registry/public/forms/apply", { answers: { Name: text, Email: `a${i}@x.test`, Secret: "written by an outsider", id: 1, tableId: 999 } }));
    }
    const saved = await records();
    expect(saved).toHaveLength(HOSTILE.length);
    const people = ok(await api.get("/api/registry/tables/People/records?limit=100")).records;
    expect(people.map((r: any) => r.fields.Name).sort()).toEqual([...HOSTILE].sort());
    expect(people.every((r: any) => r.fields.Secret === null || r.fields.Secret === undefined)).toBe(true);
    expect(await tablesLeft()).toBe(5);
  });

  it("refuses wrong shapes and values with a sentence, never with a 500", async () => {
    await openDoors();
    const nobody = api.anonymous();
    const send = (body: unknown) => nobody.post("/api/registry/public/forms/apply", body);
    const answers = [
      await send({ answers: { Name: "A", Count: "12; drop table reg_record" } }),
      await send({ answers: { Name: "A", Count: { $gt: 1 } } }),
      await send({ answers: { Name: ["A", "B"] } }),
      await send({ answers: { Name: { toString: "x" } } }),
      await send({ answers: { Name: "A", Area: [-1] } }),
      await send({ answers: { Name: "A", Area: ["1; drop table reg_link"] } }),
      await send({ answers: { Name: "A", Area: [2_147_483_647_000] } }),
      await send({ answers: { Name: "A", Email: "not an email" } }),
      await send({ answers: { Name: "x".repeat(200_000) } }),
      await send({ answers: "everything" }),
      await send({ answers: null }),
      await send({ answers: { Name: "A" }, recordId: 1 }),
      await send({ answers: { Name: "A" }, token: "1.1.2999-01-01.forged" }),
      await send({ answers: { Name: "A" }, files: { "1": [{ name: "../x.pdf", mime: "application/pdf", data: "%%%not base64" }] } }),
      await send({ answers: JSON.parse('{"Name":"A","__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}}}') }),
      await nobody.post(`/api/registry/public/forms/${encodeURIComponent("apply'; --")}`, { answers: { Name: "A" } }),
      await nobody.get(`/api/registry/public/forms/${encodeURIComponent("../../tables")}`),
    ];
    expect(answers.filter((a) => a.status >= 500).map((a) => a.body)).toEqual([]);
    expect(answers.filter((a) => a.status < 300).length).toBeLessThanOrEqual(2); // at most the two that carry harmless extras
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    // a body that is not JSON at all
    const raw = await api.app.inject({ method: "POST", url: "/api/registry/public/forms/apply", headers: { "content-type": "application/json" }, payload: "{not json" });
    expect(raw.statusCode).toBe(400);
    expect(await tablesLeft()).toBe(5);
  });
});

describe("a shared view and the token entrance, attacked", () => {
  it("a shared view answers only with the right password, and hostile queries are refused, never with a 500", async () => {
    await openDoors();
    const nobody = api.anonymous();
    expect((await nobody.get("/api/registry/public/views/site")).status).toBe(401);
    expect((await nobody.get("/api/registry/public/views/site", { "x-view-password": "' or '1'='1" })).status).toBe(401);
    const page = ok(await nobody.get("/api/registry/public/views/site", { "x-view-password": "right horse battery" }));
    expect(JSON.stringify(page)).not.toContain("Secret");
    const quote = encodeURIComponent("' or 1=1 --");
    const answers = [
      await nobody.get(`/api/registry/public/views/site?sort=${quote}`, { "x-view-password": "right horse battery" }),
      await nobody.get(`/api/registry/public/views/site?where=${encodeURIComponent("(Secret,eq,x)")}`, { "x-view-password": "right horse battery" }),
      await nobody.get(`/api/registry/public/views/site?limit=${quote}&offset=-1`, { "x-view-password": "right horse battery" }),
      await nobody.get(`/api/registry/public/views/${quote}`),
    ];
    expect(answers.filter((a) => a.status >= 500)).toEqual([]);
    // what is in the address is ignored: the view shows what its maker chose, so a hidden field cannot be guessed by filtering on it
    expect(answers[1]!.body).toEqual(page);
  });

  it("a forged or malformed token is nobody, never a 500", async () => {
    await openDoors();
    const nobody = api.anonymous();
    for (const value of ["Bearer", "Bearer ", "Bearer erp_", "Bearer erp_' or 1=1 --", `Bearer erp_${"a".repeat(10_000)}`, "Bearer erp_\u0000\u0001", "Basic YWRtaW46YWRtaW4=", "bearer ERP_X"]) {
      const reply = await nobody.get("/api/registry/tables/People/records", { authorization: value });
      expect([400, 401], value.slice(0, 30)).toContain(reply.status);
    }
  });
});

describe("the limit of what is sent to public forms", () => {
  it("stops an address that sends too many answers, apart from the rest of the API", async () => {
    const limited = testApp({ rateLimits: { api: 100, signIn: 10, publicForms: 3 } });
    const post = (ip: string) => limited.app.inject({ method: "POST", url: "/api/registry/public/forms/nope", remoteAddress: ip, payload: { answers: {} } }).then((r) => r.statusCode);
    const statuses = [await post("10.0.0.9"), await post("10.0.0.9"), await post("10.0.0.9"), await post("10.0.0.9")];
    expect(statuses.slice(0, 3).every((s) => s !== 429)).toBe(true);
    expect(statuses[3]).toBe(429);
    // another address, and reading the form, are not affected
    expect(await post("10.0.0.10")).not.toBe(429);
    expect((await limited.app.inject({ method: "GET", url: "/api/registry/public/forms/nope", remoteAddress: "10.0.0.9" })).statusCode).not.toBe(429);
    await limited.app.close();
  });
});
