import { describe, expect, it } from "vitest";
import { openRegistry } from "./compute";
import { dropFields, filterFields, matches, periodOf, resolveDay, type FilterEnv } from "./filter";
import { teamRegistry } from "./testing";
import type { Condition, Filter } from "./types";

// Every operator of the filters, case by case: what views show and what access rules reach (docs/anagrafiche.md, §6). Written from
// what the mutation testing found unchecked (docs/collaudo.md, «Quanto sono buone le prove»).

const TODAY = "2026-11-21"; // a Saturday
const { snapshot, f, PEOPLE, CERTS } = teamRegistry();
// entry dates, to filter on days
const ENTRY: Record<number, string> = { 10: "2026-11-20", 11: "2026-10-01", 12: "2025-06-15" };
const reg = openRegistry({ ...snapshot, records: snapshot.records.map((r) => (ENTRY[r.id] ? { ...r, data: { ...r.data, [f.entry.id]: ENTRY[r.id] } } : r)) });
const env: FilterEnv = { today: TODAY, peopleTableId: PEOPLE, me: { email: null, personId: null } };

/** The people (10 Anna, 11 Luca, 12 Sara, 13 Marco) a filter keeps. */
const people = (filter: Filter, e: FilterEnv = env) => reg.recordsOf(PEOPLE).filter((r) => matches(reg, r, filter, e)).map((r) => r.id);
const one = (condition: Condition) => people({ join: "and", items: [condition] });

describe("a day written as today ± something", () => {
  it.each([
    ["today", "2026-11-21"],
    [" TODAY ", "2026-11-21"],
    ["today-7", "2026-11-14"],
    ["today + 30", "2026-12-21"],
    ["today+2w", "2026-12-05"],
    ["today-1m", "2026-10-21"],
    ["today+1y", "2027-11-21"],
    ["today-3D", "2026-11-18"],
    ["tomorrow", "tomorrow"],
    ["2026-01-01", "2026-01-01"],
  ])("%s is %s", (written, day) => expect(resolveDay(written, TODAY)).toBe(day));

  it("leaves anything that is not text as it is", () => expect(resolveDay(7, TODAY)).toBe(7));
});

describe("the periods of within", () => {
  it.each([
    ["pastWeek", ["2026-11-14", "2026-11-21"]],
    ["pastMonth", ["2026-10-21", "2026-11-21"]],
    ["pastYear", ["2025-11-21", "2026-11-21"]],
    ["nextWeek", ["2026-11-21", "2026-11-28"]],
    ["nextMonth", ["2026-11-21", "2026-12-21"]],
    ["nextYear", ["2026-11-21", "2027-11-21"]],
    [["pastNumberOfDays", 3], ["2026-11-18", "2026-11-21"]],
    [["pastNumberOfDays", 0], ["2026-11-21", "2026-11-21"]],
    [["nextNumberOfDays", 10], ["2026-11-21", "2026-12-01"]],
    ["thisCalendarWeek", ["2026-11-16", "2026-11-22"]], // Monday to Sunday
    ["lastCalendarWeek", ["2026-11-09", "2026-11-15"]],
    ["nextCalendarWeek", ["2026-11-23", "2026-11-29"]],
    ["thisCalendarMonth", ["2026-11-01", "2026-11-30"]],
    ["lastCalendarMonth", ["2026-10-01", "2026-10-31"]],
    ["nextCalendarMonth", ["2026-12-01", "2026-12-31"]],
    ["thisCalendarYear", ["2026-01-01", "2026-12-31"]],
    ["lastCalendarYear", ["2025-01-01", "2025-12-31"]],
    ["nextCalendarYear", ["2027-01-01", "2027-12-31"]],
    [["dateRange", "2026-01-01", "today"], ["2026-01-01", "2026-11-21"]],
  ])("%j is %j", (period, range) => expect(periodOf(period, TODAY)).toEqual(range));

  it.each([[["pastNumberOfDays", -1]], [["pastNumberOfDays", 1.5]], [["nextNumberOfDays", "x"]], [["dateRange", "x", "today"]], [["dateRange", "2026-01-01", "2026-1-2"]], ["someday"]])(
    "%j is no period",
    (period) => expect(periodOf(period, TODAY)).toBeNull(),
  );
});

describe("the operators, on the four people", () => {
  it.each<[string, Condition, number[]]>([
    // text: no matter the case
    ["eq", { field: f.name.id, op: "eq", value: "anna" }, [10]],
    ["neq", { field: f.name.id, op: "neq", value: "Anna" }, [11, 12, 13]],
    ["contains", { field: f.name.id, op: "contains", value: "AR" }, [12, 13]],
    ["notContains", { field: f.name.id, op: "notContains", value: "ar" }, [10, 11]],
    ["startsWith", { field: f.name.id, op: "startsWith", value: "ma" }, [13]],
    ["endsWith", { field: f.name.id, op: "endsWith", value: "A" }, [10, 11, 12]],
    ["empty text", { field: f.name.id, op: "empty" }, []],
    ["notEmpty text", { field: f.name.id, op: "notEmpty" }, [10, 11, 12, 13]],
    ["empty surname", { field: f.surname.id, op: "empty" }, []],
    // a choice
    ["eq a choice", { field: f.state.id, op: "eq", value: "active member" }, [10]],
    ["anyOf", { field: f.state.id, op: "anyOf", value: ["In trial", "waiting"] }, [11, 13]],
    ["noneOf", { field: f.state.id, op: "noneOf", value: ["In trial", "waiting"] }, [10, 12]],
    ["anyOf, written with commas", { field: f.state.id, op: "anyOf", value: "Alumno, Waiting" }, [12, 13]],
    // several choices
    ["allOf", { field: f.roles.id, op: "allOf", value: ["CT"] }, [10]],
    ["allOf two", { field: f.roles.id, op: "allOf", value: ["CT", "HR"] }, []],
    ["notAllOf", { field: f.roles.id, op: "notAllOf", value: ["CT"] }, [11, 12, 13]],
    ["noneOf several", { field: f.roles.id, op: "noneOf", value: ["CT", "HR"] }, [11, 13]],
    ["empty several", { field: f.roles.id, op: "empty" }, [11, 13]],
    ["notEmpty several", { field: f.roles.id, op: "notEmpty" }, [10, 12]],
    // numbers, also written as text, also with a decimal comma
    ["gt", { field: f.determination.id, op: "gt", value: 6 }, [10]],
    ["gte", { field: f.determination.id, op: "gte", value: 6 }, [10, 11]],
    ["lt", { field: f.determination.id, op: "lt", value: 7 }, [11]],
    ["lte as text", { field: f.determination.id, op: "lte", value: "8" }, [10, 11]],
    ["eq as text", { field: f.determination.id, op: "eq", value: "6" }, [11]],
    ["gt with a decimal comma", { field: f.determination.id, op: "gt", value: "6,5" }, [10]],
    ["a number never matches an empty value", { field: f.determination.id, op: "lt", value: 100 }, [10, 11]],
    // a tick
    ["checked", { field: f.privacy.id, op: "checked" }, [10]],
    ["notChecked", { field: f.privacy.id, op: "notChecked" }, [11, 12, 13]],
    ["empty tick", { field: f.privacy.id, op: "empty" }, [11, 12, 13]],
    ["notEmpty tick", { field: f.privacy.id, op: "notEmpty" }, [10]],
    ["eq a tick", { field: f.privacy.id, op: "eq", value: "true" }, [10]],
    // days
    ["within the past 7 days", { field: f.entry.id, op: "within", value: ["pastNumberOfDays", 7] }, [10]],
    ["within the past year", { field: f.entry.id, op: "within", value: "pastYear" }, [10, 11]],
    ["within a period that is not known", { field: f.entry.id, op: "within", value: "someday" }, []],
    ["lt a day", { field: f.entry.id, op: "lt", value: "2026-01-01" }, [12]],
    ["gte today-60", { field: f.entry.id, op: "gte", value: "today-60" }, [10, 11]],
    ["eq a day", { field: f.entry.id, op: "eq", value: "2026-11-20" }, [10]],
    ["eq a day and a time on that day", { field: f.entry.id, op: "eq", value: "2026-11-20T09:00" }, []],
    // a link: by the name of the record or by its id
    ["a link by name", { field: f.area.id, op: "eq", value: "SW" }, [10, 11]],
    ["a link by id", { field: f.area.id, op: "eq", value: 2 }, [12]],
    ["a link by id written as text", { field: f.area.id, op: "eq", value: "2" }, [12]],
    ["a link neq", { field: f.area.id, op: "neq", value: "SW" }, [12, 13]],
    ["a link contains", { field: f.area.id, op: "contains", value: "w" }, [10, 11, 12]],
    ["a link notContains", { field: f.area.id, op: "notContains", value: "s" }, [12, 13]],
    ["a link anyOf", { field: f.area.id, op: "anyOf", value: ["SW", "HW"] }, [10, 11, 12]],
    ["a link allOf", { field: f.area.id, op: "allOf", value: ["SW", "HW"] }, []],
    ["a link notAllOf", { field: f.area.id, op: "notAllOf", value: ["SW", "HW"] }, [10, 11, 12, 13]],
    ["a link noneOf", { field: f.area.id, op: "noneOf", value: ["HW"] }, [10, 11, 13]],
    ["an empty link", { field: f.area.id, op: "empty" }, [13]],
    ["a link with an operator it has not", { field: f.area.id, op: "gt", value: 1 }, []],
  ])("%s", (_name, condition, ids) => expect(one(condition)).toEqual(ids));
});

describe("@me", () => {
  it("a link to the people is the person looking; nobody signed in matches nothing", () => {
    const certs = (personId: number | null) =>
      reg.recordsOf(CERTS).filter((r) => matches(reg, r, { join: "and", items: [{ field: f.member.id, op: "eq", value: "@me" }] }, { ...env, me: { email: null, personId } })).map((r) => r.id);
    expect(certs(10)).toEqual([20, 21]);
    expect(certs(11)).toEqual([]);
    expect(certs(null)).toEqual([]);
  });

  it("a text or an email is the email of the person looking", () => {
    const mine = { join: "and" as const, items: [{ field: f.uniEmail.id, op: "eq" as const, value: "@me" }] };
    expect(people(mine, { ...env, me: { email: "luca.verdi@uni.test", personId: null } })).toEqual([11]);
    expect(people(mine)).toEqual([]);
  });
});

describe("groups of conditions", () => {
  const sw = { field: f.area.id, op: "eq" as const, value: "SW" };
  const ct = { field: f.roles.id, op: "anyOf" as const, value: ["CT"] };

  it("AND, OR, NOT and groups inside groups", () => {
    expect(people({ join: "and", items: [sw, ct] })).toEqual([10]);
    expect(people({ join: "or", items: [sw, ct] })).toEqual([10, 11]);
    expect(people({ join: "and", not: true, items: [sw] })).toEqual([12, 13]);
    expect(people({ join: "or", items: [{ join: "and", items: [sw, ct] }, { field: f.name.id, op: "eq", value: "Marco" }] })).toEqual([10, 13]);
  });

  it("an empty filter keeps everything; a condition on a field of another table is left out", () => {
    expect(people({ join: "and", items: [] })).toEqual([10, 11, 12, 13]);
    expect(people({ join: "and", items: [{ field: f.certDate.id, op: "empty" }, sw] })).toEqual([10, 11]);
    expect(people({ join: "and", items: [{ field: 99_999, op: "empty" }] })).toEqual([10, 11, 12, 13]);
  });

  it("the fields a filter speaks of, and the filter without a field that was deleted", () => {
    const filter: Filter = { join: "or", not: true, items: [sw, { join: "and", items: [ct, { field: f.name.id, op: "notEmpty" }] }] };
    expect(filterFields(filter)).toEqual([f.area.id, f.roles.id, f.name.id]);
    expect(filterFields(undefined)).toEqual([]);
    expect(dropFields(filter, [f.roles.id])).toEqual({ join: "or", not: true, items: [sw, { join: "and", items: [{ field: f.name.id, op: "notEmpty" }] }] });
    expect(dropFields({ join: "and", items: [sw] }, [])).toEqual({ join: "and", items: [sw] });
    expect(dropFields(undefined, [1])).toBeUndefined();
  });
});
