import type { InflowVat } from "./cash";
import type { CalcLine } from "./lines";

/** Money about to move: a purchase, an expected inflow, the VAT the team owes. */
export interface Upcoming {
  date: string;
  kind: "purchase" | "inflow" | "vat";
  /** The item, or who the money comes from; empty for the VAT, which is one sum per day. */
  label: string;
  /** Negative: money out. */
  cents: number;
  /** The area and the line of a purchase. */
  areaCode: string | null;
  lineId: number | null;
}

/**
 * What is coming from `today` on, the nearest first (HOME, docs/stile-interfaccia.md). A purchase not yet in ACTUAL counts its
 * expected outflow; one in ACTUAL, what is left to pay without the VAT, which is summed by the day it is due.
 */
export function upcoming(
  lines: CalcLine[],
  expected: { name: string; cents: number; date: string | null }[],
  inflowVat: InflowVat[],
  today: string,
): Upcoming[] {
  const list: Upcoming[] = [];
  const vat = new Map<string, number>();
  const owe = (date: string | null, cents: number) => {
    if (date !== null && date >= today && cents > 0) vat.set(date, (vat.get(date) ?? 0) + cents);
  };
  for (const line of lines) {
    const bought = line.actual.figures !== null;
    const { purchaseDate, unpaidFundCents, amounts } = bought ? line.actual : line.estimate;
    const cents = bought ? unpaidFundCents : amounts.outflowCents;
    if (purchaseDate !== null && purchaseDate >= today && cents > 0) {
      list.push({ date: purchaseDate, kind: "purchase", label: line.item, cents: -cents, areaCode: line.areaCode, lineId: line.id });
    }
    if (bought) owe(line.actual.vatDueDate, line.actual.unpaidVatCents);
  }
  for (const v of inflowVat) owe(v.dueDate, v.cents);
  for (const i of expected) {
    if (i.date !== null && i.date >= today) list.push({ date: i.date, kind: "inflow", label: i.name, cents: i.cents, areaCode: null, lineId: null });
  }
  for (const [date, cents] of vat) list.push({ date, kind: "vat", label: "", cents: -cents, areaCode: null, lineId: null });
  return list.sort((a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label));
}
