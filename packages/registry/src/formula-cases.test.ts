import { describe, expect, it } from "vitest";
import { evaluateFormula, FormulaError, parseFormula, type FormulaValue } from "./formula";

// The functions of the formulas, case by case, and the number of arguments each takes. Written from what the mutation testing found
// unchecked (docs/collaudo.md, «Quanto sono buone le prove»); the expected values are the ones of NocoDB and of spreadsheets.
const env = { today: "2026-11-21", now: "2026-11-21T09:30:00.000Z" };
const run = (src: string, refs: Record<string, FormulaValue> = {}) => evaluateFormula(parseFormula(src), (r) => refs[r] ?? null, env);

describe("what each function gives", () => {
  it.each<[string, FormulaValue, Record<string, FormulaValue>?]>([
    // numbers as written
    ["1.5 + .5", 2],
    ["2e3", 2000],
    ["7 / 2", 3.5],
    ["7 - 10", -3],
    ["--3", 3],
    // text
    ['RIGHT("abcd", 2)', "cd"],
    ['RIGHT("abcd", 0)', ""],
    ['LEFT("abcd", 2)', "ab"],
    ['MID("abcdef", 2, 3)', "bcd"],
    ['LEN("añb")', 3],
    ['LOWER("AbC")', "abc"],
    ['UPPER("AbC")', "ABC"],
    ['TRIM("  a b  ")', "a b"],
    ['REPEAT("ab", 3)', "ababab"],
    ['REPEAT("ab", 0)', ""],
    ['SUBSTITUTE("a-b-c", "-", "+")', "a+b+c"],
    ['TEXTAFTER("key=value", "=")', "value"],
    ['TEXTBEFORE("key=value", "=")', "key"],
    ['SEARCH("abc", "c")', 3],
    ['"a" & "b"', "ab"],
    ['CONCAT("a", 1, TRUE())', "a1true"],
    // comparisons
    ["2 < 3", true],
    ["3 < 3", false],
    ["3 <= 3", true],
    ["4 <= 3", false],
    ["3 > 3", false],
    ["4 > 3", true],
    ["3 >= 3", true],
    ["2 >= 3", false],
    ['"b" > "a"', true],
    ['"10" = 10', true],
    ["TRUE() = 1", true],
    ['"a" == "a"', true],
    ['"a" != "b"', true],
    // logic
    ["AND(1, TRUE(), 2)", true],
    ["AND(1, 0)", false],
    ["OR(0, FALSE())", false],
    ["OR(0, 1)", true],
    ["NOT(0)", true],
    ["NOT(1)", false],
    ["FALSE()", false],
    ['IF(0, "yes", "no")', "no"],
    ['IF(1, "yes")', "yes"],
    ['SWITCH(2, 1, "one", 2, "two", "many")', "two"],
    ['SWITCH(9, 1, "one", "many")', "many"],
    // numbers
    ["ABS(-2.5)", 2.5],
    ["CEILING(2.1)", 3],
    ["FLOOR(2.9)", 2],
    ["INT(-2.5)", -2], // towards zero, as NocoDB
    ["MOD(7, 3)", 1],
    ["POWER(2, 10)", 1024],
    ["SQRT(9)", 3],
    ["ROUND(2.345, 2)", 2.35],
    ["ROUNDDOWN(2.349, 2)", 2.34],
    ["ROUNDUP(2.341, 2)", 2.35],
    ["LOG(EXP(2))", 2], // one argument: the natural logarithm
    ["LOG(2, 8)", 3], // LOG(base, value), as NocoDB
    ["ODD(2)", 3],
    ["MIN(3, 1, 2)", 1],
    ["MAX(3, 1, 2)", 3],
    ["AVG(1, 2, 3, 6)", 3],
    ["SUM(1, 2, 3)", 6],
    ["ADD(1, 2)", 3],
    ['VALUE("12,5")', 12.5],
    ['COUNT(1, "2", "x", "")', 2],
    ['COUNTA(1, "x", "")', 2],
    ["COUNTALL(1, 2, 3)", 3],
    // days
    ['DATEADD("2026-01-31", 1, "month")', "2026-02-28"],
    ['DATEADD("2026-11-21", -1, "week")', "2026-11-14"],
    ['DATETIME_DIFF("2026-11-21", "2026-11-01")', 20], // the first less the second
    ['DATETIME_DIFF("2026-11-21", "2026-11-01", "week")', 2],
    ['YEAR("2026-11-21")', 2026],
    ['MONTH("2026-11-21")', 11],
    ['DAY("2026-11-21")', 21],
    ['WEEKDAY("2026-11-21")', 5], // Monday is 0
    ['WEEKDAY("2026-11-23")', 0],
    ['IS_SAME("2026-11-21", "2026-11-21")', true],
    ['IS_BEFORE("2026-11-20", "2026-11-21")', true],
    ['IS_AFTER("2026-11-20", "2026-11-21")', false],
    ['WORKDAY("2026-11-20", 1)', "2026-11-23"],
    ['WORKDAY_DIFF("2026-11-16", "2026-11-20")', 5],
    ["TODAY()", "2026-11-21"],
    // lists
    ["ARRAYSORT({L})", ["a", "b", "c"], { L: ["b", "c", "a"] }],
    ['ARRAYSORT({L}, "desc")', ["c", "b", "a"], { L: ["b", "c", "a"] }],
    ["ARRAYUNIQUE({L})", ["a", "b"], { L: ["a", "b", "a"] }],
    ["ARRAYCOMPACT({L})", ["a", "b"], { L: ["a", null, "", "b"] }],
    ["ARRAYSLICE({L}, 2, 3)", ["b", "c"], { L: ["a", "b", "c", "d"] }],
    ["ARRAYSLICE({L}, 3, 2)", null, { L: ["a", "b", "c", "d"] }],
    ["ARRAYSLICE({L}, 0)", null, { L: ["a", "b"] }],
    // JSON
    ['JSON_EXTRACT({J}, "$.a.b[1]")', 2, { J: '{"a":{"b":[1,2]}}' }],
    ['JSON_EXTRACT({J}, "$.a.c")', null, { J: '{"a":{"b":[1,2]}}' }],
    ['JSON_EXTRACT({J}, "$.a.b.c")', null, { J: '{"a":{"b":1}}' }],
  ])("%s", (src, expected, refs) => expect(run(src, refs)).toEqual(expected));
});

describe("what a function refuses", () => {
  // a formula that cannot be worked out is empty: the record is still shown and saved
  it.each(["1 / 0", "LOG(0)", "LOG(1, 8)", "LOG(-2, 8)", 'REPEAT("a", -1)', 'REPEAT("ab", 60000)', 'WORKDAY("2026-11-20", 100001)'])("%s is empty", (src) =>
    expect(run(src)).toBeNull(),
  );

  it("a formula that cannot be read says where", () => {
    expect(() => parseFormula("1 ? 2")).toThrow(/Unexpected "\?" at 3/);
    expect(() => parseFormula("1 + $")).toThrow(/Unexpected "\$" at 5/);
    expect(parseFormula('"a\\"b"')).toEqual(parseFormula("'a\"b'"));
  });
});

describe("how many arguments a function takes", () => {
  it.each<[string, number, number]>([
    ["LEFT", 2, 2], ["RIGHT", 2, 2], ["MID", 2, 3], ["LEN", 1, 1], ["SEARCH", 2, 2], ["FIND", 2, 3], ["SUBSTITUTE", 3, 4], ["REPLACE", 3, 3],
    ["REPEAT", 2, 2], ["TEXTAFTER", 2, 3], ["REGEX_MATCH", 2, 2], ["REGEX_REPLACE", 3, 3], ["URL", 1, 1], ["MD5", 1, 1],
    ["IF", 2, 3], ["NOT", 1, 1], ["BLANK", 0, 0], ["TRUE", 0, 0], ["ABS", 1, 1], ["LOG", 1, 2], ["MOD", 2, 2], ["POWER", 2, 2],
    ["ROUNDDOWN", 1, 2], ["SQRT", 1, 1], ["VALUE", 1, 1], ["TODAY", 0, 0], ["DATEADD", 3, 3], ["DATETIME_DIFF", 2, 3], ["YEAR", 1, 1],
    ["WEEKNUM", 1, 2], ["WORKDAY", 2, 3], ["IS_SAME", 2, 3], ["ARRAYJOIN", 1, 2], ["ARRAYSLICE", 2, 3], ["ARRAYUNIQUE", 1, 1],
  ])("%s takes from %i to %i", (fn, min, max) => {
    const call = (n: number) => `${fn}(${Array.from({ length: n }, () => "1").join(", ")})`;
    expect(() => parseFormula(call(min))).not.toThrow();
    expect(() => parseFormula(call(max))).not.toThrow();
    if (min > 0) expect(() => parseFormula(call(min - 1))).toThrow(FormulaError);
    expect(() => parseFormula(call(max + 1))).toThrow(FormulaError);
  });

  it("an unknown function is refused", () => expect(() => parseFormula("NOPE(1)")).toThrow(FormulaError));
});
