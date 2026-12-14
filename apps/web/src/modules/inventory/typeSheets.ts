import type { Area } from "../../platform/types";
import type { Resolved } from "../../core/export/types";
import { tableOfColumns, type ExportColumn, type Table } from "../../core/export/table";
import { money, moneyE4, quantity } from "../../core/format";
import { HAZARDS } from "./inventory";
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

/** Everything the list knows of an item. `types`: for a table of items of several types, which needs to say which. */
function columnsOf(params: TypeParam[], areas: Area[], types?: ItemType[]): ExportColumn<ItemRow>[] {
  return [
    column("ITEM", (r) => r.name),
    column("BRAND", (r) => r.brand ?? ""),
    column("MODEL", (r) => r.model ?? ""),
    column("CODE", (r) => r.code ?? ""),
    ...(types ? [column("TYPE", (r) => types.find((t) => t.id === r.typeId)?.path ?? "")] : []),
    column("AREA", (r) => areas.find((a) => a.id === r.areaId)?.name ?? ""),
    ...params.map((p) => column((p.unit ? `${p.name} (${p.unit})` : p.name).toUpperCase(), (r) => paramText(p, r.values[p.id]), p.kind === "number")),
    column("ON THE SHELF", (r) => quantity(r.onHandMilli), true),
    column("UNIT", (r) => r.unit),
    column("BOUGHT", (r) => (r.origin === "made" ? "" : quantity(r.boughtMilli)), true),
    column("UNIT PRICE", (r) => (r.unitE4 === null ? "" : moneyE4(r.unitE4))),
    column("VALUE", (r) => (r.valueCents === null ? "" : money(r.valueCents))),
    column("WHERE", (r) => r.places.join(", ")),
    column("HAZARDS", (r) => HAZARDS.filter((h) => r[h.key]).map((h) => h.label).join(", ")),
  ];
}

/** The items of the page in their order, with every column whatever the page shows. */
export const itemsTable = (items: ItemRow[], params: TypeParam[], types: ItemType[], areas: Area[]): Table => tableOfColumns(columnsOf(params, areas, types), items, []);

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
