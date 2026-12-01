import { asc, count, eq, max, sql } from "drizzle-orm";
import { conflict, invalid, notFound } from "../../core/errors";
import { runWrite } from "../../core/tx";
import { db } from "../../db/client";
import { budgetLine, priority } from "../../db/schema/budget";
import { getCurrentUser, requireAdmin } from "../../platform/auth/auth.service";

// The priorities of the lines, a list of the budget kept by the admins in Settings › Budget (docs/impostazioni.md). Their order is what
// they mean: the first is the highest. A line holds the name of its priority, like the one of its category.

/** The priorities of the old sheet, red, orange and green: what the list starts with (migration 0046), and what the reconciliation uses. */
export const PRIORITY_DEFAULTS = ["High", "Medium", "Low"];

/** The priorities, the highest first. */
export async function listPriorities(): Promise<string[]> {
  const rows = await db.select({ name: priority.name }).from(priority).orderBy(asc(priority.position), asc(priority.id));
  return rows.map((r) => r.name);
}

/** The priority of a line must be one of the list. */
export async function checkPriority(name: string | null | undefined) {
  if (name != null && !(await listPriorities()).includes(name)) throw invalid(`Unknown priority "${name}"`);
}

async function asAdmin() {
  const actor = await getCurrentUser();
  requireAdmin(actor);
  return actor;
}

/** The list as Settings shows it, with how many lines use each entry. */
export async function readPriorities() {
  await asAdmin();
  return db
    .select({ id: priority.id, name: priority.name, usedBy: count(budgetLine.id) })
    .from(priority)
    .leftJoin(budgetLine, eq(budgetLine.priority, priority.name))
    .groupBy(priority.id)
    .orderBy(asc(priority.position), asc(priority.id));
}

const sameName = (name: string) => sql`lower(${priority.name}) = lower(${name})`;

/** A new priority, last in the order (the lowest). */
export async function createPriority(name: string) {
  const actor = await asAdmin();
  return runWrite(actor, async (tx) => {
    const [twin] = await tx.select().from(priority).where(sameName(name));
    if (twin) throw conflict(`"${twin.name}" already exists`);
    const [last] = await tx.select({ position: max(priority.position) }).from(priority);
    const [created] = await tx.insert(priority).values({ name, position: (last?.position ?? 0) + 1 }).returning();
    return { id: created!.id };
  });
}

/** Renames a priority: the lines that have it follow. */
export async function renamePriority(priorityId: number, name: string) {
  const actor = await asAdmin();
  await runWrite(actor, async (tx) => {
    const [target] = await tx.select().from(priority).where(eq(priority.id, priorityId)).for("update");
    if (!target) throw notFound("Priority");
    if (name === target.name) return;
    const [twin] = await tx.select().from(priority).where(sameName(name));
    if (twin && twin.id !== priorityId) throw conflict(`"${twin.name}" already exists`);
    await tx.update(priority).set({ name }).where(eq(priority.id, priorityId));
    await tx.update(budgetLine).set({ priority: name }).where(eq(budgetLine.priority, target.name));
  });
}

export async function deletePriority(priorityId: number) {
  const actor = await asAdmin();
  await runWrite(actor, async (tx) => {
    const [target] = await tx.select().from(priority).where(eq(priority.id, priorityId)).for("update");
    if (!target) throw notFound("Priority");
    const [used] = await tx.select({ n: count() }).from(budgetLine).where(eq(budgetLine.priority, target.name));
    if (used!.n > 0) throw conflict(`"${target.name}" is used by ${used!.n} budget lines: it cannot be deleted`);
    await tx.delete(priority).where(eq(priority.id, priorityId));
  });
}

/** Puts the priorities in the order of `ids`, which must name each of them once. */
export async function orderPriorities(ids: number[]) {
  const actor = await asAdmin();
  await runWrite(actor, async (tx) => {
    const all = await tx.select({ id: priority.id }).from(priority);
    if (ids.length !== all.length || new Set(ids).size !== ids.length || !all.every((r) => ids.includes(r.id))) throw invalid("The new order must name every entry once");
    for (const [index, id] of ids.entries()) await tx.update(priority).set({ position: index + 1 }).where(eq(priority.id, id));
  });
}
