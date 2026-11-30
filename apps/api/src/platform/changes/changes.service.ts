import { asc, inArray, sql } from "drizzle-orm";
import { contracts } from "../../core/contracts";
import { AppError, conflict, notFound } from "../../core/errors";
import { runWrite, type Tx } from "../../core/tx";
import { db } from "../../db/client";
import { auditLog } from "../../db/schema/platform";
import { fieldChanges, historyName } from "../audit/audit.service";
import { getCurrentUser, type User } from "../auth/auth.service";
import { currentActive, undoRules, type AuditRow, type UndoRow, type UndoRule } from "../platform.public";
import "./changes.rules";

// Ctrl+Z on the server (docs/accesso-e-storico.md, §8.5): a save is the rows of the History with its number (`change_id`, §8.4), and
// undoing it puts those rows back as they were, walking the History backwards, in one transaction of the person. The core does not
// know the tables: each owner declares which ones it puts back and checks that the person could make that change today (`undoRules`).
// Redoing is undoing the undo: the undo is a save with a number of its own.

/** How far back and how big a save Ctrl+Z undoes. */
export function undoLimits() {
  // HARDCODED: a setting of Settings › App (hardcoded-registry.md, row 18)
  return { maxAgeHours: 24, maxRows: 5000 };
}

/** A row of the History of the save, with where it is in the History. */
interface Entry extends UndoRow {
  auditId: number;
  at: Date;
}

const keyOf = (table: string, rowId: number) => `${table}:${rowId}`;

/** The rows of these saves, oldest first: the person's own, of the last day, not too many (a save of somebody else is not found). */
async function readSaves(ids: number[], actor: User): Promise<Entry[]> {
  const rows = await db.select().from(auditLog).where(inArray(auditLog.changeId, ids)).orderBy(asc(auditLog.id));
  if (rows.length === 0 || rows.some((r) => r.actorId !== actor.id)) throw notFound("Change");
  const { maxAgeHours, maxRows } = undoLimits();
  if (rows[0]!.at.getTime() < Date.now() - maxAgeHours * 3_600_000) throw conflict("This change is older than a day: change it by hand (the History shows what it was)");
  if (rows.length > maxRows) throw conflict("This change is too big to undo");
  return rows.map((r) => ({
    auditId: r.id,
    at: r.at,
    table: r.tableName,
    rowId: r.rowId,
    action: r.action as UndoRow["action"],
    before: r.before as AuditRow | null,
    after: r.after as AuditRow | null,
  }));
}

interface Owner {
  owner: string;
  rule: UndoRule;
  rows: Entry[];
}

/**
 * The rule of each owner with the rows of its tables, and the rows of tables that are never undone (a key of a service, a data sheet):
 * those stay as they are (a person deleted with their keys comes back without them). Refuses a save with nothing that can be undone,
 * a table nobody declares, and a table of a module that is off.
 */
function rulesOf(entries: Entry[]): { owners: Owner[]; kept: Entry[] } {
  const declared = contracts.declaredBy(undoRules);
  const active = currentActive();
  const owners = new Map<string, Owner>();
  const kept: Entry[] = [];
  for (const entry of entries) {
    const found = declared.find((d) => d.value.tables.includes(entry.table) || d.value.never?.includes(entry.table));
    if (!found) throw conflict("This change cannot be undone");
    if (!found.value.tables.includes(entry.table)) {
      kept.push(entry);
      continue;
    }
    if (!active.has(found.owner)) throw new AppError(404, "Part of this change is in a module that is turned off", "module-off");
    const group = owners.get(found.owner) ?? { owner: found.owner, rule: found.value, rows: [] };
    group.rows.push(entry);
    owners.set(found.owner, group);
  }
  if (owners.size === 0) throw conflict("This change cannot be undone");
  return { owners: [...owners.values()], kept };
}

/** The rows of the save that are still there, kept from changing until the undo is over (in the order of table and id, against deadlocks). */
async function lockRows(tx: Tx, entries: Entry[]) {
  const byTable = new Map<string, Set<number>>();
  for (const e of entries) byTable.set(e.table, (byTable.get(e.table) ?? new Set()).add(e.rowId));
  for (const [table, ids] of [...byTable].sort(([a], [b]) => a.localeCompare(b))) {
    const list = sql.join([...ids].sort((a, b) => a - b).map((id) => sql`${id}`), sql`, `);
    await tx.execute(sql`select id from ${sql.identifier(table)} where id in (${list}) order by id for update`);
  }
}

/** Nobody (the person included, from another page) changed these rows after the save: the History has no later row of them. */
async function assertUnchangedSince(tx: Tx, entries: Entry[]) {
  const pairs = [...new Map(entries.map((e) => [keyOf(e.table, e.rowId), e])).values()];
  const list = sql.join(pairs.map((e) => sql`(${e.table}::text, ${e.rowId}::int)`), sql`, `);
  const last = entries.at(-1)!.auditId;
  const later = (
    await tx.execute(sql`
      select a.table_name, a.before, a.after, u.name from audit_log a left join app_user u on u.id = a.actor_id
      where a.id > ${last} and (a.table_name, a.row_id) in (${list}) order by a.id limit 1`)
  ).rows[0] as { table_name: string; before: AuditRow | null; after: AuditRow | null; name: string | null } | undefined;
  if (later) {
    const name = historyName(later.table_name, later.after ?? later.before);
    throw conflict(`"${name}" was changed again afterwards${later.name ? ` by ${later.name}` : ""}: change it by hand`);
  }
}

const columns = new Map<string, string[]>();
/** The columns of a table that can be written (the generated ones are left out), read once. */
async function columnsOf(tx: Tx, table: string): Promise<string[]> {
  const known = columns.get(table);
  if (known) return known;
  const rows = (
    await tx.execute(sql`
      select column_name from information_schema.columns
      where table_schema = 'public' and table_name = ${table} and is_generated = 'NEVER' order by ordinal_position`)
  ).rows as { column_name: string }[];
  const names = rows.map((r) => r.column_name);
  columns.set(table, names);
  return names;
}

/**
 * Puts one row back as it was before the change: an insert is deleted, an update and a delete are written back from the row before,
 * read straight from the History (no value goes through the server, so nothing is rounded). `version` is not put back: it goes one up,
 * so that a page open elsewhere sees that the row changed.
 */
async function putBack(tx: Tx, e: Entry) {
  const table = sql.identifier(e.table);
  if (e.action === "insert") {
    await tx.execute(sql`delete from ${table} where id = ${e.rowId}`);
    return;
  }
  const cols = await columnsOf(tx, e.table);
  const source = sql`jsonb_populate_record(null::${table}, (select before from audit_log where id = ${e.auditId})) as r`;
  if (e.action === "update") {
    const sets = cols
      .filter((c) => c !== "id")
      .map((c) => (c === "version" ? sql`version = ${table}.version + 1` : sql`${sql.identifier(c)} = r.${sql.identifier(c)}`));
    await tx.execute(sql`update ${table} set ${sql.join(sets, sql`, `)} from ${source} where ${table}.id = ${e.rowId}`);
    return;
  }
  const names = sql.join(cols.map((c) => sql.identifier(c)), sql`, `);
  const values = sql.join(cols.map((c) => (c === "version" ? sql`r.version + 1` : sql`r.${sql.identifier(c)}`)), sql`, `);
  await tx.execute(sql`insert into ${table} (${names}) overriding system value select ${values} from ${source}`);
}

/** The number of this undo's own save, and the rows it touched: they must be the rows of the save, nothing else (a cascade went further). */
async function assertOnlyThese(tx: Tx, entries: Entry[]): Promise<number | null> {
  const id = Number(((await tx.execute(sql`select current_setting('app.change_id', true) as id`)).rows[0] as { id: string }).id);
  const touched = (await tx.execute(sql`select table_name, row_id, before, after from audit_log where change_id = ${id} order by id`)).rows as {
    table_name: string;
    row_id: number;
    before: AuditRow | null;
    after: AuditRow | null;
  }[];
  const saved = new Set(entries.map((e) => keyOf(e.table, e.rowId)));
  const extra = touched.find((t) => !saved.has(keyOf(t.table_name, t.row_id)));
  if (extra) throw conflict(`Undoing this would also change "${historyName(extra.table_name, extra.before ?? extra.after)}": change it by hand`);
  return touched.length > 0 ? id : null;
}

const shown = (value: unknown) => (value === null || value === undefined || value === "" ? "—" : typeof value === "object" ? JSON.stringify(value) : String(value));

/** What the message says: each row put back, with the fields as they are now (at most a few rows); what does not come back with them. */
function summaryOf(restored: Entry[], kept: Entry[], owners: Owner[]): string[] {
  const MOST = 5;
  const lines = restored.slice(0, MOST).map((e) => {
    // the name the row has now: as it was before the change (a row taken away, as it was after it)
    const name = historyName(e.table, e.before ?? e.after);
    if (e.action === "insert") return `"${name}" taken away`;
    if (e.action === "delete") return `"${name}" put back`;
    const fields = fieldChanges(e.after, e.before).slice(0, 3).map((c) => `${c.field} ${shown(c.before)} → ${shown(c.after)}`);
    return `"${name}": ${fields.join(", ")}`;
  });
  if (restored.length > MOST) lines.push(`and ${restored.length - MOST} more changes`);
  const gone = [...new Set(kept.map((e) => historyName(e.table, e.after ?? e.before)))];
  if (gone.length > 0) lines.push(`${gone.map((name) => `"${name}"`).join(", ")} ${gone.length === 1 ? "does" : "do"} not come back`);
  for (const { rule, rows } of owners) {
    const note = rule.note?.(rows);
    if (note) lines.push(note);
  }
  return lines;
}

/**
 * POST /api/changes/undo: puts back the saves `ids` (the numbers of an answer, `X-Change-Ids`). Refused when the save is not the person's
 * (404), older than a day or too big (409), of a table nobody puts back (409), of a module that is off (404), when the person could not
 * make the change today (the owner's check), when somebody changed the rows afterwards (409), and when putting them back would change
 * other rows too (409). Answers the number of the undo (to redo it) and what was put back.
 */
export async function undoChanges(ids: number[]): Promise<{ changeId: number | null; summary: string[] }> {
  const actor = await getCurrentUser();
  const entries = await readSaves(ids, actor);
  const { owners, kept } = rulesOf(entries);
  const restored = entries.filter((e) => !kept.includes(e));
  const afterCommit: (() => void)[] = [];
  const changeId = await runWrite(actor, async (tx) => {
    // the history writes a row deleted with its children before them: put back backwards, the children come first, so the foreign
    // keys are checked at the commit, when everything is back (migration 0045)
    await tx.execute(sql`set constraints all deferred`);
    for (const { rule, rows } of owners) await rule.check(tx, rows, actor);
    await lockRows(tx, restored);
    await assertUnchangedSince(tx, restored);
    for (const entry of [...restored].reverse()) await putBack(tx, entry);
    const id = await assertOnlyThese(tx, restored);
    for (const { rule, rows } of owners) {
      const then = await rule.after?.(tx, rows, actor);
      if (then) afterCommit.push(then);
    }
    return id;
  });
  for (const then of afterCommit) then();
  return { changeId, summary: summaryOf(restored, kept, owners) };
}
