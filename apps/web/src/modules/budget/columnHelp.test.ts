import { describe, expect, it } from "vitest";
import type { ColDef, ColGroupDef } from "ag-grid-community";
import { labelsOf } from "../../platform/labels";
import { areaColumns, type GridLookups, type Row } from "./areaColumns";
import { columnHelp } from "./columnHelp";
import { compactColumn, compactColumnIds } from "./compactColumns";

const lookups: GridLookups = {
  categories: [], offShelf: [],
  priorities: [],
  vatRates: [],
  funds: { estimate: [], actual: [] },
  fundById: new Map(),
  fundByName: new Map(),
  supplierNames: [],
  supplierIdByName: new Map(),
  cars: [],
  seasonId: 1,
  labels: labelsOf(undefined),
  arrivals: true,
};

type Column = ColDef<Row> | ColGroupDef<Row>;
/** Every heading of the grid, groups included. */
const headings = (columns: Column[]): Column[] => columns.flatMap((c) => ("children" in c ? [c, ...headings(c.children as Column[])] : [c]));

// ALSO FROM is there only when a fund runs short: it is asked for here, so it is checked too
const all = headings(areaColumns(lookups, () => undefined, () => undefined, () => undefined, true, { estimate: true, actual: true }, 0));
const label = (c: Column) => ("colId" in c && c.colId ? c.colId : (c.headerName ?? ""));

describe("the explanation of the columns of the budget", () => {
  it("every column and every block has one (the buttons have none)", () => {
    const without = all.filter((c) => !c.headerTooltip && !["remove", "copy"].includes(label(c))).map(label);
    expect(without).toEqual([]);
  });

  it("the grid still has the columns that were explained", () => {
    expect(all.map(label)).toEqual(expect.arrayContaining(["status", "item", "estimate.outflow", "actual.arrival", "note"]));
  });

  it("leaves out ARRIVED and the arrival date of ACTUAL while the inventory is off, and keeps the typed arrival date of EXPECTED", () => {
    const without = headings(areaColumns({ ...lookups, arrivals: false }, () => undefined, () => undefined, () => undefined, true, { estimate: true, actual: true }, 0)).map(label);
    expect(without).not.toContain("actual.arrival");
    expect(without).not.toContain("actual.arrivalDate");
    expect(without).toContain("estimate.arrivalDate");
    expect(all.map(label)).toContain("actual.arrivalDate");
  });

  it("GRAND TOTAL is not a column of the budget any more", () => {
    expect(all.map((c) => c.headerName)).not.toContain("GRAND TOTAL");
  });

  it("the words change with the block where the block matters", () => {
    expect(columnHelp("quantity", "estimate")).not.toEqual(columnHelp("quantity", "actual"));
    expect(columnHelp("outflow", "estimate")).not.toEqual(columnHelp("outflow", "actual"));
  });

  it("every column of the compact view has one, and so has the name of each phase", () => {
    const without = compactColumnIds().filter((id) => !columnHelp(id.replace(/^(estimate|actual)\./, ""), compactColumn(id).phase));
    expect(without).toEqual([]);
    expect(columnHelp("EXPECTED")).toBeTruthy();
    expect(columnHelp("ACTUAL")).toBeTruthy();
  });

  it("a column that needs no words has none", () => {
    expect(columnHelp("remove")).toBeUndefined();
  });
});
