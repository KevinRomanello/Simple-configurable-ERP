import { describe, expect, it } from "vitest";
import { field } from "./testing";
import type { FieldOptions, FieldType } from "./types";
import { defaultOf, durationSeconds, fieldNameProblem, formatDuration, fromText, isDay, isEmptyValue, normalizeValue, textOf, timeOfDay } from "./values";

const keep = (f: ReturnType<typeof field>, raw: unknown) => {
  const result = normalizeValue(f, raw);
  return result.ok ? result.value : `ERROR: ${result.error}`;
};

describe("values", () => {
  it("clean texts the way the team's automations did", () => {
    expect(keep(field(1, "Name", "text", { transform: "title" }), "  mario de rossi ")).toBe("Mario De Rossi");
    expect(keep(field(1, "Name", "text", { transform: "title" }), "D'ANGELO")).toBe("D'Angelo");
    expect(keep(field(1, "Email", "email"), " Mario.Rossi@Uni.TEST ")).toBe("mario.rossi@uni.test");
    expect(keep(field(1, "Phone", "phone", { defaultPrefix: "+39" }), "333 123 45 67")).toBe("+393331234567");
    expect(keep(field(1, "Phone", "phone", { defaultPrefix: "+39" }), "0044 (20) 7946-0958")).toBe("+442079460958");
    expect(keep(field(1, "Line", "text"), "one\ntwo")).toBe("one two");
  });

  it("refuse what does not fit, saying which field and why", () => {
    expect(keep(field(1, "Email", "email"), "nope")).toBe("ERROR: Email: not a valid email address");
    expect(keep(field(1, "Site", "url"), "javascript:alert(1)")).toContain("not a valid address");
    expect(keep(field(1, "Short", "text", { maxLength: 3 }), "abcd")).toBe("ERROR: Short: at most 3 characters");
    expect(keep(field(1, "Age", "number", { min: 0, max: 120 }), 200)).toBe("ERROR: Age: at most 120");
    expect(keep(field(1, "Stars", "rating", { max: 5 }), 6)).toContain("from 0 to 5");
    expect(keep(field(1, "Born", "date"), "2026-02-30")).toContain("not a valid date");
    expect(keep(field(1, "Formula", "formula"), "x")).toContain("is worked out");
    expect(keep(field(1, "Text", "text"), "a\u0000b")).toContain("expected a text");
  });

  it("keep numbers to the decimals of the field, and accept a decimal comma", () => {
    expect(keep(field(1, "N", "number"), "12.6")).toBe(13);
    expect(keep(field(1, "N", "number", { precision: 2 }), "12,345")).toBe(12.35);
    expect(keep(field(1, "N", "number", { precision: 2 }), -1.005)).toBe(-1.01);
  });

  it("take the choices with their own spelling", () => {
    const state = field(1, "State", "select", { choices: [{ name: "In trial" }, { name: "Active Member" }] });
    expect(keep(state, "in TRIAL")).toBe("In trial");
    expect(keep(state, "Other")).toContain("not one of the choices");
    const skills = field(1, "Skills", "multiselect", { choices: [{ name: "C" }, { name: "Python" }] });
    expect(keep(skills, ["python", "C", "Python"])).toEqual(["Python", "C"]);
  });

  it("read yes and no in many ways, and empty as no", () => {
    const box = field(1, "Paid", "checkbox");
    expect(keep(box, "Sì")).toBe(true);
    expect(keep(box, "x")).toBe(true);
    expect(keep(box, "no")).toBe(false);
    expect(keep(box, null)).toBe(false);
    expect(keep(box, "maybe")).toContain("expected yes or no");
  });

  it("take links and files as lists of ids, one only when the link is single", () => {
    expect(keep(field(1, "Area", "link", { tableId: 2, multiple: true }), [3, { id: 4 }, "5", 3])).toEqual([3, 4, 5]);
    expect(keep(field(1, "Area", "link", { tableId: 2, multiple: false }), [3, 4])).toContain("only one record");
    expect(keep(field(1, "Area", "link", { tableId: 2 }), ["x"])).toContain("expected the ids");
    expect(keep(field(1, "CV", "attachment", { maxFiles: 1 }), [1, 2])).toContain("at most 1 files");
  });

  it("make empty input null, whatever the type", () => {
    for (const type of ["text", "email", "number", "date", "select", "link", "json"] as const) expect(keep(field(1, "X", type), " ")).toBeNull();
  });

  it("dates and times stay within 1900 and 2200, birth dates included", () => {
    expect(isDay("1999-07-05")).toBe(true);
    expect(isDay("1800-01-01")).toBe(false);
    expect(keep(field(1, "At", "datetime"), "2026-11-21T10:00:00+01:00")).toBe("2026-11-21T09:00:00.000Z");
  });

  it("read the text of a CSV cell", () => {
    expect(fromText("date", "5/7/1999")).toBe("1999-07-05");
    expect(fromText("number", "3,5")).toBe("3.5");
    expect(fromText("multiselect", "C, Python ,")).toEqual(["C", "Python"]);
    expect(fromText("json", '{"a":1}')).toEqual({ a: 1 });
    expect(textOf([{ id: 1, name: "SW" }, { id: 2, name: "HW" }])).toBe("SW, HW");
    expect(textOf(true)).toBe("true");
  });

  it("field names cannot hold braces nor look like ids", () => {
    expect(fieldNameProblem("{x}")).toContain("{ or }");
    expect(fieldNameProblem("#12")).toContain("id");
    expect(fieldNameProblem("  ")).toContain("needs a name");
    expect(fieldNameProblem("Full Name")).toBeNull();
  });
});

// Every kind of field, value by value: what is kept, or why it is refused. Written from what the mutation testing found unchecked
// (docs/collaudo.md, «Quanto sono buone le prove»).
describe("what each kind of field keeps", () => {
  const kept = (type: FieldType, raw: unknown, options: FieldOptions = {}) => {
    const r = normalizeValue(field(1, "F", type, options), raw);
    return r.ok ? r.value : `refused: ${r.error}`;
  };

  it.each<[FieldType, unknown, unknown, FieldOptions?]>([
    // texts: one line, the line breaks of a long text kept, the limits, the transforms
    ["text", "  two\r\n lines  ", "two lines"],
    ["longtext", " a\r\nb ", "a\nb"],
    ["text", 12, "12"],
    ["text", Number.POSITIVE_INFINITY, "refused: F: expected a text"],
    ["text", "a\u0000b", "refused: F: expected a text"],
    ["text", "abcd", "refused: F: at most 3 characters", { maxLength: 3 }],
    ["text", "MiXeD", "mixed", { transform: "lower" }],
    ["text", "MiXeD", "MIXED", { transform: "upper" }],
    ["text", "anna maria d'angelo-rossi", "Anna Maria D'Angelo-Rossi", { transform: "title" }],
    // emails, addresses, phones
    ["email", " Anna@Team.TEST ", "anna@team.test"],
    ["email", "anna@team", "refused: F: not a valid email address"],
    ["email", `${"a".repeat(250)}@x.it`, "refused: F: not a valid email address"],
    ["url", "https://team.test/a?b=1", "https://team.test/a?b=1"],
    ["url", "HTTP://team.test", "HTTP://team.test"],
    ["url", "ftp://team.test", "refused: F: not a valid address (http:// or https://)"],
    ["url", "https://localhost", "refused: F: not a valid address (http:// or https://)"],
    ["url", "https://team.test/a b", "refused: F: not a valid address (http:// or https://)"],
    ["phone", "333 111-2222", "+393331112222", { defaultPrefix: "+39" }],
    ["phone", "0044 20 7946 0000", "+442079460000", { defaultPrefix: "+39" }],
    ["phone", "(02) 1234.567", "021234567"],
    ["phone", "12", "refused: F: not a valid phone number"],
    ["phone", "+39 333 abc", "refused: F: not a valid phone number"],
    // numbers and ratings
    ["number", "3,7", 4],
    ["number", "3.14159", 3.14, { precision: 2 }],
    ["number", 1.005, 1.01, { precision: 2 }],
    ["number", "x", "refused: F: expected a number"],
    ["number", 1e16, "refused: F: expected a number"],
    ["number", 2, "refused: F: at least 3", { min: 3 }],
    ["number", 3, 3, { min: 3, max: 3 }],
    ["number", 4, "refused: F: at most 3", { max: 3 }],
    ["number", true, "refused: F: expected a number"],
    ["rating", 5, 5],
    ["rating", 6, "refused: F: expected a whole number from 0 to 5"],
    ["rating", 2.5, "refused: F: expected a whole number from 0 to 5"],
    ["rating", -1, "refused: F: expected a whole number from 0 to 5"],
    ["rating", 10, 10, { max: 10 }],
    // days, days and times, times, durations
    ["date", "2026-11-21T10:00:00Z", "2026-11-21"],
    ["date", "2026-02-30", "refused: F: not a valid date (YYYY-MM-DD)"],
    ["date", "1899-12-31", "refused: F: not a valid date (YYYY-MM-DD)"],
    ["date", "2200-12-31", "2200-12-31"],
    ["date", "21/11/2026", "refused: F: not a valid date (YYYY-MM-DD)"],
    ["datetime", "2026-11-21T10:30:00+01:00", "2026-11-21T09:30:00.000Z"],
    ["datetime", "2201-01-01T00:00:00Z", "refused: F: not a valid date and time"],
    ["datetime", "soon", "refused: F: not a valid date and time"],
    ["time", "9:05", "09:05:00"],
    ["time", "2:30 PM", "14:30:00"],
    ["time", "12:15 a.m.", "00:15:00"],
    ["time", "12:00 pm", "12:00:00"],
    ["time", "13:00 pm", "refused: F: not a valid time (HH:MM)"],
    ["time", "0:10 am", "refused: F: not a valid time (HH:MM)"],
    ["time", "23:59:59", "23:59:59"],
    ["time", "24:00", "refused: F: not a valid time (HH:MM)"],
    ["time", "10:60", "refused: F: not a valid time (HH:MM)"],
    ["duration", "1:30", 5400],
    ["duration", "120:00:30", 432_030],
    ["duration", "1:30.5", 5405], // the point separates the seconds too (h:mm.ss): 1 h 30 min 5 s
    ["duration", "1:30:15.5", 5415.5],
    ["duration", "90,5", 90.5],
    ["duration", 75, 75],
    ["duration", "1:60", "refused: F: not a valid duration (h:mm or seconds)"],
    ["duration", -5, "refused: F: not a valid duration (h:mm or seconds)"],
    ["duration", 2e9, "refused: F: not a valid duration (h:mm or seconds)"],
    // places, colours
    ["geodata", "46.07, 11.12", "46.07;11.12"],
    ["geodata", { lat: "46.123456789", lng: 11 }, "46.1234568;11"],
    ["geodata", "91;0", "refused: F: expected a latitude and a longitude (46.07;11.12)"],
    ["geodata", "0;181", "refused: F: expected a latitude and a longitude (46.07;11.12)"],
    ["geodata", "46.07", "refused: F: expected a latitude and a longitude (46.07;11.12)"],
    ["color", "abc", "#AABBCC"],
    ["color", "#1a2B3c", "#1A2B3C"],
    ["color", "#12345", "refused: F: expected a colour as #RRGGBB"],
    // links, people, files
    ["link", ["3", 3, { id: 4 }], [3, 4], { multiple: true }],
    ["link", [3, 4], "refused: F: only one record can be chosen", { multiple: false }],
    ["link", [0], "refused: F: expected the ids of records"],
    ["link", ["x"], "refused: F: expected the ids of records"],
    ["link", [2_147_483_648], "refused: F: expected the ids of records"],
    ["user", [5, 6], "refused: F: only one person can be chosen", { multiple: false }],
    ["user", ["me"], "refused: F: expected the ids of users"],
    ["attachment", [1, 2, 3], "refused: F: at most 2 files", { maxFiles: 2 }],
    ["attachment", ["a"], "refused: F: expected the ids of uploaded files"],
    // json
    ["json", { a: [1, "x"] }, { a: [1, "x"] }],
    ["json", "x".repeat(100_001), "refused: F: too big"],
    // empty is nothing (and a tick is false)
    ["text", "   ", null],
    ["link", [], null],
    ["checkbox", "", false],
    ["checkbox", " Sì ", true],
    ["checkbox", "x", true],
    ["checkbox", "unchecked", false],
    ["checkbox", "maybe", "refused: F: expected yes or no"],
    ["formula", "1", "refused: F is worked out: it cannot be written"],
  ])("%s %j → %j", (type, raw, expected, options) => expect(kept(type, raw, options)).toEqual(expected));
});

describe("the helpers of the values", () => {
  it.each<[FieldType, string, unknown]>([
    ["text", "  ", null],
    ["multiselect", "a, b,, c", ["a", "b", "c"]],
    ["link", "SW,HW", ["SW", "HW"]],
    ["date", "5/3/2026", "2026-03-05"],
    ["date", "21.11.2026", "2026-11-21"],
    ["date", "2026-11-21", "2026-11-21"],
    ["number", "-3,5", "-3.5"],
    ["number", "1.234,5", "1.234,5"],
    ["json", '{"a":1}', { a: 1 }],
    ["json", "{nope", "{nope"],
  ])("a %s cell %j is read as %j", (type, text, value) => expect(fromText(type, text)).toEqual(value));

  it.each<[unknown, string]>([
    [null, ""],
    [["a", "", null, ["b"]], "a, b"],
    [{ id: 1, name: "Anna" }, "Anna"],
    [{ a: 1 }, '{"a":1}'],
    [true, "true"],
    [false, "false"],
    [3.5, "3.5"],
  ])("%j as text is %j", (value, text) => expect(textOf(value)).toBe(text));

  it("writes a duration as h:mm, with seconds, or with their decimals", () => {
    expect(formatDuration(5430)).toBe("1:31");
    expect(formatDuration(5430, "h:mm:ss")).toBe("1:30:30");
    expect(formatDuration(5430.25, "h:mm:ss.ss")).toBe("1:30:30.25");
    expect(formatDuration(65, "h:mm:ss.s")).toBe("0:01:05.0");
  });

  it("the default of a new record: fixed, today, now, @me", () => {
    const ctx = { today: "2026-11-21", now: "2026-11-21T09:30:00.000Z", userId: 7, email: "me@team.test" };
    expect(defaultOf(field(1, "D", "date", { default: "today" }), ctx)).toBe("2026-11-21");
    expect(defaultOf(field(1, "D", "datetime", { default: "today" }), ctx)).toBe(ctx.now);
    expect(defaultOf(field(1, "D", "datetime", { default: "now" }), ctx)).toBe(ctx.now);
    expect(defaultOf(field(1, "U", "user", { default: "@me" }), ctx)).toEqual([7]);
    expect(defaultOf(field(1, "U", "user", { default: "@me" }), { ...ctx, userId: null })).toBeUndefined();
    expect(defaultOf(field(1, "E", "email", { default: "@me" }), ctx)).toBe("me@team.test");
    expect(defaultOf(field(1, "E", "email", { default: "@me" }), { ...ctx, email: null })).toBeUndefined();
    expect(defaultOf(field(1, "S", "select", { default: "Waiting" }), ctx)).toBe("Waiting");
    for (const d of [undefined, null, ""]) expect(defaultOf(field(1, "S", "text", { default: d }), ctx)).toBeUndefined();
  });

  it("a field name must say something, fit, and not break the formulas", () => {
    expect(fieldNameProblem("  ")).toBe("A field needs a name");
    expect(fieldNameProblem("x".repeat(101))).toBe("A field name can be at most 100 characters");
    expect(fieldNameProblem("x".repeat(100))).toBeNull();
    expect(fieldNameProblem("a{b")).toBe("A field name cannot contain { or }");
    expect(fieldNameProblem("#12")).toBe("A field name cannot look like an id (#12)");
    expect(fieldNameProblem("#12 a")).toBeNull();
  });

  it("knows empty values and real days", () => {
    expect([null, undefined, "", []].every(isEmptyValue)).toBe(true);
    expect([0, false, " ", [null]].some(isEmptyValue)).toBe(false);
    expect(["2024-02-29", "1900-01-01", "2200-12-31"].every(isDay)).toBe(true);
    expect(["2023-02-29", "1899-12-31", "2201-01-01", "2026-1-01", "2026-11-21T00:00"].some(isDay)).toBe(false);
  });

  it("reads times and durations", () => {
    expect(timeOfDay("7:5")).toBeNull();
    expect(timeOfDay(" 07:05 ")).toBe("07:05:00");
    expect(durationSeconds("1:5")).toBe(3900);
    expect(durationSeconds("1:30:60")).toBeNull();
    expect(durationSeconds("x")).toBeNull();
  });
});
