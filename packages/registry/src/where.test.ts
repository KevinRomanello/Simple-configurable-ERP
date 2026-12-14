import { describe, expect, it } from "vitest";
import type { FieldType } from "./types";
import { parseWhere, WhereError } from "./where";

// The `where` of NocoDB (the automations and the API), case by case: every name of an operator, the words of the dates, quotes,
// groups, the errors. Written from what the mutation testing found unchecked (docs/collaudo.md, «Quanto sono buone le prove»).
const FIELDS: Record<string, [number, FieldType]> = { Name: [1, "text"], Due: [2, "date"], Tags: [3, "multiselect"], Done: [4, "checkbox"], Count: [5, "number"] };
const fieldOf = (name: string) => FIELDS[name]?.[0];
const typeOf = (id: number) => Object.values(FIELDS).find(([i]) => i === id)?.[1];
const read = (where: string) => parseWhere(where, fieldOf, typeOf);
/** The one condition of a where. */
const one = (where: string) => read(where).items[0];

describe("every name of an operator", () => {
  it.each([
    ["eq", "eq"], ["neq", "neq"], ["not", "neq"], ["ne", "neq"], ["like", "contains"], ["nlike", "notContains"], ["contains", "contains"],
    ["notcontains", "notContains"], ["startswith", "startsWith"], ["endswith", "endsWith"], ["gt", "gt"], ["ge", "gte"], ["gte", "gte"],
    ["lt", "lt"], ["le", "lte"], ["lte", "lte"], ["blank", "empty"], ["isblank", "empty"], ["empty", "empty"], ["null", "empty"],
    ["notblank", "notEmpty"], ["isnotblank", "notEmpty"], ["notempty", "notEmpty"], ["notnull", "notEmpty"], ["checked", "checked"],
    ["notchecked", "notChecked"], ["anyof", "anyOf"], ["in", "anyOf"], ["allof", "allOf"], ["nanyof", "noneOf"], ["noneof", "noneOf"],
    ["nallof", "notAllOf"], ["notallof", "notAllOf"], ["EQ", "eq"],
  ])("%s is %s", (name, op) => expect(one(`(Name,${name},x)`)).toMatchObject({ field: 1, op }));
});

describe("values", () => {
  it.each<[string, unknown]>([
    ["(Name,eq,Anna)", { field: 1, op: "eq", value: "Anna" }],
    ["(Name,eq,a, b)", { field: 1, op: "eq", value: "a, b" }],
    ['(Name,eq,"a,b)")', { field: 1, op: "eq", value: "a,b)" }],
    ["(Name,eq,'it\\'s')", { field: 1, op: "eq", value: "it's" }],
    ["(Name,blank)", { field: 1, op: "empty" }],
    ["(Name,like,%nna%)", { field: 1, op: "contains", value: "nna" }],
    ["(Name,like,An%)", { field: 1, op: "startsWith", value: "An" }],
    ["(Name,like,%na)", { field: 1, op: "endsWith", value: "na" }],
    ["(Name,nlike,%nna%)", { field: 1, op: "notContains", value: "nna" }],
    ["(Tags,anyof,CT,TL,)", { field: 3, op: "anyOf", value: ["CT", "TL"] }],
    ["(Done,is,true)", { field: 4, op: "checked" }],
    ["(Done,is,false)", { field: 4, op: "notChecked" }],
    ["(Done,isnot,true)", { field: 4, op: "notChecked" }],
    ["(Done,isnot,false)", { field: 4, op: "checked" }],
    ["(Name,is,null)", { field: 1, op: "empty" }],
    ["(Name,isnot,null)", { field: 1, op: "notEmpty" }],
    ["(Name,is)", { field: 1, op: "empty" }],
    // the words of the dates, only on fields of days
    ["(Due,eq,today)", { field: 2, op: "eq", value: "today" }],
    ["(Due,lt,tomorrow)", { field: 2, op: "lt", value: "today+1" }],
    ["(Due,gt,yesterday)", { field: 2, op: "gt", value: "today-1" }],
    ["(Due,gte,oneWeekAgo)", { field: 2, op: "gte", value: "today-7" }],
    ["(Due,lte,oneWeekFromNow)", { field: 2, op: "lte", value: "today+7" }],
    ["(Due,eq,oneMonthAgo)", { field: 2, op: "eq", value: "today-1m" }],
    ["(Due,eq,oneMonthFromNow)", { field: 2, op: "eq", value: "today+1m" }],
    ["(Due,lt,daysAgo,10)", { field: 2, op: "lt", value: "today-10" }],
    ["(Due,gt,daysFromNow,3)", { field: 2, op: "gt", value: "today+3" }],
    ["(Due,eq,exactDate,2026-01-15)", { field: 2, op: "eq", value: "2026-01-15" }],
    ["(Name,eq,today)", { field: 1, op: "eq", value: "today" }],
    ["(Count,eq,today)", { field: 5, op: "eq", value: "today" }],
    // within a period
    ["(Due,isWithin,pastWeek)", { field: 2, op: "within", value: "pastWeek" }],
    ["(Due,isWithin,pastNumberOfDays,14)", { field: 2, op: "within", value: ["pastNumberOfDays", 14] }],
    ["(Due,isWithin,nextNumberOfDays,3)", { field: 2, op: "within", value: ["nextNumberOfDays", 3] }],
    ["(Due,isWithin,dateRange,2026-01-01,2026-02-01)", { field: 2, op: "within", value: ["dateRange", "2026-01-01", "2026-02-01"] }],
  ])("%s", (where, condition) => expect(one(where)).toEqual(condition));

  it("between, and not between", () => {
    // a where that is one group is that group, not a group around it
    expect(read("(Count,btw,1,5)")).toEqual({ join: "and", items: [{ field: 5, op: "gte", value: "1" }, { field: 5, op: "lte", value: "5" }] });
    expect(read("(Count,nbtw,1,5)")).toEqual({ join: "or", items: [{ field: 5, op: "lt", value: "1" }, { field: 5, op: "gt", value: "5" }] });
  });
});

describe("conditions together", () => {
  const a = { field: 1, op: "eq", value: "A" };
  const b = { field: 1, op: "eq", value: "B" };
  const c = { field: 1, op: "eq", value: "C" };

  it.each<[string, unknown]>([
    ["", { join: "and", items: [] }],
    ["(Name,eq,A)", { join: "and", items: [a] }],
    [" @(Name,eq,A) ", { join: "and", items: [a] }],
    ["(Name,eq,A)~and(Name,eq,B)", { join: "and", items: [a, b] }],
    ["(Name,eq,A) ~or (Name,eq,B)", { join: "or", items: [a, b] }],
    ["(Name,eq,A)~and(Name,eq,B)~or(Name,eq,C)", { join: "or", items: [{ join: "and", items: [a, b] }, c] }],
    ["~not(Name,eq,A)", { join: "and", items: [a], not: true }],
    ["((Name,eq,A)~or(Name,eq,B))~and(Name,eq,C)", { join: "and", items: [{ join: "or", items: [a, b] }, c] }],
    ["(~not(Name,eq,A))", { join: "and", items: [a], not: true }],
    ["~not(Name,eq,A)~and(Name,eq,B)", { join: "and", items: [{ join: "and", items: [a], not: true }, b] }],
  ])("%j", (where, filter) => expect(read(where)).toEqual(filter));
});

describe("what is refused, with a sentence", () => {
  it.each([
    ["(Nobody,eq,1)", 'There is no field called "Nobody"'],
    ["(Name)", "expected (field,operator,value)"],
    ["(Name,sortof,1)", 'Unknown operator "sortof"'],
    ["(Count,btw,1)", "btw needs two values"],
    ["(Due,lt,daysAgo,-1)", "daysAgo needs a number of days"],
    ["(Due,lt,daysAgo,x)", "daysAgo needs a number of days"],
    ["(Due,isWithin,someday)", 'Unknown period "someday"'],
    ['(Name,eq,"open)', "A quote is not closed"],
    ["Name,eq,A", 'Expected "(" at 1'],
    ["(Name,eq,A", "A parenthesis is not closed"],
    ["((Name,eq,A)", 'Expected ")" at'],
    ["(Name,eq,A) junk", 'Unexpected "junk"'],
  ])("%s", (where, message) => {
    expect(() => read(where)).toThrow(WhereError);
    expect(() => read(where)).toThrow(message);
  });
});
