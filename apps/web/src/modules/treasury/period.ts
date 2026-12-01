// The period of a page of the register (docs/registro-di-cassa.md, §4): a calendar year or a season, September to August. Pure, so that
// it can be tried: dates are ISO strings, compared as text.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The twelve months of a period in their order, starting from the month of `from`: Jan…Dec, or Sep…Aug. */
export function monthsOf(from: string): { value: string; label: string }[] {
  const first = Number(from.slice(5, 7)) - 1;
  return MONTHS.map((_, i) => {
    const m = (first + i) % 12;
    return { value: String(m + 1).padStart(2, "0"), label: MONTHS[m]! };
  });
}

/** Whether a day is in the period. */
export const inPeriod = (period: { from: string; to: string }, day: string) => day >= period.from && day <= period.to;

/** The day a new movement starts from: today when it is in the period; the last day of a period gone by, the first of one to come. */
export function startDayOf(period: { from: string; to: string }, today: string): string {
  if (inPeriod(period, today)) return today;
  return today > period.to ? period.to : period.from;
}
