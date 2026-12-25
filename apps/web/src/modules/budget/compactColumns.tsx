import { money, quantity } from "../../core/format";
import type { CalcLine, Phase } from "../../core/calcTypes";
import type { SortValue } from "../../core/sort";
import { lineState } from "./lineState";

/** What the compact view can show of a line. */
export type CompactColumnId = "item" | "brand" | "model" | "estimate.quantity" | "estimate.outflow" | "actual.quantity" | "actual.outflow" | "state";

/** What the site knows about the purchases, for their state: their payment (the treasury) and their arrival (the inventory). */
export interface Known {
  payments: boolean;
  arrivals: boolean;
}

export interface CompactColumn {
  header: string;
  /** The phase it belongs to: its columns are side by side, under the name of the phase. */
  phase?: Phase;
  num?: boolean;
  text: (line: CalcLine, known: Known) => string;
  sort: (line: CalcLine, known: Known) => SortValue;
}

const quantityColumn = (phase: Phase): CompactColumn => ({
  header: "QTY",
  phase,
  num: true,
  text: (l) => (l[phase].figures ? quantity(l[phase].figures.quantityMilli) : ""),
  sort: (l) => l[phase].figures?.quantityMilli ?? null,
});

const outflowColumn = (phase: Phase): CompactColumn => ({
  header: "OUTFLOW",
  phase,
  num: true,
  // like the sheet: zero is blank
  text: (l) => money(l[phase].amounts.outflowCents, true),
  sort: (l) => l[phase].amounts.outflowCents || null,
});

const COLUMNS: Record<CompactColumnId, CompactColumn> = {
  item: { header: "ITEM", text: (l) => l.item, sort: (l) => l.item },
  brand: { header: "BRAND", text: (l) => (l.offShelf ? "" : (l.brand ?? "")), sort: (l) => (l.offShelf ? null : l.brand) },
  model: { header: "MODEL", text: (l) => (l.offShelf ? "" : (l.model ?? "")), sort: (l) => (l.offShelf ? null : l.model) },
  "estimate.quantity": quantityColumn("estimate"),
  "estimate.outflow": outflowColumn("estimate"),
  "actual.quantity": quantityColumn("actual"),
  "actual.outflow": outflowColumn("actual"),
  state: {
    header: "STATE",
    // drawn as labels; sorted so that the same states are together
    text: () => "",
    sort: (l, known) => lineState(l, known).map((s) => s.value).join(", "),
  },
};

/** The columns of the compact view of the budget, in their order: the name of a line, its totals and its quantities (the rest of a line opens on a click). */
export function compactColumnIds(): CompactColumnId[] {
  // HARDCODED: which columns the compact view shows and in which order (one day configurable, see docs/todo.md)
  return ["item", "brand", "model", "estimate.quantity", "estimate.outflow", "actual.quantity", "actual.outflow", "state"];
}

export const compactColumn = (id: CompactColumnId): CompactColumn => COLUMNS[id];
