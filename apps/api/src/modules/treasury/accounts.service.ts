import { asc, eq } from "drizzle-orm";
import { conflict, invalid } from "../../core/errors";
import type { Tx } from "../../core/tx";
import { db } from "../../db/client";
import { cashAccount } from "../../db/schema/treasury";

// The accounts of the register (docs/registro-di-cassa.md, §4.1): the places the team's money is kept, a list of Settings. A movement holds
// the key of its account, which never changes; the name, the order, whether it counts in the total and whether it is closed do. The list
// itself is kept with the Voci and the methods (cash-lists.service.ts); here is what the register reads of it.

type Reader = Pick<Tx, "select">;

/** An account as the register and the site know it. */
export interface Account {
  id: number;
  key: string;
  name: string;
  /** It is part of the total of the register and of the BANK of CASH FLOW. */
  inTotal: boolean;
  /** Not offered any more for a new movement: its movements stay. */
  closed: boolean;
}

/** The accounts in their order. */
export async function loadAccounts(reader: Reader = db): Promise<Account[]> {
  return reader
    .select({ id: cashAccount.id, key: cashAccount.key, name: cashAccount.name, inTotal: cashAccount.inTotal, closed: cashAccount.closed })
    .from(cashAccount)
    .orderBy(asc(cashAccount.position), asc(cashAccount.id));
}

/** The keys of the accounts, and of those that count in the total. */
export const keysOf = (accounts: Account[]) => accounts.map((a) => a.key);
export const countedOf = (accounts: Account[]) => accounts.filter((a) => a.inTotal).map((a) => a.key);

/**
 * Refuses an account that does not exist (400) and, unless `closedToo`, one that is closed (409): a new movement, or one moved to another
 * account, cannot go on a closed account; a movement that stays where it is, or an opening balance, can.
 */
export async function assertAccount(tx: Reader, key: string, closedToo = false) {
  const [found] = await tx.select({ name: cashAccount.name, closed: cashAccount.closed }).from(cashAccount).where(eq(cashAccount.key, key));
  if (!found) throw invalid("That account does not exist");
  if (found.closed && !closedToo) throw conflict(`The account ${found.name} is closed: no new movement can go on it`);
}
