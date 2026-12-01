// The register of the team's money: running balances and the matching of a sheet against it.
// Pure, like the rest of the engine: money in cents, dates as ISO strings. docs/registro-di-cassa.md

/** The key of an account of the register ("cash", "bank", "paypal", or one added in Settings): it never changes, its name does. */
export type CashAccount = string;
/** What each account holds, by key: every account of the register is there, with 0 when it has nothing. */
export type Balances = Record<CashAccount, number>;

export interface RegisterEntry {
  id: number;
  /** The day, YYYY-MM-DD. */
  on: string;
  description: string;
  categoryId: number | null;
  methodId: number | null;
  account: CashAccount;
  /** Positive for money in, negative for money out; never zero. */
  cents: number;
  invoiceChecked: boolean;
  sponsorship: boolean;
}

/** What an account held on 1 January of a year. */
export interface Opening {
  year: number;
  account: CashAccount;
  cents: number;
}

/** Every account with nothing in it. */
export const zeroBalances = (accounts: CashAccount[]): Balances => Object.fromEntries(accounts.map((a) => [a, 0]));

/** The team's money: the accounts that count in the total (the sheet adds the cash box and the bank; Paypal stays apart). */
export const totalOf = (balances: Balances, counted: CashAccount[]): number => counted.reduce((sum, a) => sum + (balances[a] ?? 0), 0);

export interface RegisterRow {
  entry: RegisterEntry;
  /** Every account after this movement. */
  balances: Balances;
}

export interface YearBalances {
  /** What the year before ended with, before the openings typed for this one; null when there is nothing before. */
  carried: Balances | null;
  opening: Balances;
  closing: Balances;
}

export interface Timeline {
  /** The accounts it runs, by key: every balance has them all. */
  accounts: CashAccount[];
  rows: RegisterRow[];
  /** One per year that has an opening or a movement. */
  years: Map<number, YearBalances>;
}

const yearOf = (date: string) => Number(date.slice(0, 4));

/**
 * The running balances of every account, year after year. A year starts from where the year before
 * ended, unless an opening says otherwise for an account. Movements go by day, then by id.
 */
export function registerTimeline(entries: RegisterEntry[], openings: Opening[], accounts: CashAccount[]): Timeline {
  const sorted = [...entries].sort((a, b) => a.on.localeCompare(b.on) || a.id - b.id);
  const yearList = [...new Set([...sorted.map((e) => yearOf(e.on)), ...openings.map((o) => o.year)])].sort((a, b) => a - b);
  const running = zeroBalances(accounts);
  const rows: RegisterRow[] = [];
  const years = new Map<number, YearBalances>();
  for (const [index, year] of yearList.entries()) {
    const carried = index === 0 ? null : { ...running };
    for (const o of openings) if (o.year === year) running[o.account] = o.cents;
    const opening = { ...running };
    for (const entry of sorted.filter((e) => yearOf(e.on) === year)) {
      running[entry.account] = (running[entry.account] ?? 0) + entry.cents;
      rows.push({ entry, balances: { ...running } });
    }
    years.set(year, { carried, opening, closing: { ...running } });
  }
  return { accounts, rows, years };
}

// --- a stretch of the register: a calendar year or a season (September to August) ----------------------------------------------

/** What the last year of the timeline before `year` ended with; zero when there is none. */
function closingBefore(timeline: Timeline, year: number): Balances {
  const before = [...timeline.years.keys()].filter((y) => y < year).sort((a, b) => a - b).at(-1);
  return before === undefined ? zeroBalances(timeline.accounts) : { ...timeline.years.get(before)!.closing };
}

/** What the accounts held after the last movement of the year of `day` that `counts`; before any, what the year started with. */
function balancesWithin(timeline: Timeline, day: string, counts: (on: string) => boolean): Balances {
  const year = yearOf(day);
  const last = timeline.rows.filter((r) => yearOf(r.entry.on) === year && counts(r.entry.on)).at(-1);
  if (last) return { ...last.balances };
  const opened = timeline.years.get(year);
  return opened ? { ...opened.opening } : closingBefore(timeline, year);
}

/** The balances at the end of a day: its movements included. */
export function balancesAtEnd(timeline: Timeline, day: string): Balances {
  return balancesWithin(timeline, day, (on) => on <= day);
}

/** The balances at the start of a day: the openings typed for 1 January count on that day, its movements do not. */
export function balancesAtStart(timeline: Timeline, day: string): Balances {
  if (day.slice(5) === "01-01") {
    const opened = timeline.years.get(yearOf(day));
    return opened ? { ...opened.opening } : closingBefore(timeline, yearOf(day));
  }
  return balancesWithin(timeline, day, (on) => on < day);
}

/**
 * A stretch of the register, from `from` to `to` (both included): what it starts and ends with, and its movements, whose balances are
 * the ones of the whole register. A calendar year or a season are windows on the same chain: a row has the same balances in both.
 */
export function registerWindow(timeline: Timeline, from: string, to: string): { opening: Balances; closing: Balances; rows: RegisterRow[] } {
  return {
    opening: balancesAtStart(timeline, from),
    closing: balancesAtEnd(timeline, to),
    rows: timeline.rows.filter((r) => r.entry.on >= from && r.entry.on <= to),
  };
}

/**
 * What the accounts held at the end of `date`. Null when the register cannot say: it knows nothing
 * before its first opening balance, so a few stray movements of an earlier year do not make a
 * balance, and a BANK written by hand can stay in charge.
 */
export function balancesAt(entries: RegisterEntry[], openings: Opening[], date: string, accounts: CashAccount[]): Balances | null {
  const known = entries.filter((e) => e.on <= date);
  const opened = openings.filter((o) => o.year <= yearOf(date));
  if (opened.length === 0) return null;
  const { years } = registerTimeline(known, opened, accounts);
  const last = [...years.keys()].sort((a, b) => a - b).at(-1);
  return last === undefined ? null : years.get(last)!.closing;
}

// --- the sheet against the register (the import) -----------------------------------------------

/** One row of the sheet, with the Voce and the method as written (the site's lists are looked up by name). */
export interface SheetEntry {
  /** The row of the sheet, to tell the person where a problem is. */
  row: number;
  on: string;
  description: string;
  category: string | null;
  method: string | null;
  account: CashAccount;
  cents: number;
  invoiceChecked: boolean;
}

/** An entry of the register with its Voce and method by name, to compare with the sheet. */
export interface SiteEntry {
  id: number;
  on: string;
  description: string;
  category: string | null;
  method: string | null;
  account: CashAccount;
  cents: number;
  invoiceChecked: boolean;
}

export type ChangedField = "description" | "category" | "method" | "invoiceChecked";

export interface Changed {
  row: number;
  entryId: number;
  fields: ChangedField[];
}

export interface RegisterMatch {
  /** Rows of the sheet that are already in the register, as they are. */
  same: number;
  /** The same movement (day, account, amount) with something written differently. */
  changed: Changed[];
  /** Rows of the sheet (by sheet row) that the register does not have. */
  added: number[];
  /** Entries of the register (by id) that the sheet does not have. */
  onlySite: number[];
}

/** Text compared without caring about case, spaces or the kind of apostrophe. */
export const normalizeText = (text: string | null): string =>
  (text ?? "").toLowerCase().replace(/[’‘`´]/g, "'").replace(/\s+/g, " ").trim();

const sameDay = (r: { on: string; account: string; cents: number }) => `${r.on}|${r.account}|${r.cents}`;
const sameText = (r: { on: string; account: string; cents: number; description: string }) => `${sameDay(r)}|${normalizeText(r.description)}`;

function differences(sheet: SheetEntry, site: SiteEntry): ChangedField[] {
  const fields: ChangedField[] = [];
  if (normalizeText(sheet.description) !== normalizeText(site.description)) fields.push("description");
  if (normalizeText(sheet.category) !== normalizeText(site.category)) fields.push("category");
  if (normalizeText(sheet.method) !== normalizeText(site.method)) fields.push("method");
  if (sheet.invoiceChecked !== site.invoiceChecked) fields.push("invoiceChecked");
  return fields;
}

function take<T>(groups: Map<string, T[]>, key: string, prefer?: (item: T) => boolean): T | undefined {
  const group = groups.get(key);
  if (!group || group.length === 0) return undefined;
  const at = Math.max(0, prefer ? group.findIndex(prefer) : 0);
  return group.splice(at, 1)[0];
}

function grouped<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
  return groups;
}

/**
 * Pairs the rows of a sheet with the entries of the register. First the identical ones (day, account,
 * amount and text), counting repetitions: two fees of the same amount on the same day are two movements.
 * Then, what is left is paired by day, account and amount alone: the same movement written differently.
 * Rows of the sheet without a partner are new; entries without a partner are only in the register.
 */
export function matchRegister(sheet: SheetEntry[], site: SiteEntry[]): RegisterMatch {
  const result: RegisterMatch = { same: 0, changed: [], added: [], onlySite: [] };
  const byText = grouped([...site].sort((a, b) => a.id - b.id), sameText);
  const left: SheetEntry[] = [];

  for (const row of sheet) {
    const partner = take(byText, sameText(row), (s) => differences(row, s).length === 0);
    if (!partner) left.push(row);
    else {
      const fields = differences(row, partner);
      if (fields.length === 0) result.same += 1;
      else result.changed.push({ row: row.row, entryId: partner.id, fields });
    }
  }

  const remaining = [...byText.values()].flat().sort((a, b) => a.id - b.id);
  const byDay = grouped(remaining, sameDay);
  for (const row of left) {
    const partner = take(byDay, sameDay(row));
    if (partner) result.changed.push({ row: row.row, entryId: partner.id, fields: differences(row, partner) });
    else result.added.push(row.row);
  }
  result.onlySite = [...byDay.values()].flat().map((s) => s.id).sort((a, b) => a - b);
  return result;
}
