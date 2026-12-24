// The shapes of the answers of treasury (split from api/types.ts in G7: docs/moduli-architettura.md, §7.1).
import type { CashScope, StatementRow } from "@erp/calc";

/** GET /api/treasury/statement: the financial statement of a calendar year (the table of the sheet). */
/** The stretch of the register a page shows: a calendar year, or the season chosen in the site (September to August). */
export interface Period {
  by: "year" | "season";
  /** "2026", or the name of the season, "2026-2027". */
  name: string;
  from: string;
  to: string;
}
export interface Statement {
  period: Period;
  /** The calendar years of the register, the current one included, newest first. */
  years: number[];
  rows: StatementRow[];
}
// --- the register of the team's money (docs/registro-di-cassa.md) -----------------------------------

/** The key of an account ("cash", "bank", "paypal", or one added in Settings): it never changes, the name does. */
export type CashAccount = string;
/** What each account holds, by key: every account of the register is there. */
export type CashBalances = Record<CashAccount, number>;
/** An account as the register gives it: `shown` when its columns are in the period (an open one, or a closed one with something there). */
export interface RegisterAccount {
  id: number;
  key: CashAccount;
  name: string;
  /** It is part of the total and of the BANK of CASH FLOW. */
  inTotal: boolean;
  /** Not offered any more for a new movement. */
  closed: boolean;
  shown: boolean;
}
/** An account as Settings lists it: with how many movements and opening balances use it, and whether it has the newest money in or out. */
export interface CashAccountItem extends Omit<RegisterAccount, "shown"> {
  usedBy: number;
  lastIn: boolean;
  lastOut: boolean;
}
/** A Voce or a payment method, as Settings and the register form list them. */
export interface CashListItem {
  id: number;
  name: string;
  usedBy: number;
  /** Voci only: money in on it is sponsorship unless the movement says otherwise. */
  sponsorship?: boolean;
  /** Voci only: where its money counts (on a budget line, in the derived area, or nowhere). */
  scope?: CashScope;
}
export interface CashEntryRow {
  id: number;
  on: string;
  description: string;
  categoryId: number | null;
  methodId: number | null;
  account: CashAccount;
  /** Positive for money in, negative for money out. */
  cents: number;
  invoiceChecked: boolean;
  sponsorship: boolean;
  /** Every account after this movement, and the total of cassa and banca. */
  balances: CashBalances;
  total: number;
  /** The expected inflow this movement received. */
  inflow: { id: number; sourceName: string } | null;
  /** The lines of the budget this payment paid, and how much of each. */
  lines: { lineId: number; item: string; cents: number }[];
}
/** GET /api/treasury/register */
/** A row of the balances among the movements: the start of the period, or a 1 January inside it with an opening typed. */
export interface OpeningRow {
  on: string;
  balances: CashBalances;
  total: number;
  /** Which accounts have an opening typed on that day; null when none can be typed there (the start of a season). */
  typed: Record<CashAccount, boolean> | null;
  /** For the typed accounts, how much they differ from where the year before ended; null when none does. */
  gap: Partial<CashBalances> | null;
}
export interface CashRegister {
  period: Period;
  /** The calendar years of the register: this one, the ones with data, the ones added; newest first. */
  years: number[];
  /** Every account, in the order of Settings. */
  accounts: RegisterAccount[];
  /** In the order they go among the movements: the start of the period first. */
  openings: OpeningRow[];
  closing: CashBalances;
  total: { opening: number; closing: number };
  /** The year shown was added by hand and has nothing in it: it can be taken away. */
  removable: boolean;
  entries: CashEntryRow[];
}
/** What the form of a movement sends: the amount typed positive, the direction apart. */
export interface CashEntryBody {
  on: string;
  description: string;
  categoryId: number | null;
  methodId: number | null;
  account: CashAccount;
  direction: "in" | "out";
  amount: string;
  invoiceChecked: boolean;
  sponsorship: boolean;
}
/** POST /api/treasury/import/preview: what the sheet holds against what the register holds, nothing saved. */
export interface ImportPreview {
  year: number;
  /** The columns of the balances: the accounts of the register, then the titles of the sheet that are none of them (key "new:<title>"). */
  accounts: { key: string; name: string }[];
  /** Titles of the sheet that are no account of the register by name: they are mapped to one, or created. */
  unknownAccounts: { name: string; rows: number }[];
  years: { year: number; rows: number }[];
  rows: { total: number; used: number; outsideYear: number };
  outside: { row: number; on: string; description: string; account: CashAccount; cents: number }[];
  /** What the rows of other years add to each account: left out, the balances part from the sheet's by this. */
  outsideEffect: CashBalances;
  same: number;
  changed: { row: number; entryId: number; fields: string[]; description: string; siteDescription: string }[];
  changedCount: number;
  added: { row: number; on: string; description: string; account: CashAccount; cents: number }[];
  addedCount: number;
  onlySite: number;
  tied: { kept: number; lost: { id: number; on: string; description: string; account: string; cents: number }[] };
  noCategory: number;
  unknownCategories: { name: string; rows: number }[];
  unknownMethods: { name: string; rows: number }[];
  sponsorshipAdded: number;
  balances: { sheet: CashBalances; site: CashBalances };
  hasOpening: boolean;
}
/** POST /api/treasury/import */
export interface ImportResult {
  mode: "add" | "replace";
  year: number;
  added: number;
  deleted: number;
  updated: number;
  kept: number;
  openings: number;
}
/** What is sent to check or apply a sheet: the rows already read, and how to treat them. */
export interface ImportBody {
  sheetName: string;
  /** The opening balances by the title of the columns of each account. */
  opening: { label: string | null; cents: Record<string, number> } | null;
  /** `account` is the title of the columns of the account in the sheet ("Cassa contanti"). */
  rows: { row: number; on: string; description: string; category: string | null; method: string | null; invoiceChecked: boolean; account: string; cents: number }[];
  year?: number;
  /** Rows of another year: left out, loaded in their own year, or counted in the year of the sheet. */
  outside: "skip" | "own" | "year";
  /** For a title that is no account of the register: the key of the account it is, or "new" to create it. */
  accountMap: Record<string, string>;
}
export interface ApplyBody extends ImportBody {
  mode: "add" | "replace";
  confirmYear?: number;
  updateChanged: boolean;
  /** For a Voce or a method the site does not have: the id of one it has to use instead (none: create it). */
  categoryMap: Record<string, number | null>;
  methodMap: Record<string, number | null>;
}
