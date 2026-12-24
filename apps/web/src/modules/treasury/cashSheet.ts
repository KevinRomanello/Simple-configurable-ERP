import type { CellValue, Workbook, Worksheet } from "exceljs";

// Reading the sheet of the treasury ("2026_Registro cassa.xlsx") in the browser: what the rows of its
// sheet "movimenti cassa e banca" say, as plain data for the API. Formulas are not followed (the
// balances are worked out again by the site); their saved results are only used to check them. An account is named by the title above
// its columns, or by the column before Entrate that says it row by row («Banca» holds the movements of two banks), as written: the API
// finds the account of the register by it. docs/registro-di-cassa.md

export interface SheetRow {
  /** The row of the sheet, to say where a problem is. */
  row: number;
  on: string;
  description: string;
  category: string | null;
  method: string | null;
  invoiceChecked: boolean;
  /** What names its account: the column of the accounts under the title ("Alto Garda"), else the title itself ("Cassa contanti"). */
  account: string;
  /** Positive for money in, negative for money out. */
  cents: number;
}

export interface SheetProblem {
  row: number;
  message: string;
}

/** The first row where the balance saved in the sheet is not the one its own movements give. */
export interface BalanceMismatch {
  /** The title of the account. */
  account: string;
  row: number;
  sheetCents: number;
  computedCents: number;
}

export interface SheetRead {
  sheetName: string;
  /** The row of the opening balances ("saldo al 01/01/2025"), by the title of each account. */
  opening: { label: string | null; cents: Record<string, number> } | null;
  /** The titles that hold several accounts, and the one that takes the opening balance written for all of them. */
  shared: { title: string; accounts: string[]; opening: string }[];
  rows: SheetRow[];
  /** Rows that were read but cannot be a movement; they are left out. */
  problems: SheetProblem[];
  mismatches: BalanceMismatch[];
  /** Rows with nothing in them (the formulas dragged down the sheet). */
  emptyRows: number;
  /** Text written beside the table, which is not data. */
  notes: string[];
}

export const REGISTER_SHEET = "movimenti cassa e banca";

type Plain = string | number | boolean | Date | null;

/** What a cell shows: the saved result of a formula, the text of a link or a rich text. */
function plain(value: CellValue | undefined): Plain {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value;
  if (typeof value !== "object") return value;
  if ("result" in value) return plain(value.result as CellValue);
  if ("richText" in value) return value.richText.map((part) => part.text).join("");
  if ("text" in value) return String(value.text);
  return null;
}

const text = (value: Plain): string => (value === null || value instanceof Date ? "" : String(value).trim());
const key = (value: Plain) => text(value).toLowerCase().replace(/\s+/g, " ");

/** A day as YYYY-MM-DD: a date cell, a text written as 2026-01-02 or as 02/01/2026. */
export function dayOf(value: Plain): string | null {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const written = text(value);
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(written);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const italian = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(written);
  return italian ? `${italian[3]}-${italian[2]!.padStart(2, "0")}-${italian[1]!.padStart(2, "0")}` : null;
}

/** Euros as written in the sheet to cents; null when it is not a number or has more than two decimals. */
export function centsOf(value: number): number | null {
  const cents = Math.round(value * 100);
  return Math.abs(value * 100 - cents) < 1e-6 ? cents : null;
}

/** The columns Entrate, Uscite and Progressivo of an account, under its title. */
interface AccountColumns {
  title: string | null;
  /** The column that says, row by row, which account of this title a movement is of; 0 when the title is the account. */
  name: number;
  in: number;
  out: number;
  balance: number;
  /** Why its movements are not loaded: it has no title, or the same title as other columns. Never an account by position. */
  problem: string | null;
}

interface Columns {
  header: number;
  on: number;
  description: number;
  category: number;
  method: number;
  invoice: number;
  last: number;
  accounts: AccountColumns[];
}

/** The headings that are not the column of the accounts of a title. */
const KNOWN = new Set(["data", "descrizione", "voce", "metodo di pagamento", "check fattura", "entrate", "uscite", "progressivo", "progressivo cumulato"]);

/** The columns by their headings (Data, Descrizione, Voce... and the Entrate / Uscite / Progressivo of each account). */
function findColumns(sheet: Worksheet): Columns | null {
  for (let r = 1; r <= Math.min(30, sheet.rowCount); r++) {
    const headings = new Map<number, string>();
    for (let c = 1; c <= sheet.columnCount; c++) {
      const heading = key(plain(sheet.getRow(r).getCell(c).value));
      if (heading !== "") headings.set(c, heading);
    }
    const at = (name: string) => [...headings.entries()].find(([, h]) => h === name)?.[0];
    const on = at("data");
    const description = at("descrizione");
    if (on === undefined || description === undefined) continue;
    // each account: Entrate, Uscite and Progressivo under the title written above them
    const above = (c: number) => text(plain(sheet.getRow(r - 1).getCell(c).value));
    const groups = [...headings.entries()]
      .filter(([, h]) => h === "entrate")
      .map(([c]) => {
        const before = headings.get(c - 1);
        const name = before !== undefined && !KNOWN.has(before) ? c - 1 : 0;
        // the title is over the first column of its account, which is then the one of the names
        return { c, name, title: above(c) || (name > 0 ? above(name) : "") || null };
      });
    const twice = (title: string) => groups.filter((g) => g.title !== null && key(g.title) === key(title)).length > 1;
    const problemOf = (c: number, title: string | null) =>
      title === null ? `The columns Entrate, Uscite and Progressivo at column ${c} have no account written above them` : twice(title) ? `Two accounts are called «${title}»` : null;
    return {
      header: r,
      on,
      description,
      category: at("voce") ?? 0,
      method: at("metodo di pagamento") ?? 0,
      invoice: at("check fattura") ?? 0,
      last: Math.max(...headings.keys()),
      accounts: groups.map(({ c, name, title }) => ({ title, name, in: c, out: c + 1, balance: c + 2, problem: problemOf(c, title) })),
    };
  }
  return null;
}

/**
 * One opening balance is written for all the accounts of a title: it is of the first one that has a movement, the one there was when the
 * year began. The others start from zero (a new bank is filled by a transfer, which is a movement).
 */
function splitOpening(read: SheetRead, title: string, accounts: string[]) {
  const [first] = accounts;
  if (first === undefined) return;
  read.shared.push({ title, accounts, opening: first });
  if (read.opening === null) return;
  const { [title]: whole = 0, ...others } = read.opening.cents;
  read.opening.cents = { ...others, ...Object.fromEntries(accounts.map((a) => [a, a === first ? whole : 0])) };
}

/** The movements of a sheet of the register. Null if the sheet has no heading with Data and Descrizione. */
export function readRegisterSheet(sheet: Worksheet): SheetRead | null {
  const cols = findColumns(sheet);
  if (!cols) return null;
  const read: SheetRead = { sheetName: sheet.name, opening: null, shared: [], rows: [], problems: [], mismatches: [], emptyRows: 0, notes: [] };
  // an account without a title, or with the title of another, is told once: its movements are not loaded
  for (const a of cols.accounts) if (a.problem) read.problems.push({ row: cols.header - 1, message: `${a.problem}: their movements are not loaded` });
  const good = cols.accounts.filter((a): a is AccountColumns & { title: string } => a.problem === null);
  const running: Record<string, number> = Object.fromEntries(good.map((a) => [a.title, 0]));
  // the accounts written under a title, each as it is written the first time ("alto garda" is «Alto Garda»)
  const named = new Map(good.filter((a) => a.name > 0).map((a) => [a.title, new Map<string, string>()]));

  for (let r = cols.header + 1; r <= sheet.rowCount; r++) {
    const line = sheet.getRow(r);
    const value = (_row: number, c: number) => (c > 0 ? plain(line.getCell(c).value) : null);
    // text beside the table is a note of the person who keeps the sheet, not data
    line.eachCell({ includeEmpty: false }, (cell, c) => {
      const note = c > cols.last ? text(plain(cell.value)) : "";
      if (note !== "" && read.notes.length < 30) read.notes.push(`${cell.address}: ${note.slice(0, 200)}`);
    });

    const on = dayOf(value(r, cols.on));
    const description = text(value(r, cols.description));
    const amounts = cols.accounts.map((a) => ({ columns: a, in: value(r, a.in), out: value(r, a.out) }));
    const hasAmount = amounts.some((a) => [a.in, a.out].some((v) => v !== null && text(v) !== ""));
    const category = text(value(r, cols.category));

    if (on === null && /^saldo/i.test(description) && read.opening === null) {
      const cents: Record<string, number> = {};
      for (const a of good) {
        const saved = value(r, a.balance);
        cents[a.title] = typeof saved === "number" ? (centsOf(saved) ?? 0) : 0;
      }
      read.opening = { label: description, cents };
      Object.assign(running, cents);
      continue;
    }
    if (on === null && description === "" && category === "" && !hasAmount) {
      read.emptyRows += 1;
      continue;
    }
    const problem = (message: string) => read.problems.push({ row: r, message });
    if (on === null) {
      problem("The movement has no date");
      continue;
    }

    const used: { columns: AccountColumns; cents: number }[] = [];
    let unreadable = false;
    for (const a of amounts) {
      for (const [side, v] of [["in", a.in], ["out", a.out]] as const) {
        if (v === null || text(v) === "") continue;
        const cents = typeof v === "number" ? centsOf(v) : null;
        if (cents === null) {
          problem(`The ${side === "in" ? "Entrate" : "Uscite"} of ${a.columns.title ?? `column ${a.columns.in}`} is not a number with at most two decimals`);
          unreadable = true;
        } else if (cents !== 0) {
          used.push({ columns: a.columns, cents: side === "in" ? cents : -cents });
        }
      }
    }
    if (unreadable) continue;
    if (used.length === 0) {
      problem("The movement has no amount");
      continue;
    }
    if (used.length > 1) {
      problem("The movement has more than one amount (two accounts, or money in and out together)");
      continue;
    }

    const { columns, cents } = used[0]!;
    if (columns.problem !== null || columns.title === null) {
      problem(`The movement is in columns without an account of their own (${columns.problem})`);
      continue;
    }
    running[columns.title] = (running[columns.title] ?? 0) + cents;
    const written = text(value(r, columns.name)) || columns.title;
    const spelled = named.get(columns.title);
    if (spelled && !spelled.has(key(written))) spelled.set(key(written), written);
    const account = spelled?.get(key(written)) ?? written;
    read.rows.push({
      row: r,
      on,
      description: description.slice(0, 2_000),
      category: category === "" ? null : category,
      method: text(value(r, cols.method)) === "" ? null : text(value(r, cols.method)),
      invoiceChecked: value(r, cols.invoice) === true,
      account,
      cents,
    });
    // the balance the sheet saved against the one its own movements give, the first time they part
    for (const a of good) {
      const saved = value(r, a.balance);
      if (typeof saved !== "number" || read.mismatches.some((m) => m.account === a.title)) continue;
      const sheetCents = centsOf(saved);
      const computed = running[a.title] ?? 0;
      if (sheetCents !== null && sheetCents !== computed) read.mismatches.push({ account: a.title, row: r, sheetCents, computedCents: computed });
    }
  }
  for (const [title, spelled] of named) splitOpening(read, title, [...spelled.values()]);
  return read;
}

/** The sheet of the register in a file: the one called "movimenti cassa e banca", else the first that has the headings. */
export async function readRegisterFile(file: Blob): Promise<SheetRead> {
  const module = await import("exceljs");
  const ExcelJS = module.default ?? module;
  const workbook: Workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await file.arrayBuffer());
  const sheets = [...workbook.worksheets].sort((a, b) => Number(b.name.toLowerCase() === REGISTER_SHEET) - Number(a.name.toLowerCase() === REGISTER_SHEET));
  for (const sheet of sheets) {
    const found = readRegisterSheet(sheet);
    if (found) return found;
  }
  throw new Error('No sheet of this file has the headings of the register (Data, Descrizione, Voce, Entrate, Uscite...). Is it the sheet "movimenti cassa e banca"?');
}
