import { forbidden } from "../../core/errors";
import type { Tx } from "../../core/tx";
import type { User } from "../../platform/auth/auth.service";
import { assertSeasonOpen } from "../../platform/seasons/seasons.service";
import { can, undoIds, type UndoRow, type UndoRule } from "../../platform/platform.public";
import { lineFacts } from "../../modules/budget/budget.public";
import { mayGroupLine } from "./orders.service";

// How Ctrl+Z puts back the rows of the bridge between the register and the budget (docs/accesso-e-storico.md, §8.5), with the rules of
// its services: what a payment paid, the inflows received and the Voce of a category are the treasury's; an order is changed by who may
// group each of its lines (a user the lines of their areas, the treasury and the admins any line), in a season that is open.

const has = (rows: UndoRow[], ...tables: string[]) => rows.some((r) => tables.includes(r.table));

async function check(tx: Tx, rows: UndoRow[], user: User) {
  if (has(rows, "cash_entry_line", "inflow_receipt", "category_voce") && !can(user, "canManageCash")) throw forbidden("Only the treasury and the admins can use the register");
  const seasons = new Set(undoIds(rows, "purchase_order", "season_id"));
  if (has(rows, "purchase_order", "order_line") && !can(user, "canGroupOrders")) throw forbidden("You cannot change the orders");
  const facts = await lineFacts(tx, [...new Set([...undoIds(rows, "order_line", "line_id"), ...undoIds(rows, "cash_entry_line", "line_id")])]);
  const ordered = new Set(undoIds(rows, "order_line", "line_id"));
  for (const [lineId, f] of facts) {
    if (ordered.has(lineId) && !(await mayGroupLine(user, f.areaId))) throw forbidden(`You cannot change "${f.item}" (area ${f.areaName})`);
    seasons.add(f.seasonId);
  }
  for (const seasonId of seasons) await assertSeasonOpen(tx, seasonId);
}

export const treasuryBudgetUndo: UndoRule = {
  tables: ["cash_entry_line", "inflow_receipt", "category_voce", "purchase_order", "order_line"],
  check,
};
