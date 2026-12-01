// The register of the team's money (docs/registro-di-cassa.md): the movements, their Voci and methods, and the balances of the year's start.

import type { CashScope } from "@erp/calc";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  numeric,
  pgTable,
  text,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { id } from "./columns";

// --- the register of the team's money (docs/registro-di-cassa.md) -------------------------------

/**
 * The places the team's money is kept (the cash box, the bank account, Paypal…): a list of Settings. `key` is what the movements and the
 * openings hold and never changes, the name does. A closed account is not offered any more; its movements stay.
 */
export const cashAccount = pgTable(
  "cash_account",
  {
    id: id(),
    key: text().notNull().unique(),
    name: text().notNull(),
    position: integer().notNull(),
    /** It is part of the total of the register and of the BANK of CASH FLOW. */
    inTotal: boolean().notNull().default(true),
    /** Not offered any more: its movements stay. */
    closed: boolean().notNull().default(false),
  },
  (t) => [uniqueIndex("cash_account_name_uq").on(sql`lower(${t.name})`)],
);

/** The "Voce" of a movement ("2.1 da soci e tesserati"): the lists live in Settings. */
export const cashCategory = pgTable(
  "cash_category",
  {
    id: id(),
    name: text().notNull(),
    position: integer().notNull(),
    /** Money that comes in on this Voce is sponsorship unless said otherwise on the movement (a starting value only). */
    sponsorship: boolean().notNull().default(false),
    /**
     * Where the money of this Voce counts: `project` is spent on a budget line (it counts through the line it is tied
     * to); `outside` is not in the budget (a stamp duty, a membership fee) and counts in the derived area; `ignore`
     * never counts there. docs/spese-fuori-budget.md
     */
    scope: text().notNull().default("project").$type<CashScope>(),
  },
  (t) => [
    uniqueIndex("cash_category_name_uq").on(sql`lower(${t.name})`),
    check("cash_category_scope_known", sql`${t.scope} in ('project', 'outside', 'ignore')`),
  ],
);

/** How a payment was made ("Completato bonifico", "Paypal"...): a list in Settings. */
export const cashMethod = pgTable(
  "cash_method",
  {
    id: id(),
    name: text().notNull(),
    position: integer().notNull(),
  },
  (t) => [uniqueIndex("cash_method_name_uq").on(sql`lower(${t.name})`)],
);

/** One movement of money: on one account, in (positive) or out (negative). Balances are never stored. */
export const cashEntry = pgTable(
  "cash_entry",
  {
    id: id(),
    entryOn: date().notNull(),
    description: text().notNull().default(""),
    categoryId: integer().references(() => cashCategory.id),
    methodId: integer().references(() => cashMethod.id),
    /** Where the money moved; the method says how it was paid (a Paypal payment can leave the bank account). */
    account: text()
      .notNull()
      .references(() => cashAccount.key),
    amount: numeric({ precision: 14, scale: 2 }).notNull(),
    /** The "Check fattura" box of the sheet. */
    invoiceChecked: boolean().notNull().default(false),
    /** Money in only: it owes the VAT on inflows, like an inflow of CASH FLOW. */
    sponsorship: boolean().notNull().default(false),
  },
  (t) => [
    index("cash_entry_on").on(t.entryOn),
    index("cash_entry_category").on(t.categoryId),
    index("cash_entry_method").on(t.methodId),
    check("cash_entry_amount", sql`${t.amount} <> 0`),
    check("cash_entry_sponsorship", sql`not ${t.sponsorship} or ${t.amount} > 0`),
  ],
);

/** What an account held on 1 January of a year; a year without one starts from where the year before ended. */
export const cashOpening = pgTable(
  "cash_opening",
  {
    id: id(),
    year: integer().notNull(),
    account: text()
      .notNull()
      .references(() => cashAccount.key),
    amount: numeric({ precision: 14, scale: 2 }).notNull(),
  },
  (t) => [unique("cash_opening_year_account_uq").on(t.year, t.account)],
);

/** A year of the register added by hand, so that it can be opened before it has anything; a year with a movement or an opening is there anyway. */
export const cashYear = pgTable("cash_year", { id: id(), year: integer().notNull().unique() }, (t) => [check("cash_year_range", sql`${t.year} between 2000 and 2100`)]);
