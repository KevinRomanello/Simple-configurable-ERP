import { describe, expect, it } from "vitest";
import { inPeriod, monthsOf, startDayOf } from "./period";

// The period of a page of the register (docs/registro-di-cassa.md, §4): a calendar year or a season, September to August.

describe("the months of a period", () => {
  it("are January to December for a year, September to August for a season", () => {
    expect(monthsOf("2026-01-01").map((m) => m.label)).toEqual(["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]);
    const season = monthsOf("2026-09-01");
    expect(season.map((m) => m.label)).toEqual(["Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug"]);
    expect(season.map((m) => m.value).slice(0, 5)).toEqual(["09", "10", "11", "12", "01"]);
  });
});

describe("the day a new movement starts from", () => {
  const season = { from: "2025-09-01", to: "2026-08-31" };

  it("is today inside the period, its last day after it, its first day before it", () => {
    expect(startDayOf(season, "2026-02-14")).toBe("2026-02-14");
    expect(startDayOf(season, "2026-12-01")).toBe("2026-08-31");
    expect(startDayOf(season, "2024-03-01")).toBe("2025-09-01");
    expect(startDayOf({ from: "2027-01-01", to: "2027-12-31" }, "2026-12-01")).toBe("2027-01-01");
  });

  it("counts the first and the last day as inside", () => {
    expect(inPeriod(season, "2025-09-01")).toBe(true);
    expect(inPeriod(season, "2026-08-31")).toBe(true);
    expect(inPeriod(season, "2026-09-01")).toBe(false);
  });
});
