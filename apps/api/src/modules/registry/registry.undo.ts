import { openRegistry, type Registry, type RecordRow, type Viewer } from "@erp/registry";
import { inArray } from "drizzle-orm";
import { conflict, forbidden } from "../../core/errors";
import type { Tx } from "../../core/tx";
import { regFile } from "../../db/schema/registry";
import { requireAdmin, type User } from "../../platform/auth/auth.service";
import { auditNumber, type AuditRow, type UndoRow, type UndoRule } from "../../platform/platform.public";
import { needRecord, needTable, viewerOf } from "./registry.access";
import { loadRegistry } from "./registry.data";
import { afterUndo, type RecordPutBack } from "./registry.write";

// How Ctrl+Z puts back the rows of the registry (docs/accesso-e-storico.md, §8.5), with the rules of the registry for the person as they
// are today: the structure of a table (fields, views, webhooks) by who manages it, a table that is gone and the settings by an admin, a
// record by who may change it, a comment by its author. A record whose files are gone does not come back (the files are not in the History).
// Afterwards, as after every write of the registry: the listeners (the roles taken from the registry) and the webhooks.

/** A record as the History wrote it. */
function recordOf(row: AuditRow): RecordRow {
  return {
    id: row.id as number,
    tableId: row.table_id as number,
    data: (row.data ?? {}) as Record<string, unknown>,
    version: row.version as number,
    createdAt: String(row.created_at),
    createdBy: (row.created_by ?? null) as number | null,
    updatedAt: String(row.updated_at),
    updatedBy: (row.updated_by ?? null) as number | null,
  };
}

/** The table a row of the registry belongs to (a table's own row is the table). */
function tableIdOf(reg: Registry, r: UndoRow): number | null {
  const row = r.after ?? r.before;
  if (r.table === "reg_table") return r.rowId;
  if (r.table === "reg_link") return reg.field(auditNumber(row, "field_id") ?? 0)?.tableId ?? null;
  return auditNumber(row, "table_id");
}

/** The structure of a table: who manages it, or an admin when the table is not there any more. */
function needManage(reg: Registry, viewer: Viewer, user: User, tableId: number | null) {
  const table = tableId === null ? undefined : reg.table(tableId);
  if (table) needTable(reg, table, viewer, "manage");
  else requireAdmin(user);
}

/** A record (or a link of it): who may change it as it is now, or as it was when it is gone. */
function needEdit(reg: Registry, viewer: Viewer, user: User, tableId: number | null, record: RecordRow | undefined) {
  const table = tableId === null ? undefined : reg.table(tableId);
  if (!table) return requireAdmin(user);
  if (record) needRecord(reg, table, record, viewer, "edit");
  else needTable(reg, table, viewer, "edit");
}

/** The files a record kept before the save are all still there. */
async function assertFilesThere(tx: Tx, reg: Registry, rows: UndoRow[]) {
  const wanted = new Map<number, string>();
  for (const r of rows) {
    if (r.table !== "reg_record" || r.action === "insert" || !r.before) continue;
    const data = (r.before.data ?? {}) as Record<string, unknown>;
    for (const field of reg.fieldsOf(auditNumber(r.before, "table_id") ?? 0).filter((f) => f.type === "attachment")) {
      for (const id of ((data[String(field.id)] as unknown[] | undefined) ?? []).map(Number)) wanted.set(id, field.name);
    }
  }
  if (wanted.size === 0) return;
  const there = new Set((await tx.select({ id: regFile.id }).from(regFile).where(inArray(regFile.id, [...wanted.keys()]))).map((f) => f.id));
  const gone = [...wanted].find(([id]) => !there.has(id));
  if (gone) throw conflict(`A file of ${gone[1]} is gone: change it by hand`);
}

async function check(tx: Tx, rows: UndoRow[], user: User) {
  const reg = openRegistry(await loadRegistry(tx));
  const viewer = viewerOf(reg, user);
  for (const r of rows) {
    const row = r.after ?? r.before;
    if (r.table === "reg_comment") {
      if (auditNumber(row, "author_id") !== user.id) throw forbidden("Only who wrote a comment can change it");
    } else if (r.table === "reg_settings") requireAdmin(user);
    else if (r.table === "reg_record") needEdit(reg, viewer, user, tableIdOf(reg, r), reg.record(r.rowId) ?? (r.before ? recordOf(r.before) : undefined));
    else if (r.table === "reg_link") needEdit(reg, viewer, user, tableIdOf(reg, r), reg.record(auditNumber(row, "record_id") ?? 0));
    else needManage(reg, viewer, user, tableIdOf(reg, r));
  }
  await assertFilesThere(tx, reg, rows);
}

/** The records of the save, each once: whether it was there before and after the save, and how it was after. */
function recordsOf(rows: UndoRow[]): RecordPutBack[] {
  const out = new Map<number, RecordPutBack>();
  for (const r of rows.filter((x) => x.table === "reg_record")) {
    const seen = out.get(r.rowId);
    const tableId = auditNumber(r.after ?? r.before, "table_id")!;
    out.set(r.rowId, {
      id: r.rowId,
      tableId,
      existedBefore: seen ? seen.existedBefore : r.action !== "insert",
      existedAfter: r.action !== "delete",
      previous: r.action === "delete" || !r.after ? null : recordOf(r.after),
    });
  }
  return [...out.values()];
}

export const registryUndo: UndoRule = {
  tables: ["reg_table", "reg_field", "reg_view", "reg_record", "reg_link", "reg_webhook", "reg_settings", "reg_comment"],
  check,
  after: async (tx, rows, user) => {
    const reg = openRegistry(await loadRegistry(tx));
    const tableIds = [...new Set(rows.map((r) => tableIdOf(reg, r)).filter((id): id is number => id !== null))];
    return afterUndo(tx, user, tableIds, recordsOf(rows));
  },
};
