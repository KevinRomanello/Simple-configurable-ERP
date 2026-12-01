import type { CalcLine } from "../../core/calcTypes";
import { arrivalTitle } from "./arrivalTitle";

/** Where a line stands, as a label (docs/etichette.md): its kind, its value, and what it means. */
export interface LineState {
  kind: "line" | "payment" | "arrival";
  value: string;
  title: string;
}

/**
 * Where a line of the budget stands: planned, or bought and then, for what the site knows about it, whether the team has paid it (the
 * treasury, as in TO PAY) and whether it has arrived (the inventory, as in PENDING). What a sponsor pays in full has no payment to show.
 */
export function lineState(line: CalcLine, known: { payments: boolean; arrivals: boolean }): LineState[] {
  const bought = line.actual;
  if (!bought.figures || bought.figures.quantityMilli === 0) return [{ kind: "line", value: "planned", title: "Not bought yet" }];
  const states: LineState[] = [];
  const owedCents = bought.teamFundCents + bought.teamVatCents;
  if (known.payments && owedCents > 0) {
    if (bought.unpaidFundCents + bought.unpaidVatCents <= 0) states.push({ kind: "payment", value: "paid", title: "The team has paid its part" });
    else if (bought.paidCents > 0) states.push({ kind: "payment", value: "partial", title: "The team has paid part of it: the rest is in TO PAY" });
    else states.push({ kind: "payment", value: "due", title: "The team still has to pay it: it is in TO PAY" });
  }
  const { status } = line.arrival;
  if (known.arrivals && status !== "planned") states.push({ kind: "arrival", value: status, title: arrivalTitle[status] });
  return states.length > 0 ? states : [{ kind: "line", value: "bought", title: "It has an ACTUAL quantity" }];
}
