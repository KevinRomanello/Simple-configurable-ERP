import { describe, expect, it } from "vitest";
import { openRegistry, withDraft } from "./compute";
import { field, record, table, teamRegistry } from "./testing";
import type { RollupFn } from "./types";

// What the registry works out, case by case: summaries of linked records, lookups, the order of fields, views and records, finding a
// table or a field, names of people and files, codes. Written from what the mutation testing found unchecked (docs/collaudo.md).
const { snapshot, f, PEOPLE, CERTS, AREAS } = teamRegistry();

describe("summaries of the linked records (rollup)", () => {
  // Anna (10) has two certificates: 2026-01-10 Medium 1825 days, 2021-03-01 Fire 1825 days; Luca (11) none
  const rollup = (fn: RollupFn, of = f.validity) => field(PEOPLE, `R ${fn}`, "rollup", { linkFieldId: f.certificates.id, fn, fieldId: of.id });
  const rolledUp = (fieldDef: ReturnType<typeof rollup>, personId: number) => {
    const reg = openRegistry({ ...snapshot, fields: [...snapshot.fields, fieldDef] });
    return reg.value(reg.record(personId)!, fieldDef);
  };

  it.each<[RollupFn, typeof f.validity, unknown, unknown]>([
    ["count", f.validity, 2, 0],
    ["countValues", f.certType, 2, 0],
    ["countDistinct", f.validity, 1, 0],
    ["countDistinct", f.certType, 2, 0],
    ["sum", f.validity, 3650, 0],
    ["sumDistinct", f.validity, 1825, 0],
    ["min", f.validity, 1825, null],
    ["max", f.validity, 1825, null],
    ["min", f.certDate, "2021-03-01", null],
    ["max", f.certDate, "2026-01-10", null],
    ["avg", f.validity, 1825, null],
    ["avgDistinct", f.validity, 1825, null],
    ["concat", f.certType, "Medium, Fire", ""],
  ])("%s of %s: Anna %j, Luca %j", (fn, of, anna, luca) => {
    expect(rolledUp(rollup(fn, of), 10)).toEqual(anna);
    expect(rolledUp(rollup(fn, of), 11)).toEqual(luca);
  });

  it("sums without the float errors of JavaScript, and leaves out what is not a number", () => {
    const amount = field(CERTS, "Amount", "number");
    const records = snapshot.records.map((r) => (r.id === 20 ? { ...r, data: { ...r.data, [amount.id]: 0.1 } } : r.id === 21 ? { ...r, data: { ...r.data, [amount.id]: 0.2 } } : r));
    const sum = field(PEOPLE, "Sum", "rollup", { linkFieldId: f.certificates.id, fn: "sum", fieldId: amount.id });
    const reg = openRegistry({ ...snapshot, records, fields: [...snapshot.fields, amount, sum] });
    expect(reg.value(reg.record(10)!, sum)).toBe(0.3);
  });
});

describe("lookups", () => {
  it("the values of the linked records, as the API sends them too", () => {
    const reg = openRegistry(snapshot);
    expect(reg.value(reg.record(10)!, f.areaTag)).toEqual(["SW"]);
    expect(reg.output(reg.record(12)!, f.areaTag)).toEqual(["HW"]);
    expect(reg.value(reg.record(13)!, f.areaTag)).toEqual([]);
    // a link as the API sends it: id and name
    expect(reg.output(reg.record(10)!, f.area)).toEqual([{ id: 1, name: "SW" }]);
  });
});

describe("order and finding", () => {
  const shuffled = openRegistry({
    ...snapshot,
    // the fields of Areas all in the same position: the older (smaller id) comes first
    fields: [...snapshot.fields].reverse().map((x) => (x.tableId === AREAS ? { ...x, position: 5 } : x)),
    views: [...snapshot.views].reverse(),
    records: [...snapshot.records].reverse(),
  });

  it("fields and views by their position (and the older first), records by id", () => {
    expect(shuffled.fieldsOf(AREAS).map((x) => x.id)).toEqual([f.tag.id, f.areaName.id, f.areaPeople.id].sort((a, b) => a - b));
    expect(shuffled.viewsOf(PEOPLE).map((v) => v.id)).toEqual([1, 2, 3]);
    expect(shuffled.recordsOf(PEOPLE).map((r) => r.id)).toEqual([10, 11, 12, 13]);
    expect(shuffled.fieldsOf(999)).toEqual([]);
    expect(shuffled.viewsOf(999)).toEqual([]);
    expect(shuffled.recordsOf(999)).toEqual([]);
  });

  it("finds a table or a field by id, by id written as text, or by its name whatever the case", () => {
    const reg = openRegistry(snapshot);
    expect(reg.findTable(PEOPLE)?.name).toBe("People");
    expect(reg.findTable(String(PEOPLE))?.name).toBe("People");
    expect(reg.findTable("  people ")?.name).toBe("People");
    expect(reg.findTable("nobody")).toBeUndefined();
    expect(reg.findField(PEOPLE, "STATE")?.id).toBe(f.state.id);
    expect(reg.findField(PEOPLE, f.state.id)?.name).toBe("State");
    expect(reg.findField(AREAS, f.state.id)).toBeUndefined();
    // a number that is no id is tried as a name
    const named = openRegistry({ ...snapshot, tables: [...snapshot.tables, table(50, "2026")] });
    expect(named.findTable("2026")?.id).toBe(50);
    expect(named.view(1)?.name).toBe("Current Members");
  });
});

describe("names of records, people and files; codes", () => {
  const creator = field(PEOPLE, "Creator", "creator");
  const modifier = field(PEOPLE, "Modifier", "modifier");
  const owner = field(PEOPLE, "Owner", "user");
  const cv = field(PEOPLE, "CV", "attachment");
  const code = field(PEOPLE, "Code", "qrcode", { fieldId: f.cf.id });
  const extra = field(PEOPLE, "Extra", "json");
  const records = [
    ...snapshot.records.map((r) => (r.id === 10 ? { ...r, updatedBy: 99, data: { ...r.data, [owner.id]: [1, 42], [cv.id]: [7, 8] } } : r)),
    record(14, PEOPLE, {}, { createdBy: null, updatedBy: null }),
  ];
  const reg = openRegistry({
    ...snapshot,
    records,
    fields: [...snapshot.fields, creator, modifier, owner, cv, code, extra],
    files: [{ id: 7, recordId: 10, fieldId: cv.id, name: "cv.pdf", mime: "application/pdf", size: 1234 }],
  });
  const anna = reg.record(10)!;
  const nobody = reg.record(14)!;

  it("who made and changed a record, by name; nobody or a user who is gone is no name", () => {
    expect(reg.value(anna, creator)).toBe("Admin Person");
    expect(reg.value(anna, modifier)).toBeNull(); // user 99 is not there
    expect(reg.value(nobody, creator)).toBeNull();
    expect(reg.value(nobody, modifier)).toBeNull();
  });

  it("people and files by name, and #id for one that is gone", () => {
    expect(reg.value(anna, owner)).toEqual(["Admin Person", "#42"]);
    expect(reg.output(anna, owner)).toEqual([{ id: 1, name: "Admin Person" }, { id: 42, name: "#42" }]);
    expect(reg.value(anna, cv)).toEqual(["cv.pdf", "#8"]);
    expect(reg.output(anna, cv)).toEqual([{ id: 7, name: "cv.pdf", mime: "application/pdf", size: 1234 }]);
    expect(reg.value(nobody, owner)).toEqual([]);
    expect(reg.value(nobody, cv)).toEqual([]);
  });

  it("a code shows the text of its field, or nothing; a JSON never kept is null", () => {
    expect(reg.value(anna, code)).toBe("XXXANNA");
    expect(reg.value(reg.record(11)!, code)).toBeNull();
    expect(reg.value(anna, extra)).toBeNull();
  });

  it("the name of a record is its primary field, or #id", () => {
    expect(reg.display(10)).toBe("Anna Bianchi");
    expect(reg.display(14)).toBe("#14"); // an empty name
    expect(reg.display(999)).toBe("#999");
    const noPrimary = openRegistry({ ...snapshot, tables: snapshot.tables.map((t) => (t.id === CERTS ? { ...t, primaryFieldId: null } : t)) });
    expect(noPrimary.display(20)).toBe("#20");
  });

  it("a button opens the address of its formula, and has no value without one; a formula never reads another table", () => {
    const go = field(PEOPLE, "Go", "button", { url: `"https://x.test/" & {#${f.name.id}}` });
    const none = field(PEOPLE, "None", "button", {});
    const away = field(PEOPLE, "Away", "formula", { expression: `{#${f.tag.id}}` });
    const r = openRegistry({ ...snapshot, fields: [...snapshot.fields, go, none, away] });
    expect(r.value(r.record(10)!, go)).toBe("https://x.test/Anna");
    expect(r.value(r.record(10)!, none)).toBeNull();
    expect(r.value(r.record(10)!, away)).toBeNull();
  });
});

describe("a record being written (the draft)", () => {
  it("its links replace the ones it had, on whichever side they are kept", () => {
    const anna = snapshot.records.find((r) => r.id === 10)!;
    // Anna moves to HW: her link on People's side changes, the other people keep theirs
    const draft = openRegistry(withDraft(snapshot, anna, { [f.area.id]: [2] }));
    expect(draft.linkedIds(draft.record(10)!, f.area)).toEqual([2]);
    expect(draft.linkedIds(draft.record(11)!, f.area)).toEqual([1]);
    // from the other side: the certificates of Anna, written from her record (the links are kept on the certificates' side)
    const fewer = openRegistry(withDraft(snapshot, anna, { [f.certificates.id]: [21] }));
    expect(fewer.linkedIds(fewer.record(10)!, f.certificates)).toEqual([21]);
    expect(fewer.linkedIds(fewer.record(20)!, f.member)).toEqual([]);
    // a new record (id -1) linked to an area
    const fresh = record(-1, PEOPLE, {});
    const added = openRegistry(withDraft({ ...snapshot, records: [...snapshot.records, fresh] }, fresh, { [f.area.id]: [1] }));
    expect(added.linkedIds(added.record(-1)!, f.area)).toEqual([1]);
    expect(added.linkedIds(added.record(1)!, f.areaPeople)).toEqual([-1, 10, 11]);
  });
});
