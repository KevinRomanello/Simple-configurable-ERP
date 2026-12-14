import { describe, expect, it } from "vitest";
import { addTime, formatTime, holidaysOf, parseTime, startOf, timeDiff, timeOf, unitOf, weekday, weekdayIndex, weekNumber, workday, workdayDiff } from "./datetime";

// Days and moments of the formulas and the filters, case by case (Day.js tokens, as NocoDB). Written from what the mutation testing
// found unchecked (docs/collaudo.md, «Quanto sono buone le prove»).
const at = (iso: string) => Date.parse(iso);
const day = (t: number) => new Date(t).toISOString().slice(0, 10);

describe("reading a day or a moment", () => {
  it.each([
    ["2026-11-21", "2026-11-21T00:00:00.000Z"],
    ["2026/11/21", "2026-11-21T00:00:00.000Z"],
    [" 2026-11-21 10:30 ", "2026-11-21T10:30:00.000Z"],
    ["2026-11-21 10:30+01:00", "2026-11-21T09:30:00.000Z"],
    ["2026-11-21T10:30:00Z", "2026-11-21T10:30:00.000Z"],
  ])("%s is %s", (text, iso) => expect(new Date(timeOf(text)).toISOString()).toBe(iso));

  it("anything else is no moment", () => expect(timeOf("soon")).toBeNaN());
});

describe("writing a moment with the tokens of Day.js", () => {
  const t = at("2026-03-01T14:05:09.007Z"); // a Sunday
  it.each([
    ["YYYY-MM-DD HH:mm", "2026-03-01 14:05"],
    ["YY M D", "26 3 1"],
    ["MMMM MMM", "March Mar"],
    ["dddd ddd dd d", "Sunday Sun Su 0"],
    ["H h hh A a", "14 2 02 PM pm"],
    ["m s ss SSS", "5 9 09 007"],
    ["Do", "1st"],
    ["[at] HH", "at 14"],
    ["L", "03/01/2026"],
    ["LL", "March 1, 2026"],
    ["LT", "2:05 PM"],
    ["LTS", "2:05:09 PM"],
    ["l", "3/1/2026"],
    ["ll", "Mar 1, 2026"],
    ["llll", "Sun, Mar 1, 2026 2:05 PM"],
    ["LLLL", "Sunday, March 1, 2026 2:05 PM"],
  ])("%s → %s", (format, text) => expect(formatTime(t, format)).toBe(text));

  it.each([
    [1, "1st"], [2, "2nd"], [3, "3rd"], [4, "4th"], [11, "11th"], [12, "12th"], [13, "13th"], [21, "21st"], [22, "22nd"], [23, "23rd"], [31, "31st"],
  ])("day %i is the %s", (n, text) => expect(formatTime(at(`2026-01-${String(n).padStart(2, "0")}T00:00:00Z`), "Do")).toBe(text));

  it("midnight and noon in twelve hours", () => {
    expect(formatTime(at("2026-01-01T00:30:00Z"), "h:mm A")).toBe("12:30 AM");
    expect(formatTime(at("2026-01-01T12:30:00Z"), "h:mm a")).toBe("12:30 pm");
  });
});

describe("reading a text written with a format", () => {
  it.each<[string, string, string | null, boolean?]>([
    ["21/11/2026", "DD/MM/YYYY", "2026-11-21T00:00:00.000Z", false],
    ["2.30 PM 1/2/26", "h.mm A D/M/YY", "2026-02-01T14:30:00.000Z", true],
    ["12:15 am 2026-01-01", "hh:mm a YYYY-MM-DD", "2026-01-01T00:15:00.000Z", true],
    ["12:00 PM 2026-01-01", "hh:mm A YYYY-MM-DD", "2026-01-01T12:00:00.000Z", true],
    ["2026-01-01 10:00:05.250", "YYYY-MM-DD HH:mm:ss.SSS", "2026-01-01T10:00:05.250Z", true],
    ["31/02/2026", "DD/MM/YYYY", null],
    ["2026-11-21", "DD/MM/YYYY", null],
  ])("%s with %s", (text, format, iso, hasTime) => {
    const got = parseTime(text, format);
    expect(got && new Date(got.t).toISOString()).toBe(iso);
    if (got) expect(got.hasTime).toBe(hasTime);
  });

  it("without a format: ISO only, and says whether there is a time", () => {
    expect(parseTime("2026-11-21")).toEqual({ t: at("2026-11-21T00:00:00Z"), hasTime: false });
    expect(parseTime("2026-11-21T10:00:00Z")?.hasTime).toBe(true);
    expect(parseTime("21/11/2026")).toBeNull();
  });
});

describe("units, adding, differences, starts", () => {
  it.each([
    ["ms", "ms"], ["milliseconds", "ms"], ["s", "second"], ["seconds", "second"], ["m", "minute"], ["minutes", "minute"], ["h", "hour"],
    ["d", "day"], ["days", "day"], ["w", "week"], ["weeks", "week"], ["M", "month"], ["months", "month"], ["Q", "quarter"], ["quarters", "quarter"],
    ["y", "year"], ["years", "year"], [" Day ", "day"],
  ])("%s is %s", (name, unit) => expect(unitOf(name)).toBe(unit));
  it("an unknown unit is none", () => expect(unitOf("fortnight")).toBeUndefined());

  it.each<[string, number, Parameters<typeof addTime>[2], string]>([
    ["2026-01-31T00:00:00Z", 1, "month", "2026-02-28T00:00:00.000Z"],
    ["2026-01-31T00:00:00Z", 1, "quarter", "2026-04-30T00:00:00.000Z"],
    ["2024-02-29T00:00:00Z", 1, "year", "2025-02-28T00:00:00.000Z"],
    ["2026-11-21T00:00:00Z", 90, "second", "2026-11-21T00:01:30.000Z"],
    ["2026-11-21T00:00:00Z", 2, "hour", "2026-11-21T02:00:00.000Z"],
    ["2026-11-21T00:00:00Z", -1, "week", "2026-11-14T00:00:00.000Z"],
    ["2026-11-21T00:00:00Z", 5, "ms", "2026-11-21T00:00:00.005Z"],
  ])("%s + %i %s is %s", (from, amount, unit, iso) => expect(new Date(addTime(at(from), amount, unit)).toISOString()).toBe(iso));

  it.each<[string, string, Parameters<typeof timeDiff>[2], number]>([
    ["2026-03-31", "2026-01-31", "month", 2],
    ["2026-03-30", "2026-01-31", "month", 1], // not a whole second month yet
    ["2026-01-31", "2026-03-30", "month", -1],
    ["2026-01-31", "2026-03-31", "month", -2],
    ["2027-01-01", "2026-01-01", "year", 1],
    ["2026-12-31", "2026-01-01", "year", 0],
    ["2026-07-01", "2026-01-01", "quarter", 2],
    ["2026-11-21", "2026-11-01", "day", 20],
    ["2026-11-21", "2026-11-01", "week", 2],
    ["2026-11-21T10:00:00Z", "2026-11-21T09:30:00Z", "minute", 30],
  ])("%s less %s in %s is %i", (a, b, unit, n) => expect(timeDiff(timeOf(a), timeOf(b), unit)).toBe(n));

  it.each<[Parameters<typeof startOf>[1], string]>([
    ["ms", "2026-11-21T10:20:30.456Z"],
    ["second", "2026-11-21T10:20:30.000Z"],
    ["minute", "2026-11-21T10:20:00.000Z"],
    ["hour", "2026-11-21T10:00:00.000Z"],
    ["day", "2026-11-21T00:00:00.000Z"],
    ["week", "2026-11-16T00:00:00.000Z"],
    ["month", "2026-11-01T00:00:00.000Z"],
    ["quarter", "2026-10-01T00:00:00.000Z"],
    ["year", "2026-01-01T00:00:00.000Z"],
  ])("the start of the %s", (unit, iso) => expect(new Date(startOf(at("2026-11-21T10:20:30.456Z"), unit)).toISOString()).toBe(iso));
});

describe("weeks and working days", () => {
  it("names and numbers of the days of the week", () => {
    expect(weekdayIndex(" Monday ")).toBe(1);
    expect(weekdayIndex("sunday")).toBe(0);
    expect(weekdayIndex("someday")).toBeUndefined();
    expect(weekday(at("2026-11-22T00:00:00Z"))).toBe(6); // Sunday, from Monday
    expect(weekday(at("2026-11-22T00:00:00Z"), 0)).toBe(0); // Sunday, from Sunday
    expect(weekNumber(at("2026-01-01T00:00:00Z"))).toBe(1);
    expect(weekNumber(at("2026-01-04T00:00:00Z"))).toBe(2); // 2026 starts on a Thursday: Sunday the 4th opens week 2
    expect(weekNumber(at("2026-01-04T00:00:00Z"), 1)).toBe(1); // weeks from Monday: still week 1
  });

  it("working days skip weekends and holidays, both ways", () => {
    const none = new Set<string>();
    expect(day(workday(at("2026-11-20T00:00:00Z"), 1, none))).toBe("2026-11-23");
    expect(day(workday(at("2026-11-23T00:00:00Z"), -1, none))).toBe("2026-11-20");
    expect(day(workday(at("2026-11-20T00:00:00Z"), 1, holidaysOf(["2026-11-23, 2026-11-24", null, "x"])))).toBe("2026-11-25");
    expect(day(workday(at("2026-11-20T00:00:00Z"), 0, none))).toBe("2026-11-20");
    expect(workdayDiff(at("2026-11-16T00:00:00Z"), at("2026-11-20T00:00:00Z"), none)).toBe(5);
    expect(workdayDiff(at("2026-11-20T00:00:00Z"), at("2026-11-16T00:00:00Z"), none)).toBe(-5);
    expect(workdayDiff(at("2026-11-21T00:00:00Z"), at("2026-11-22T00:00:00Z"), none)).toBe(0);
    expect([...holidaysOf(["2026-12-25,2026-12-26", " 2027-01-01 ", "nope"])]).toEqual(["2026-12-25", "2026-12-26", "2027-01-01"]);
  });
});
