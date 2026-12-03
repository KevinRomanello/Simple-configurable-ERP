import type { Area } from "../../platform/types";
import type { Resolved } from "../../core/export/types";
import { tableOfColumns, type ExportColumn } from "../../core/export/table";
import { money, moneyE4, quantity } from "../../core/format";
import type { ItemRow, ItemType, TypeParam } from "./types";

// The Download of INVENTORY by type (docs/inventario.md, §24): a sheet for each type that has items, with the parameters of the type as
// columns, the items of that type only (an op-amp is in «IC › Op-amp», not in «IC»), by name; the items without a type last.

const column = (header: string, text: (r: ItemRow) => string, numeric = false): ExportColumn<ItemRow> => ({ header, group: "", numeric, text });

/** What is written in a parameter as the sheet holds it: a number as a number (in the unit of its heading), a link as its address. */
function paramText(param: TypeParam, value: string | boolean | undefined): string {
  if (value === undefined) return "";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (param.kind !== "number") return value;
  const [whole = "0", fraction] = value.replace("-", "").split(".");
  return `${value.startsWith("-") ? "-" : ""}${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}${fraction ? `,${fraction}` : ""}`;
}

function columnsOf(params: TypeParam[], areas: Area[]): ExportColumn<ItemRow>[] {
  return [
    column("ITEM", (r) => r.name),
    column("BRAND", (r) => r.brand ?? ""),
    column("MODEL", (r) => r.model ?? ""),
    column("CODE", (r) => r.code ?? ""),
    column("AREA", (r) => areas.find((a) => a.id === r.areaId)?.name ?? ""),
    ...params.map((p) => column((p.unit ? `${p.name} (${p.unit})` : p.name).toUpperCase(), (r) => paramText(p, r.values[p.id]), p.kind === "number")),
    column("ON THE SHELF", (r) => quantity(r.onHandMilli), true),
    column("UNIT", (r) => r.unit),
    column("UNIT PRICE", (r) => (r.unitE4 === null ? "" : moneyE4(r.unitE4))),
    column("VALUE", (r) => (r.valueCents === null ? "" : money(r.valueCents))),
    column("WHERE", (r) => r.places.join(", ")),
  ];
}

/** A sheet for each type with items, in the order of the tree, and one for the items without a type. */
export function typeSheets(items: ItemRow[], types: ItemType[], areas: Area[]): Resolved[] {
  const byName = (a: ItemRow, b: ItemRow) => a.name.localeCompare(b.name, "it");
  const groups = [
    ...types.map((t) => ({ title: t.path, params: t.params, rows: items.filter((i) => i.typeId === t.id) })),
    { title: "No type", params: [] as TypeParam[], rows: items.filter((i) => i.typeId === null) },
  ];
  return groups
    .filter((g) => g.rows.length > 0)
    .map((g) => ({ title: g.title, collected: { kind: "table", table: tableOfColumns(columnsOf(g.params, areas), [...g.rows].sort(byName), []) } }));
}
