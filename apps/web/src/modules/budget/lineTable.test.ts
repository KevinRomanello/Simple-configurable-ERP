import { describe, expect, it } from "vitest";
import type { ColDef, ColGroupDef } from "ag-grid-community";
import type { Row } from "./areaColumns";
import { labelsOf } from "../../platform/labels";
import { areaColumns, type GridLookups } from "./areaColumns";
import { lineTable } from "./lineTable";

const lookups: GridLookups = {
  categories: [], offShelf: [], priorities: [], vatRates: [], funds: { estimate: [], actual: [] }, fundById: new Map(), fundByName: new Map(),
  supplierNames: [], supplierIdByName: new Map(), cars: [], seasonId: 1, labels: labelsOf(undefined), arrivals: true,
};
const columns = (more: boolean) => areaColumns(lookups, () => undefined, () => undefined, () => undefined, true, { estimate: more, actual: more }, 0);

const amounts = { netCents: 10_000, vatCents: 2200, grossCents: 12_200, outflowCents: 12_200, sponsorCents: 0, complete: true };
const phase = {
  figures: { quantityMilli: 2000, unitCostE4: 500_000, vatRate: 22, fundIds: [], purchaseDate: "2026-10-05", arrivalDate: "2026-10-09" },
  unitPriceE4: { net: 500_000, gross: 610_000 }, amounts, shares: [], fundName: "Team's fund", supplierName: "Supplier A", arrivalDate: "2026-10-09",
  shortCents: 0, teamFundCents: 10_000, teamVatCents: 2200, paidCents: 0,
};
const none = { ...phase, figures: null, amounts: { ...amounts, netCents: 0, vatCents: 0, grossCents: 0, outflowCents: 0 }, fundName: null, supplierName: null, arrivalDate: null };
const line = {
  id: 1, item: "Bearing", brand: "Brand A", model: "X1", category: "Components", priority: "High", note: "Spare", carSeasonId: null,
  estimate: phase, actual: none, arrival: { status: "planned", boughtMilli: 0, receivedMilli: 0 },
} as unknown as Row;
const subtotal = { isSubtotal: true, item: "Subtotal", estimate: { amounts, teamVatCents: 2200, figures: null }, actual: { amounts: none.amounts, teamVatCents: 0, figures: null } } as unknown as Row;

const texts = (cells: { text: string }[]) => cells.map((c) => c.text.replace(/\u00a0/g, " "));

describe("the table of a project without a grid (the Download of the compact view)", () => {
  it("has every column of the grid that has a title and is shown, EXPECTED and ACTUAL as groups", () => {
    const defs = columns(false);
    const leaves = (list: (ColDef<Row> | ColGroupDef<Row>)[]): ColDef<Row>[] => list.flatMap((c) => ("children" in c ? leaves(c.children as ColDef<Row>[]) : [c]));
    const shown = leaves(defs).filter((c) => c.headerName && !c.hide);
    const { head, body } = lineTable(defs, [line], subtotal);
    expect(texts(head[0]!)).toEqual(["ITEM", "BRAND", "MODEL", "CATEGORY", "PRIORITY", "CAR", "EXPECTED", "ACTUAL", "NOTE"]);
    expect(body.map((row) => row.length)).toEqual([shown.length, shown.length]);
    expect(texts(head[1]!)).not.toContain("ALSO FROM");
    expect(texts(lineTable(columns(true), [line], subtotal).head[1]!)).toContain("ALSO FROM");
  });

  it("writes each value as the grid does, and the subtotal last, as a total", () => {
    const { head, body } = lineTable(columns(false), [line], subtotal);
    const expected = texts(head[1]!).slice(0, texts(head[1]!).indexOf("ARRIVAL DATE") + 1);
    const values = texts(body[0]!);
    expect(values.slice(0, 5)).toEqual(["Bearing", "Brand A", "X1", "Components", "High"]);
    expect(Object.fromEntries(expected.map((name, i) => [name, values[6 + i]]))).toEqual({
      QTY: "2", "NET UNIT COST": "50,00 €", "GROSS UNIT COST": "61,00 €", "NET COST": "100,00 €", VAT: "22,00 €", "CASH FROM": "Team's fund",
      "BOUGHT FROM": "Supplier A", "VAT %": "22%", OUTFLOW: "122,00 €", "PURCHASE DATE": "05/10/26", "ARRIVAL DATE": "09/10/26",
    });
    expect(values.at(-1)).toBe("Spare");
    expect(texts(body[1]!)[0]).toBe("Subtotal");
    expect(body[1]!.every((cell) => cell.fill === "total")).toBe(true);
  });
});
