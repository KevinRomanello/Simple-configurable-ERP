import type { AccessLevel, Choice, FieldOptions, FieldType, RecordRow, Table } from "@erp/registry";
import { eq, sql } from "drizzle-orm";
import { ALL_ACTIVE, contracts } from "../../core/contracts";
import { db } from "../../db/client";
import { regField, regTable, regView } from "../../db/schema/registry";
import type { User } from "../../platform/auth/auth.service";
import { listLabels } from "../../platform/labels/labels.service";
import { currentActive, fixedTables, type FixedColumn, type FixedTable } from "../../platform/platform.public";

// The tables of the site in the registry (docs/registry-tabelle-fisse.md): what the modules publish, listed and looked at like the tables of the
// team. The registry keeps a row for each table and for each of its columns, so that views, filters and colours (which go by the id of a field)
// work as they are; the records are asked to the owner each time, and never kept here.

/** The tables of the owners that are on, by key. */
export const activeFixedTables = (): Map<string, FixedTable> => new Map(contracts.declared(fixedTables, currentActive()).map((t) => [t.key, t]));

/** What a person may do in each of these tables that is of the site; one they do not see is not there. */
export function fixedLevels(tables: Table[], user: User): Record<number, AccessLevel> {
  const published = activeFixedTables();
  return Object.fromEntries(
    tables.flatMap((t): [number, AccessLevel][] => {
      const declared = t.fixed === undefined ? undefined : published.get(t.fixed);
      return declared?.canRead(user) ? [[t.id, declared.canManage(user) ? "manage" : "read"]] : [];
    }),
  );
}

const TYPE: Record<FixedColumn["kind"], FieldType> = { text: "text", longtext: "longtext", number: "number", money: "number", date: "date", checkbox: "checkbox", choice: "select" };

function optionsOf(column: FixedColumn): FieldOptions {
  if (column.kind === "money") return { precision: 2, format: "currency", symbol: "€" };
  if (column.kind === "number") return { precision: column.precision ?? 0 };
  return {};
}

/** A name nobody has: the one wanted, or with what tells it apart, or with a number too. */
function freeName(wanted: string, apart: string, taken: Set<string>): string {
  if (!taken.has(wanted.toLowerCase())) return wanted;
  for (let n = 1; ; n++) {
    const name = `${wanted} (${apart}${n === 1 ? "" : ` ${n}`})`;
    if (!taken.has(name.toLowerCase())) return name;
  }
}

/**
 * Lists in the registry every table the owners publish and every column of it that is not there yet (at the start of the server). What
 * people renamed stays as they named it; a column that is not published any more stays, empty. Run again it changes nothing.
 */
export async function ensureFixedTables(): Promise<void> {
  await db.transaction(async (tx) => {
    // two servers that start together take turns
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('fixed-tables'))`);
    const tables = await tx.select().from(regTable);
    const fields = await tx.select().from(regField);
    for (const declared of contracts.declared(fixedTables, ALL_ACTIVE)) {
      const listed = tables.find((t) => t.fixedKey === declared.key);
      const name = freeName(declared.name, declared.section, new Set(tables.map((t) => t.name.toLowerCase())));
      const position = Math.max(0, ...tables.map((t) => t.position)) + 1;
      const table = listed ?? (await tx.insert(regTable).values({ name, description: declared.description, section: declared.section, position, fixedKey: declared.key }).returning())[0]!;
      if (!listed) {
        tables.push(table);
        await tx.insert(regView).values({ tableId: table.id, name: "All", type: "grid", position: 1 });
      }
      const own = fields.filter((f) => f.tableId === table.id);
      const missing = declared.columns.filter((c) => !own.some((f) => f.baseKey === c.key));
      for (const [i, column] of missing.entries()) {
        const values = { tableId: table.id, name: freeName(column.name, declared.section, new Set(own.map((f) => f.name.toLowerCase()))), type: TYPE[column.kind], options: optionsOf(column), description: column.description ?? "", position: own.length + i + 1, baseKey: column.key };
        const [field] = await tx.insert(regField).values(values).returning();
        if (column.key === declared.title) await tx.update(regTable).set({ primaryFieldId: field!.id }).where(eq(regTable.id, table.id));
      }
    }
  });
}

/** The value of a column as the registry holds it: money in euros (it is only shown, never calculated with again). */
function cellValue(column: FixedColumn, value: unknown): unknown {
  if (value === null || value === undefined || value === "") return undefined;
  return column.kind === "money" ? (value as number) / 100 : value;
}

/** What a choice column offers, with its colours: the entries of its list, then what the rows hold besides. */
async function choicesOf(column: FixedColumn, values: unknown[]): Promise<Choice[]> {
  const listed = (await column.choices?.(db)) ?? [];
  const kind = column.label === undefined ? undefined : (await listLabels()).kinds.find((k) => k.kind === column.label);
  const colors = new Map(kind?.values.map((v) => [v.ref, v.color]));
  const names = new Set(listed.map((c) => c.name));
  const others = [...new Set(values.filter((v) => typeof v === "string" && v !== "" && !names.has(v)) as string[])].sort((a, b) => a.localeCompare(b, "it"));
  return [
    ...listed.map((c) => ({ name: c.name, color: colors.get(c.ref) ?? undefined })),
    ...others.map((name) => ({ name })),
  ];
}

/** The records of a table of the site, and the choices of its columns by field. The ids are for the engine only: no other record has one like it, and they keep the order of the owner. */
export async function fixedContent(tableId: number, declared: FixedTable, fields: { id: number; baseKey: string | null }[]): Promise<{ records: RecordRow[]; choices: Map<number, Choice[]> }> {
  const rows = await declared.rows(db);
  const columns = declared.columns.flatMap((column) => {
    const field = fields.find((f) => f.baseKey === column.key);
    return field ? [{ column, field: String(field.id) }] : [];
  });
  const never = new Date(0).toISOString();
  const records = rows.map((row, index): RecordRow => ({
    id: index - tableId * 10_000_000,
    rowId: row.id,
    tableId,
    data: Object.fromEntries(columns.map(({ column, field }) => [field, cellValue(column, row.values[column.key])])),
    version: 1,
    createdAt: never,
    createdBy: null,
    updatedAt: never,
    updatedBy: null,
  }));
  const choices = new Map<number, Choice[]>();
  for (const { column, field } of columns) if (column.kind === "choice") choices.set(Number(field), await choicesOf(column, rows.map((r) => r.values[column.key])));
  return { records, choices };
}
