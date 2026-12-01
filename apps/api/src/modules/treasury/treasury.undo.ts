import { inArray } from "drizzle-orm";
import { contracts } from "../../core/contracts";
import { toCents } from "../../core/money";
import { cashEntry } from "../../db/schema/treasury";
import { currentActive, undoIds, undoNeeds, type UndoRule } from "../../platform/platform.public";
import { entryChanging } from "./treasury.links";

// How Ctrl+Z puts back the rows of the register (docs/accesso-e-storico.md, §8.5): the treasury and the admins, as for every change of
// the register. A movement put back is told to whoever tied it to something, as when it is changed by hand (`entryChanging`): the
// bridge refuses it if the budget lines it pays no longer fit in it.
export const treasuryUndo: UndoRule = {
  tables: ["cash_entry", "cash_opening", "cash_category", "cash_method", "cash_year", "cash_account"],
  check: undoNeeds("canManageCash", "Only the treasury and the admins can use the register"),
  after: async (tx, rows) => {
    const ids = undoIds(rows, "cash_entry");
    if (ids.length === 0) return;
    for (const e of await tx.select({ id: cashEntry.id, amount: cashEntry.amount }).from(cashEntry).where(inArray(cashEntry.id, ids))) {
      const cents = toCents(e.amount);
      await contracts.emit(entryChanging, currentActive(), tx, { entryId: e.id, direction: cents > 0 ? "in" : "out", cents: Math.abs(cents) });
    }
  },
};
