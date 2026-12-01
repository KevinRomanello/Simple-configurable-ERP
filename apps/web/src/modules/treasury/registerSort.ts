import type { CashAccount, CashEntryRow, CashListItem } from "./types";
import type { SortAccessors } from "../../core/sort";

/** The name of the item of a list with this id, or empty. */
export const nameIn = (list: CashListItem[], id: number | null) => list.find((i) => i.id === id)?.name ?? "";

/**
 * What each header of the register sorts by. The three columns of an account are its money in, its money out
 * (both empty on a movement of another account) and its balance after the movement; the column that says the account sorts in the order
 * of the accounts. Empty cells go last, whatever the direction (the rule of every table).
 */
export function registerSort(voci: CashListItem[], methods: CashListItem[], accounts: { key: CashAccount }[]): SortAccessors<CashEntryRow> {
  const keys = accounts.map((a) => a.key);
  const columns = keys.flatMap((account): [string, (e: CashEntryRow) => number | null][] => [
    [`${account}.in`, (e) => (e.account === account && e.cents > 0 ? e.cents : null)],
    [`${account}.out`, (e) => (e.account === account && e.cents < 0 ? -e.cents : null)],
    [`${account}.balance`, (e) => e.balances[account] ?? 0],
  ]);
  return {
    on: (e) => e.on,
    description: (e) => e.description || null,
    voce: (e) => nameIn(voci, e.categoryId) || null,
    method: (e) => nameIn(methods, e.methodId) || null,
    invoice: (e) => (e.invoiceChecked ? 1 : 0),
    sponsorship: (e) => (e.sponsorship ? 1 : 0),
    account: (e) => keys.indexOf(e.account),
    in: (e) => (e.cents > 0 ? e.cents : null),
    out: (e) => (e.cents < 0 ? -e.cents : null),
    total: (e) => e.total,
    ...Object.fromEntries(columns),
  };
}
