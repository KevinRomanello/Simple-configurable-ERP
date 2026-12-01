import { today } from "../../core/today";
import { getCurrentSeason } from "../../platform/seasons/seasons.service";

// The stretch of the register a page shows (docs/registro-di-cassa.md, §4): a calendar year, as the sheet of the treasury, or the season
// chosen in the site (September to August). The balances run through the whole register either way: a period is only a window on it.

export interface Period {
  by: "year" | "season";
  /** "2026", or the name of the season, "2026-2027". */
  name: string;
  from: string;
  to: string;
}

/** The period asked for: a calendar year (default: this one), or the season chosen in the site. */
export async function periodOf(query: { by?: "year" | "season"; year?: number }): Promise<Period> {
  if (query.by === "season") {
    const season = await getCurrentSeason();
    return { by: "season", name: season.name, from: season.startsOn, to: season.endsOn };
  }
  const year = query.year ?? Number(today().slice(0, 4));
  return { by: "year", name: String(year), from: `${year}-01-01`, to: `${year}-12-31` };
}
