import { describe, expect, it } from "vitest";
import type { CalcLine } from "../../core/calcTypes";
import { compactColumn, compactColumnIds } from "./compactColumns";

const line = {
  item: "Bearing", brand: "Brand A", model: null,
  estimate: { figures: { quantityMilli: 2500 }, amounts: { outflowCents: 123_456 } },
  actual: { figures: null, amounts: { outflowCents: 0 } },
  arrival: { status: "planned" },
} as CalcLine;

const known = { payments: true, arrivals: true };

describe("the columns of the compact budget", () => {
  it("are the name of the line, its quantities and its totals in each phase, and its state", () => {
    expect(compactColumnIds().map((id) => compactColumn(id).header)).toEqual(["ITEM", "BRAND", "MODEL", "QTY", "OUTFLOW", "QTY", "OUTFLOW", "STATE"]);
  });

  it("keep the columns of a phase side by side, under one name", () => {
    const phases = compactColumnIds().map((id) => compactColumn(id).phase);
    expect(phases.filter((phase, i) => phase !== undefined && phase !== phases[i - 1])).toEqual(["estimate", "actual"]);
  });

  it("write a line as the sheet does: nothing for what is not there, and a blank for a zero", () => {
    expect(compactColumnIds().map((id) => compactColumn(id).text(line, known).replace(/\u00a0/g, " "))).toEqual(["Bearing", "Brand A", "", "2,5", "1.234,56 €", "", "", "Planned"]);
  });

  it("sort by the number, not by its text, and put what is empty last", () => {
    expect(compactColumn("estimate.outflow").sort(line, known)).toBe(123_456);
    expect(compactColumn("actual.outflow").sort(line, known)).toBeNull();
    expect(compactColumn("actual.quantity").sort(line, known)).toBeNull();
  });
});
