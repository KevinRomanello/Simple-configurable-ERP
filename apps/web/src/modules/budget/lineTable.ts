import type { ColDef, ColGroupDef } from "ag-grid-community";
import { isNumericClass, tableOfColumns, type ExportColumn, type Table } from "../../core/export/table";
import type { Row } from "./areaColumns";

/** What a column of the grid shows of a row, worked out without a grid: its value, as the column writes it. */
function textOf(column: ColDef<Row>, row: Row): string {
  const params = { data: row, node: { rowPinned: "isSubtotal" in row ? "bottom" : null } };
  const value = typeof column.valueGetter === "function" ? column.valueGetter(params as never) : null;
  const shown = typeof column.valueFormatter === "function" ? column.valueFormatter({ ...params, value } as never) : value;
  return String(shown ?? "");
}

/**
 * The table of a project with every column of the grid, made from their definitions: the Download of the compact view, where no grid is
 * drawn, gives the same file as «All columns» with both phases.
 */
export function lineTable(columns: (ColDef<Row> | ColGroupDef<Row>)[], lines: Row[], subtotal: Row): Table {
  const leaves = columns.flatMap((c): ExportColumn<Row>[] => {
    const group = "children" in c ? (c.headerName ?? "") : "";
    const inside = ("children" in c ? c.children : [c]) as ColDef<Row>[];
    return inside
      .filter((leaf) => leaf.hide !== true && (leaf.headerName ?? "") !== "")
      .map((leaf) => ({ header: leaf.headerName!, group, numeric: isNumericClass(leaf.cellClass), text: (row) => textOf(leaf, row) }));
  });
  return tableOfColumns(leaves, lines, [subtotal]);
}
