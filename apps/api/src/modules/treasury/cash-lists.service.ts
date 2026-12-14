import type { CashScope } from "@erp/calc";
import { and, asc, desc, eq, gt, lt, or, sql } from "drizzle-orm";
import { conflict, invalid, notFound } from "../../core/errors";
import { runWrite, type Tx } from "../../core/tx";
import { db } from "../../db/client";
import { auditLog } from "../../db/schema/platform";
import { cashAccount, cashCategory, cashEntry, cashMethod, cashOpening } from "../../db/schema/treasury";
import { loadAccounts } from "./accounts.service";
import { assertCanManageCash } from "./cash.service";
import { readTogether } from "../../core/tx";

// The lists of the register, kept in Settings: the Voci, the payment methods and the accounts. Like the categories, what is in use
// cannot be deleted, and renaming needs no care: movements hold the id of a Voce or a method, and the key of an account, which never changes.

/** The Voci in their order, with how many movements use each. */
export async function listCashCategories(reader: Pick<Tx, "select"> = db) {
  const rows = await reader
    .select({ id: cashCategory.id, name: cashCategory.name, sponsorship: cashCategory.sponsorship, scope: cashCategory.scope, usedBy: sql<number>`count(${cashEntry.id})::int` })
    .from(cashCategory)
    .leftJoin(cashEntry, eq(cashEntry.categoryId, cashCategory.id))
    .groupBy(cashCategory.id)
    .orderBy(asc(cashCategory.position));
  return rows;
}

export async function listCashMethods(reader: Pick<Tx, "select"> = db) {
  return reader
    .select({ id: cashMethod.id, name: cashMethod.name, usedBy: sql<number>`count(${cashEntry.id})::int` })
    .from(cashMethod)
    .leftJoin(cashEntry, eq(cashEntry.methodId, cashMethod.id))
    .groupBy(cashMethod.id)
    .orderBy(asc(cashMethod.position));
}

export async function createCashCategory(input: { name: string; sponsorship?: boolean; scope?: CashScope }) {
  const actor = await assertCanManageCash();
  return runWrite(actor, async (tx) => {
    const [last] = await tx.select({ position: sql<number>`coalesce(max(${cashCategory.position}), 0)::int` }).from(cashCategory);
    const [created] = await tx.insert(cashCategory).values({ name: input.name, sponsorship: input.sponsorship ?? false, scope: input.scope ?? "project", position: (last?.position ?? 0) + 1 }).returning();
    return created!;
  });
}

export async function updateCashCategory(categoryId: number, input: { name?: string; sponsorship?: boolean; scope?: CashScope }) {
  const actor = await assertCanManageCash();
  await runWrite(actor, async (tx) => {
    if (Object.keys(input).length === 0) return;
    const updated = await tx.update(cashCategory).set(input).where(eq(cashCategory.id, categoryId)).returning({ id: cashCategory.id });
    if (updated.length === 0) throw notFound("Voce");
  });
}

export async function deleteCashCategory(categoryId: number) {
  const actor = await assertCanManageCash();
  await runWrite(actor, async (tx) => {
    const [used] = await tx.select({ n: sql<number>`count(*)::int` }).from(cashEntry).where(eq(cashEntry.categoryId, categoryId));
    if ((used?.n ?? 0) > 0) throw conflict(`This Voce is used by ${used?.n} movements`);
    const deleted = await tx.delete(cashCategory).where(eq(cashCategory.id, categoryId)).returning({ id: cashCategory.id });
    if (deleted.length === 0) throw notFound("Voce");
  });
}

export async function createCashMethod(input: { name: string }) {
  const actor = await assertCanManageCash();
  return runWrite(actor, async (tx) => {
    const [last] = await tx.select({ position: sql<number>`coalesce(max(${cashMethod.position}), 0)::int` }).from(cashMethod);
    const [created] = await tx.insert(cashMethod).values({ name: input.name, position: (last?.position ?? 0) + 1 }).returning();
    return created!;
  });
}

export async function renameCashMethod(methodId: number, input: { name?: string }) {
  const actor = await assertCanManageCash();
  await runWrite(actor, async (tx) => {
    if (input.name === undefined) return;
    const updated = await tx.update(cashMethod).set({ name: input.name }).where(eq(cashMethod.id, methodId)).returning({ id: cashMethod.id });
    if (updated.length === 0) throw notFound("Payment method");
  });
}

export async function deleteCashMethod(methodId: number) {
  const actor = await assertCanManageCash();
  await runWrite(actor, async (tx) => {
    const [used] = await tx.select({ n: sql<number>`count(*)::int` }).from(cashEntry).where(eq(cashEntry.methodId, methodId));
    if ((used?.n ?? 0) > 0) throw conflict(`This method is used by ${used?.n} movements`);
    const deleted = await tx.delete(cashMethod).where(eq(cashMethod.id, methodId)).returning({ id: cashMethod.id });
    if (deleted.length === 0) throw notFound("Payment method");
  });
}

/** Sets the order of a list: `ids` must be every id of it, once each. */
async function reorder(tx: Tx, table: typeof cashCategory | typeof cashMethod | typeof cashAccount, ids: number[]) {
  const existing = (await tx.select({ id: table.id }).from(table)).map((r) => r.id).sort((a, b) => a - b);
  if (existing.length !== ids.length || [...ids].sort((a, b) => a - b).some((value, i) => value !== existing[i])) {
    throw invalid("The order must list every item of the list once");
  }
  for (const [index, itemId] of ids.entries()) await tx.update(table).set({ position: index + 1 }).where(eq(table.id, itemId));
}

export async function orderCashCategories(ids: number[]) {
  const actor = await assertCanManageCash();
  await runWrite(actor, (tx) => reorder(tx, cashCategory, ids));
}

export async function orderCashMethods(ids: number[]) {
  const actor = await assertCanManageCash();
  await runWrite(actor, (tx) => reorder(tx, cashMethod, ids));
}

// --- the accounts (docs/registro-di-cassa.md, §4.1) ----------------------------------------------------------------------------------

/** How many rows of a table hold each account. */
async function countByAccount(reader: Pick<Tx, "select">, table: typeof cashEntry | typeof cashOpening) {
  const rows = await reader.select({ key: table.account, n: sql<number>`count(*)::int` }).from(table).groupBy(table.account);
  return new Map(rows.map((r) => [r.key, r.n]));
}

/** The account of the newest movement of money in, or out, of the register (by day): the forms propose it for the next one. */
async function lastAccount(reader: Pick<Tx, "select">, direction: "in" | "out"): Promise<string | null> {
  const [last] = await reader
    .select({ key: cashEntry.account })
    .from(cashEntry)
    .where(direction === "in" ? gt(cashEntry.amount, "0") : lt(cashEntry.amount, "0"))
    .orderBy(desc(cashEntry.entryOn), desc(cashEntry.id))
    .limit(1);
  return last?.key ?? null;
}

/** The accounts in their order, with how many movements and opening balances use each, and which has the newest money in and out. */
export async function listCashAccounts(reader: Pick<Tx, "select"> = db) {
  const [accounts, moves, openings, lastIn, lastOut] = await readTogether(
    reader,
    () => loadAccounts(reader),
    () => countByAccount(reader, cashEntry),
    () => countByAccount(reader, cashOpening),
    () => lastAccount(reader, "in"),
    () => lastAccount(reader, "out"),
  );
  return accounts.map((a) => ({ ...a, usedBy: (moves.get(a.key) ?? 0) + (openings.get(a.key) ?? 0), lastIn: a.key === lastIn, lastOut: a.key === lastOut }));
}

/** The name in letters, digits and hyphens ("Banca Intesa" → "banca-intesa"); "account" when nothing is left. */
const keyBase = (name: string) =>
  name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || "account";

/**
 * A key for a new account, made from its name: never one an account has or had, so the History never mixes two accounts up (a deleted
 * account leaves its key in the History of its movements). A number goes at the end when the name is taken.
 */
async function freeKey(tx: Tx, name: string): Promise<string> {
  const base = keyBase(name);
  for (let n = 1; ; n++) {
    const key = n === 1 ? base : `${base}-${n}`;
    const [taken] = await tx
      .select({ id: auditLog.id })
      .from(auditLog)
      .where(and(eq(auditLog.tableName, "cash_account"), or(sql`${auditLog.before}->>'key' = ${key}`, sql`${auditLog.after}->>'key' = ${key}`)))
      .limit(1);
    const [held] = await tx.select({ id: cashAccount.id }).from(cashAccount).where(eq(cashAccount.key, key));
    if (!taken && !held) return key;
  }
}

/** Adds an account at the end of the list inside a transaction that is already open (the import creates the ones of its sheet). */
export async function insertAccount(tx: Tx, input: { name: string; inTotal?: boolean }) {
  const [last] = await tx.select({ position: sql<number>`coalesce(max(${cashAccount.position}), 0)::int` }).from(cashAccount);
  const [created] = await tx
    .insert(cashAccount)
    .values({ key: await freeKey(tx, input.name), name: input.name, inTotal: input.inTotal ?? true, position: (last?.position ?? 0) + 1 })
    .returning();
  return created!;
}

/** Adds an account at the end of the list; it counts in the total unless said otherwise. */
export async function createCashAccount(input: { name: string; inTotal?: boolean }) {
  const actor = await assertCanManageCash();
  return runWrite(actor, (tx) => insertAccount(tx, input));
}

/** Renames an account, says whether it counts in the total, closes or opens it again; its movements do not change. */
export async function updateCashAccount(accountId: number, input: { name?: string; inTotal?: boolean; closed?: boolean }) {
  const actor = await assertCanManageCash();
  await runWrite(actor, async (tx) => {
    if (Object.keys(input).length === 0) return;
    const updated = await tx.update(cashAccount).set(input).where(eq(cashAccount.id, accountId)).returning({ id: cashAccount.id });
    if (updated.length === 0) throw notFound("Account");
  });
}

/** Deletes an account that nothing uses: one with a movement or an opening balance is closed instead. */
export async function deleteCashAccount(accountId: number) {
  const actor = await assertCanManageCash();
  await runWrite(actor, async (tx) => {
    const [account] = await tx.select({ key: cashAccount.key }).from(cashAccount).where(eq(cashAccount.id, accountId));
    if (!account) throw notFound("Account");
    const [moves] = await tx.select({ n: sql<number>`count(*)::int` }).from(cashEntry).where(eq(cashEntry.account, account.key));
    const [openings] = await tx.select({ n: sql<number>`count(*)::int` }).from(cashOpening).where(eq(cashOpening.account, account.key));
    const used = (moves?.n ?? 0) + (openings?.n ?? 0);
    if (used > 0) throw conflict(`This account is used by ${used} movements and opening balances: close it instead`);
    await tx.delete(cashAccount).where(eq(cashAccount.id, accountId));
  });
}

export async function orderCashAccounts(ids: number[]) {
  const actor = await assertCanManageCash();
  await runWrite(actor, (tx) => reorder(tx, cashAccount, ids));
}
