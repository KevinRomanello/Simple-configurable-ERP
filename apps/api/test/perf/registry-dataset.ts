import { ownerDb } from "../../src/db/owner";
import { regLink, regRecord } from "../../src/db/schema/registry";

// A registry shaped like the team's (Areas, Projects, People with about seventy fields: links, a lookup, a formula, a rollup, access rules
// by group, by record and on one's own record, a public form with a cascade and a check), with made-up people, for the benchmark.
// The tables, fields, views and rules go through the API (as a person makes them); the records are written straight into the tables.

type Send = (method: "POST" | "PATCH" | "PUT", url: string, payload: object) => Promise<any>;

const STATES = ["Waiting", "In trial", "Active Member", "Intern", "Reachable", "Alumno", "Rejected"];
const ROLES = ["CT", "TL", "PM", "HR", "TR"];
/** The free fields of People (documents, addresses, sizes…): text, as most of the team's are. */
const INFO_FIELDS = 55;
/** When the records were made: fixed, so that two runs give the same answers (the database would put the real time). */
const MADE = new Date("2026-11-20T10:00:00Z");
const chunks = <T>(rows: T[], size: number) => Array.from({ length: Math.ceil(rows.length / size) }, (_, i) => rows.slice(i * size, (i + 1) * size));

export interface RegistryBench {
  /** The email of a person who is an active member: the member who reads People through the rules. */
  memberEmail: string;
  /** A person to read and change. */
  personId: number;
  /** A CSV of every person (Name, Surname, Email): an import that finds them all. */
  csv: string;
  areaIds: number[];
  projectIds: { id: number; area: number }[];
}

export async function buildRegistry(people: number, send: Send): Promise<RegistryBench> {
  const field = (table: string, body: object) => send("POST", `/api/registry/tables/${table}/fields`, body);
  const areas = await send("POST", "/api/registry/tables", { name: "Areas", section: "Bench" });
  const projects = await send("POST", "/api/registry/tables", { name: "Projects", section: "Bench" });
  const projectArea = await field("Projects", { name: "Area", type: "link", options: { tableId: "Areas", multiple: false }, inverseName: "Projects" });
  await send("POST", "/api/registry/tables", { name: "People", section: "Bench" });
  const surname = await field("People", { name: "Surname", type: "text", options: { transform: "title" } });
  const email = await field("People", { name: "Email", type: "email", unique: true });
  const state = await field("People", { name: "State", type: "select", options: { choices: STATES.map((name) => ({ name })) } });
  const roles = await field("People", { name: "Roles", type: "multiselect", options: { choices: ROLES.map((name) => ({ name })) } });
  const area = await field("People", { name: "Area", type: "link", options: { tableId: "Areas", multiple: false }, inverseName: "Members" });
  const personProjects = await field("People", { name: "Projects", type: "link", options: { tableId: "Projects", multiple: true }, inverseName: "People" });
  await field("People", { name: "Area Name", type: "lookup", options: { linkFieldId: "Area", fieldId: "Name" } });
  const full = await field("People", { name: "Full Name", type: "formula", options: { expression: 'CONCAT({Name}, " ", {Surname})' } });
  await field("People", { name: "Projects Count", type: "rollup", options: { linkFieldId: "Projects", fn: "count" } });
  const entry = await field("People", { name: "Entry Date", type: "date" });
  const score = await field("People", { name: "Score", type: "number" });
  const info: { id: number }[] = [];
  for (let i = 1; i <= INFO_FIELDS; i++) info.push(await field("People", { name: `Info ${i}`, type: "text" }));
  const table = await send("PATCH", "/api/registry/tables/People", { primaryFieldId: full.id });
  const name = table.fields.find((f: { name: string }) => f.name === "Name");

  // the people table and its groups, and rules of every kind: what makes a member's reading the slow one
  await send("PUT", "/api/registry/settings", { peopleTableId: table.id, emailFieldId: email.id });
  const members = await send("POST", "/api/registry/tables/People/views", { name: "Members", type: "grid", config: { group: true, filter: { join: "and", items: [{ field: "State", op: "anyOf", value: ["In trial", "Active Member"] }] } } });
  await send("PATCH", "/api/registry/tables/People", {
    access: [
      { who: { kind: "group", groupId: members.id }, level: "read", hidden: info.slice(0, 10).map((f) => f.id) },
      { who: { kind: "group", groupId: members.id }, level: "edit", where: { join: "and", items: [{ field: "State", op: "eq", value: "In trial" }] }, readOnly: ["Name", "Email"] },
      { who: { kind: "self" }, level: "edit", readOnly: ["State"] },
    ],
  });
  await send("POST", "/api/registry/tables/People/views", {
    name: "Join", type: "form", slug: "join",
    config: { form: { access: { kind: "public" }, mode: "create", fields: [{ fieldId: "Name", required: true }, { fieldId: "Surname" }, { fieldId: "Email", required: true }, { fieldId: "Area" }, { fieldId: "Projects", choicesFrom: { fieldId: "Area", matchFieldId: projectArea.id } }], set: [{ fieldId: "State", value: "Waiting" }], checks: [{ formula: "LEN({Name}) > 1", message: "Write the whole name" }] } },
  });

  // the records, the same every time
  const insert = async (tableId: number, rows: Record<string, unknown>[]) => {
    const ids: number[] = [];
    for (const part of chunks(rows, 500)) ids.push(...(await ownerDb.insert(regRecord).values(part.map((data) => ({ tableId, data, createdAt: MADE, updatedAt: MADE }))).returning({ id: regRecord.id })).map((r) => r.id));
    return ids;
  };
  const areaIds = await insert(areas.id, Array.from({ length: 10 }, (_, i) => ({ [areas.fields[0].id]: `Area ${i + 1}` })));
  const projectIds = await insert(projects.id, Array.from({ length: 50 }, (_, i) => ({ [projects.fields[0].id]: `Project ${i + 1}` })));
  const projectOf = projectIds.map((id, i) => ({ id, area: areaIds[i % areaIds.length]! }));
  const personData = (i: number) => ({
    [name.id]: `Name${i}`,
    [surname.id]: `Surname${i}`,
    [email.id]: `person${i}@team.test`,
    [state.id]: STATES[i % STATES.length],
    [roles.id]: [ROLES[i % ROLES.length], ...(i % 7 === 0 ? [ROLES[(i + 1) % ROLES.length]] : [])],
    [entry.id]: `20${20 + (i % 7)}-${String((i % 12) + 1).padStart(2, "0")}-${String((i % 28) + 1).padStart(2, "0")}`,
    [score.id]: (i * 37) % 100,
    ...Object.fromEntries(info.map((f, k) => [f.id, `Value ${k + 1} of person ${i}`])),
  });
  const personIds = await insert(table.id, Array.from({ length: people }, (_, i) => personData(i)));
  const links = [
    ...projectOf.map((p) => ({ fieldId: projectArea.id, recordId: p.id, targetId: p.area, position: 0 })),
    ...personIds.map((id, i) => ({ fieldId: area.id, recordId: id, targetId: areaIds[i % areaIds.length]!, position: 0 })),
    ...personIds.flatMap((id, i) => [0, 1].map((k) => ({ fieldId: personProjects.id, recordId: id, targetId: projectIds[(i + k * 13) % projectIds.length]!, position: k }))),
  ];
  for (const part of chunks(links, 1000)) await ownerDb.insert(regLink).values(part);

  // person 2 is "Active Member" (STATES[2]): a member of the group "Members"
  const csv = ["Name,Surname,Email", ...personIds.map((_, i) => `Name${i},Surname${i},person${i}@team.test`)].join("\n");
  return { memberEmail: "person2@team.test", personId: personIds[2]!, csv, areaIds, projectIds: projectOf };
}
