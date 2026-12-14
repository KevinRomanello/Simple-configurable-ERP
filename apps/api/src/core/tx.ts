import { sql } from "drizzle-orm";
import { db } from "../db/client";
import type { User } from "../platform/auth/auth.service";
import { noteChange, undoableHere } from "./changes";

/** The transaction handle passed to write functions. */
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export interface WriteOptions {
  /**
   * False for a write that Ctrl+Z must not undo (docs/accesso-e-storico.md, §8.4): pictures and files, which the history does not keep,
   * the keys of the services, imports. Its rows in the history have no save number.
   */
  undoable?: boolean;
}

/**
 * The single entry point for every write: one transaction per request.
 *
 * It tells the database who is writing (the audit trigger reads it), so every change is recorded
 * in the history in the same transaction. A write that can be undone also takes the number of
 * its save from `change_seq`, in the same statement: the history keeps it on each row, and the
 * answer to the request says it (`X-Change-Ids`, core/changes.ts) once the transaction is
 * committed and only if it changed something.
 */
export async function runWrite<T>(actor: User, fn: (tx: Tx) => Promise<T>, options: WriteOptions = {}): Promise<T> {
  const { value, saved } = await db.transaction(async (tx) => {
    // `true` = valid for this transaction only
    if (options.undoable === false || !undoableHere()) {
      await tx.execute(sql`select set_config('app.actor_id', ${String(actor.id)}, true)`);
      return { value: await fn(tx), saved: null };
    }
    const started = await tx.execute(
      sql`select set_config('app.actor_id', ${String(actor.id)}, true), set_config('app.change_id', nextval('change_seq')::text, true) as change_id`,
    );
    const changeId = Number((started.rows[0] as { change_id: string }).change_id);
    const value = await fn(tx);
    // a save that changed nothing has no number: there would be nothing to undo
    const wrote = await tx.execute(sql`select 1 from audit_log where change_id = ${changeId} limit 1`);
    return { value, saved: wrote.rows.length > 0 ? changeId : null };
  });
  if (saved !== null) noteChange(saved);
  return value;
}

/**
 * Reads that do not depend on each other: together on the pool (each takes a connection of its own), one after the other inside a
 * transaction, whose single connection answers one query at a time (pg 8 queues the extra ones with a warning, pg 9 refuses them).
 */
export async function readTogether<T extends unknown[]>(reader: unknown, ...reads: { [K in keyof T]: () => PromiseLike<T[K]> }): Promise<T> {
  if (reader === db) return (await Promise.all(reads.map((read) => read()))) as T;
  const out: unknown[] = [];
  for (const read of reads) out.push(await read());
  return out as T;
}
