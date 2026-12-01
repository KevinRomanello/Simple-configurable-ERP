import { Chips } from "../../core/Chips";
import { useBrowserChoice } from "../../core/useBrowserChoice";

// The way a page of the register divides it (docs/registro-di-cassa.md, §4): by calendar year, as the sheet of the treasury, or by the
// season chosen in the site, September to August. Kept in this browser, each page on its own.

export type PeriodBy = "year" | "season";

/** The choice of a page: `key` is where this browser keeps it. */
export const usePeriodChoice = (key: string) => useBrowserChoice<PeriodBy>(key, ["year", "season"]);

export function PeriodChoice({ value, onChange }: { value: PeriodBy; onChange: (by: PeriodBy) => void }) {
  return <Chips label="Period" value={value} onChange={onChange} options={[{ value: "year", label: "Calendar year" }, { value: "season", label: "Sep–Aug" }]} />;
}
