import { describe, expect, it } from "vitest";
import { openRegistry } from "./compute";
import { aggregate, groupLevels, recordColor, runQuery, type AggregateFn } from "./query";
import { teamRegistry } from "./testing";

// Listing records, case by case: every summary, sorting (the empty ones last, choices in their order), the search, groups with their
// summaries, pages, the colour of a record. Written from what the mutation testing found unchecked (docs/collaudo.md).
const { snapshot, f, PEOPLE } = teamRegistry();
// determination: Anna 8, Luca 6, Sara 10, Marco nothing
const reg = openRegistry({ ...snapshot, records: snapshot.records.map((r) => (r.id === 12 ? { ...r, data: { ...r.data, [f.determination.id]: 10 } } : r)) });
const people = reg.recordsOf(PEOPLE);
const env = { today: snapshot.today, peopleTableId: PEOPLE, me: { email: null, personId: null } };
const ids = (input: Parameters<typeof runQuery>[2]) => runQuery(reg, people, input, env).records.map((r) => r.id);

describe("the summaries of a field", () => {
  it.each<[AggregateFn, unknown]>([
    ["count", 3], ["empty", 1], ["percentFilled", 75], ["percentEmpty", 25], ["unique", 3], ["percentUnique", 75],
    ["sum", 24], ["avg", 8], ["median", 8], ["range", 4], ["min", 6], ["max", 10],
  ])("%s of the determination is %j", (fn, value) => expect(aggregate(reg, people, f.determination, fn)).toBe(value));

  it("the standard deviation of the population, a median of an even count, and nothing to sum", () => {
    expect(aggregate(reg, people, f.determination, "stddev")).toBeCloseTo(Math.sqrt(8 / 3), 9);
    expect(aggregate(reg, people.slice(0, 2), f.determination, "median")).toBe(7);
    expect(aggregate(reg, people.slice(3), f.determination, "avg")).toBeNull();
    expect(aggregate(reg, people.slice(3), f.determination, "median")).toBeNull();
    expect(aggregate(reg, people.slice(3), f.determination, "range")).toBeNull();
    expect(aggregate(reg, people.slice(3), f.determination, "stddev")).toBeNull();
    expect(aggregate(reg, [], f.determination, "percentFilled")).toBeNull();
  });

  it("ticks, and the first and last of texts", () => {
    expect(aggregate(reg, people, f.privacy, "checked")).toBe(1);
    expect(aggregate(reg, people, f.privacy, "unchecked")).toBe(3);
    expect(aggregate(reg, people, f.privacy, "percentChecked")).toBe(25);
    expect(aggregate(reg, people, f.privacy, "count")).toBe(1); // false is not a value
    expect(aggregate(reg, people, f.name, "min")).toBe("Anna");
    expect(aggregate(reg, people, f.name, "max")).toBe("Sara");
    expect(aggregate(reg, people.slice(3), f.cf, "min")).toBeNull();
    expect(aggregate(reg, people.slice(3), f.cf, "max")).toBeNull();
  });
});

describe("sorting", () => {
  it.each<[string, Parameters<typeof runQuery>[2], number[]]>([
    ["by a choice, in the order of the choices", { sorts: [{ field: f.state.id, dir: "asc" }] }, [13, 11, 10, 12]],
    ["by a choice, the other way", { sorts: [{ field: f.state.id, dir: "desc" }] }, [12, 10, 11, 13]],
    ["by a number, the empty one last", { sorts: [{ field: f.determination.id, dir: "asc" }] }, [11, 10, 12, 13]],
    ["by a number down, the empty one still last", { sorts: [{ field: f.determination.id, dir: "desc" }] }, [12, 10, 11, 13]],
    ["by a text", { sorts: [{ field: f.name.id, dir: "asc" }] }, [10, 11, 13, 12]],
    ["by a tick (not ticked first), then by id", { sorts: [{ field: f.privacy.id, dir: "asc" }] }, [11, 12, 13, 10]],
    ["by a field that is gone: by id", { sorts: [{ field: 99_999, dir: "desc" }] }, [10, 11, 12, 13]],
    ["by two fields", { sorts: [{ field: f.area.id, dir: "desc" }, { field: f.name.id, dir: "desc" }] }, [11, 10, 12, 13]],
  ])("%s", (_name, input, expected) => expect(ids(input)).toEqual(expected));
});

describe("search, pages", () => {
  it("every word must be found in one of the fields searched, links by name", () => {
    expect(ids({ search: "anna ACTIVE", searchFields: [f.name, f.state] })).toEqual([10]);
    expect(ids({ search: "sw", searchFields: [f.area] })).toEqual([10, 11]);
    expect(ids({ search: "   ", searchFields: [f.name] })).toEqual([10, 11, 12, 13]);
    expect(ids({ search: "anna", searchFields: [] })).toEqual([]);
  });

  it("a page of the records, and how many there are in all", () => {
    const page = runQuery(reg, people, { offset: 1, limit: 2 }, env);
    expect(page.records.map((r) => r.id)).toEqual([11, 12]);
    expect(page.total).toBe(4);
    expect(runQuery(reg, people, { offset: -5, limit: 1 }, env).records.map((r) => r.id)).toEqual([10]);
  });
});

describe("groups", () => {
  it("by a link: the groups in order, the empty one last, with their summaries", () => {
    const result = runQuery(reg, people, { groupBy: [f.area.id], aggregates: [{ field: f.determination.id, fn: "sum" }] }, env);
    expect(result.groups).toEqual([
      { key: "HW", keys: ["HW"], count: 1, aggregates: [{ field: f.determination.id, fn: "sum", value: 10 }] },
      { key: "SW", keys: ["SW"], count: 2, aggregates: [{ field: f.determination.id, fn: "sum", value: 14 }] },
      { key: "", keys: [""], count: 1, aggregates: [{ field: f.determination.id, fn: "sum", value: 0 }] },
    ]);
    expect(result.aggregates).toEqual([{ field: f.determination.id, fn: "sum", value: 24 }]);
  });

  it("by a tick, and on two levels", () => {
    expect(runQuery(reg, people, { groupBy: [f.privacy.id] }, env).groups?.map((g) => [g.key, g.count])).toEqual([["false", 3], ["true", 1]]);
    expect(runQuery(reg, people, { groupBy: [f.area.id, f.state.id] }, env).groups?.map((g) => g.keys)).toEqual([["HW", "Alumno"], ["SW", "In trial"], ["SW", "Active Member"], ["", "Waiting"]]);
    expect(runQuery(reg, people, {}, env).groups).toBeUndefined();
    expect(runQuery(reg, people, {}, env).aggregates).toBeUndefined();
  });

  it("the levels of a view's grouping", () => {
    expect(groupLevels(undefined)).toEqual([]);
    expect(groupLevels(3)).toEqual([3]);
    expect(groupLevels([1, 2])).toEqual([1, 2]);
  });
});

describe("the colour of a record", () => {
  const colored = openRegistry({ ...snapshot, fields: snapshot.fields.map((x) => (x.id === f.state.id ? { ...x, options: { choices: [{ name: "Active Member", color: "#00FF00" }, { name: "In trial" }] } } : x)) });
  const rule = { color: "#FF0000", filter: { join: "and" as const, items: [{ field: f.name.id, op: "eq" as const, value: "Luca" }] } };
  it("the colour of its choice, else of the first rule it matches, else none", () => {
    expect(recordColor(colored, colored.record(10)!, { colorBy: f.state.id, colors: [rule] }, env)).toBe("#00FF00");
    expect(recordColor(colored, colored.record(11)!, { colorBy: f.state.id, colors: [rule] }, env)).toBe("#FF0000");
    expect(recordColor(colored, colored.record(12)!, { colorBy: f.state.id, colors: [rule] }, env)).toBeNull();
    expect(recordColor(colored, colored.record(10)!, { colorBy: f.name.id }, env)).toBeNull(); // not a choice field
  });
});
