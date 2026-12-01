// The calls of treasury to the API (split from api/client.ts in G7: docs/moduli-architettura.md, §7.1).
import { del, get, patch, post, put } from "../../core/api";
import type { CashScope } from "../../core/calcTypes";
import type { ApplyBody, CashAccount, CashAccountItem, CashEntryBody, CashListItem, CashRegister, ImportBody, ImportPreview, ImportResult, Statement } from "./types";

/** What a page asks for: a calendar year (default: this one) or the season chosen in the site. */
export interface PeriodAsked {
  by?: "year" | "season";
  year?: number;
}
const periodQuery = ({ by, year }: PeriodAsked) => (by === "season" ? "?by=season" : year ? `?year=${year}` : "");

export const treasuryApi = {
  // the register of the team's money (treasury and admins)
  cashRegister: (period: PeriodAsked = {}) => get<CashRegister>(`/treasury/register${periodQuery(period)}`),
  createCashEntry: (body: CashEntryBody) => post("/treasury/entries", body),
  updateCashEntry: (id: number, body: Partial<CashEntryBody>) => patch(`/treasury/entries/${id}`, body),
  deleteCashEntry: (id: number) => del(`/treasury/entries/${id}`),
  /** FINANCIAL STATEMENT: the table of income and costs of a period, as the sheet of the treasury works it out. */
  cashStatement: (period: PeriodAsked = {}) => get<Statement>(`/treasury/statement${periodQuery(period)}`),
  /** A year of the register added by hand, with the balances of its 1 January that are given; taken away while it has nothing. */
  addCashYear: (body: { year: number; openings?: Record<CashAccount, string> }) => post<{ year: number }>("/treasury/years", body),
  removeCashYear: (year: number) => del(`/treasury/years/${year}`),
  setCashOpening: (body: { year: number; account: CashAccount; amount: string | null }) => put("/treasury/openings", body),
  previewCashImport: (body: ImportBody) => post<ImportPreview>("/treasury/import/preview", body),
  applyCashImport: (body: ApplyBody) => post<ImportResult>("/treasury/import", body),
  cashCategories: () => get<CashListItem[]>("/treasury/categories"),
  createCashCategory: (body: { name: string; sponsorship?: boolean; scope?: CashScope }) => post("/treasury/categories", body),
  updateCashCategory: (id: number, body: { name?: string; sponsorship?: boolean; scope?: CashScope }) => patch(`/treasury/categories/${id}`, body),
  deleteCashCategory: (id: number) => del(`/treasury/categories/${id}`),
  orderCashCategories: (ids: number[]) => put("/treasury/categories/order", { ids }),
  cashMethods: () => get<CashListItem[]>("/treasury/methods"),
  createCashMethod: (name: string) => post("/treasury/methods", { name }),
  renameCashMethod: (id: number, name: string) => patch(`/treasury/methods/${id}`, { name }),
  deleteCashMethod: (id: number) => del(`/treasury/methods/${id}`),
  orderCashMethods: (ids: number[]) => put("/treasury/methods/order", { ids }),
  cashAccounts: () => get<CashAccountItem[]>("/treasury/accounts"),
  createCashAccount: (name: string) => post("/treasury/accounts", { name }),
  updateCashAccount: (id: number, body: { name?: string; inTotal?: boolean; closed?: boolean }) => patch(`/treasury/accounts/${id}`, body),
  deleteCashAccount: (id: number) => del(`/treasury/accounts/${id}`),
  orderCashAccounts: (ids: number[]) => put("/treasury/accounts/order", { ids }),
};
