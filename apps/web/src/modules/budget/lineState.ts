import type { CalcLine } from "../../core/calcTypes";
import { arrivalTitle } from "./arrivalTitle";

/** Where a line stands, as a pill: its word, its colour (a class of `.pill`) and what it means. */
export interface LineState {
  key: string;
  label: string;
  tone: string;
  title: string;
}

/**
 * Where a line of the budget stands: planned, or bought and then, for what the site knows about it, whether the team has paid it (the
 * treasury, as in TO PAY) and whether it has arrived (the inventory, as in PENDING). What a sponsor pays in full has no payment to show.
 */
export function lineState(line: CalcLine, known: { payments: boolean; arrivals: boolean }): LineState[] {
  const bought = line.actual;
  if (!bought.figures || bought.figures.quantityMilli === 0) {
    return [{ key: "planned", label: "Planned", tone: "teal", title: "Not bought yet" }];
  }
  const states: LineState[] = [];
  const owedCents = bought.teamFundCents + bought.teamVatCents;
  if (known.payments && owedCents > 0) {
    if (bought.unpaidFundCents + bought.unpaidVatCents <= 0) states.push({ key: "paid", label: "Paid", tone: "Low", title: "The team has paid its part" });
    else if (bought.paidCents > 0) states.push({ key: "part-paid", label: "Part paid", tone: "Medium", title: "The team has paid part of it: the rest is in TO PAY" });
    else states.push({ key: "to-pay", label: "To pay", tone: "Medium", title: "The team still has to pay it: it is in TO PAY" });
  }
  if (known.arrivals && line.arrival.status !== "planned") {
    const { status } = line.arrival;
    states.push({ key: `arrival-${status}`, label: ARRIVAL_WORD[status], tone: `arrival-${status}`, title: arrivalTitle[status] });
  }
  return states.length > 0 ? states : [{ key: "bought", label: "Bought", tone: "teal", title: "It has an ACTUAL quantity" }];
}

/** The same words as the pill of ARRIVED (ArrivalPill), with the capital the other states have. */
const ARRIVAL_WORD: Record<Exclude<CalcLine["arrival"]["status"], "planned">, string> = {
  ordered: "Pending",
  partial: "Partial",
  received: "Arrived",
  over: "Too many",
};
