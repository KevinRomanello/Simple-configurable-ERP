import { ALL_ACTIVE, contracts, defineDeclaration, defineEvent, defineQuestion, type Active, type Db } from "../core/contracts";
import { forbidden } from "../core/errors";
import { activeStorage } from "./appmodules/appmodules.context";
import type { Tx } from "../core/tx";
import type { Role, User } from "./auth/auth.service";

// What the core asks the modules and tells them (docs/moduli-architettura.md, §5): the modules answer and listen from their own
// `*.contract.ts`, and the core never reads their tables. This is the only file of `platform/` the modules import for it.

/**
 * Who is on for the request being served, as the switches of the modules said when it came in (Settings › App › Modules). The modules and
 * the bridges that are turned off do not answer a question that is a feature and do not hear an event that is one (the ones that keep the
 * data in order reach everybody). Outside a request (a script, a test of a service) everybody is on.
 */
export function currentActive(): Active {
  return activeStorage.getStore() ?? ALL_ACTIVE;
}

// --- the parts of the ERP ------------------------------------------------------------------------

/** A module, as it presents itself: it answers under `/api/<key>/…`, and an admin can turn it off (Settings › App › Modules). */
export interface ModuleInfo {
  key: string;
  label: string;
  description: string;
  /** Its place in Settings › App › Modules: the order of the menu. */
  order: number;
}

/** A bridge: it answers under `/api/<key>/…` and is on only while all the modules it joins (`needs`) are on; it has no switch of its own. */
export interface BridgeInfo {
  key: string;
  needs: string[];
  /** What goes off with it, as Settings says under each of its modules («TO PAY, the inflows received…»). */
  hides: string;
}

/** Each module and bridge presents itself in its contract; the switches, the gate of the addresses and GET /api/me read it. */
export const moduleInfo = defineDeclaration<ModuleInfo>("moduleInfo");
export const bridgeInfo = defineDeclaration<BridgeInfo>("bridgeInfo");

// --- who uses a thing of a common list ------------------------------------------------------------

/** The common lists whose entries other modules write by name or point at (the category of a line or of an item, a VAT rate, a season). */
export type UsageKind = "category" | "vatRate" | "season";

/** One entry of a list. `key` is how the answer names it; `name` is what the rows that use it hold (the name, the rate). */
export interface UsageSubject {
  key: string;
  name: string;
  id?: number;
}

/** What uses the entry `key`: `count` of `label` ("12 budget lines"). */
export interface UsageRow {
  key: string;
  label: string;
  count: number;
}

/**
 * «Who uses these?»: every module answers with what of it uses the entries, **on or off**. It guards a deletion: a category that the lines
 * of a budget turned off still hold by name is in use, and deleting it would leave those lines with a category that is gone when the
 * budget is turned on again (docs/moduli-architettura.md, §8.7).
 */
export const usedBy = defineQuestion<{ kind: UsageKind; subjects: UsageSubject[] }, UsageRow[]>("usedBy", "data");

/** What uses each of `subjects`, by key: the labels with their counts, in the order of the modules (off ones too); an entry nobody uses is not there. */
export async function usageOf(db: Db, kind: UsageKind, subjects: UsageSubject[]): Promise<Map<string, UsageRow[]>> {
  const answers = (await contracts.collect(usedBy, currentActive(), db, { kind, subjects })).flat();
  const byKey = new Map<string, UsageRow[]>();
  for (const row of answers.filter((r) => r.count > 0)) {
    const rows = byKey.get(row.key) ?? [];
    const same = rows.find((r) => r.label === row.label);
    if (same) same.count += row.count;
    else rows.push({ ...row });
    byKey.set(row.key, rows);
  }
  return byKey;
}

/** How many things use an entry, all labels together (the USED BY column of Settings). */
export const totalUse = (rows: UsageRow[] | undefined) => (rows ?? []).reduce((sum, r) => sum + r.count, 0);

// --- what happens to the data of the modules when the core changes ---------------------------------

/** A category was renamed: every module that writes it by name changes its rows, whether it is on or off. */
export const lookupRenamed = defineEvent<{ kind: "category"; from: string; to: string }>("lookupRenamed", "data");

/** A category was created in Settings: the owners that keep something for each category start it (the fields an item of it shows). */
export const categoryCreated = defineEvent<{ categoryId: number }>("categoryCreated", "data");

/** A season was added (`fromSeasonId`: the latest before it, if there is one): every module prepares its part of it, whether it is on or off. */
export const seasonCreated = defineEvent<{ seasonId: number; fromSeasonId: number | null }>("seasonCreated", "data");

// --- how the History names a row -----------------------------------------------------------------

/** What a row of the History looks like: its columns as the trigger wrote them. */
export type AuditRow = Record<string, unknown>;

/** The text of a column of a row of the History, or nothing. */
export const auditText = (row: AuditRow, key: string) => (typeof row[key] === "string" ? (row[key] as string) : "");

/** Each owner says how to name the rows of its tables in the History: a function per table. */
export const auditLabels = defineDeclaration<Record<string, (row: AuditRow) => string>>("auditLabels");

// --- the labels ----------------------------------------------------------------------------------

/** The colours of a label: names, that the site gives a shade for its light and its dark look (theme/tokens.css). The `deep` ones are the strong tone of a colour. */
export const LABEL_COLORS = [
  "grey", "red", "orange", "amber", "lime", "green", "teal", "sky", "blue", "violet", "purple", "pink",
  "deep-grey", "deep-red", "deep-orange", "deep-amber", "deep-green", "deep-teal", "deep-blue", "deep-violet",
] as const;
export type LabelColor = (typeof LABEL_COLORS)[number];

/** A kind of value the site shows as a coloured label (docs/etichette.md): a list, or the states of something. */
export interface LabelKind {
  kind: string;
  /** What Settings calls it. */
  title: string;
  /** The values that are in the code (the states): an admin changes their names and colours, not which they are. */
  fixed?: { key: string; name: string; color: LabelColor }[];
  /** For a list: its entries by id, with what the rows that use them hold (the id itself, or the name of a category). */
  refs?: (db: Db) => Promise<Map<string, string>>;
}

/** `refs` of a list whose rows are held by id. */
export const labelIds = (entries: { id: number }[]) => new Map(entries.map((e) => [String(e.id), String(e.id)]));

/** Each owner declares the kinds of values of its own; the core keeps what an admin chose for them (`label`). */
export const labelKinds = defineDeclaration<LabelKind>("labelKinds");

// --- the tables an owner publishes ---------------------------------------------------------------

/** A column of a published table. */
export interface FixedColumn {
  /** Names it for good (the saved views hold it): never changed, never used again for another. */
  key: string;
  name: string;
  /** money: whole cents in the rows. */
  kind: "text" | "longtext" | "number" | "money" | "date" | "checkbox" | "choice";
  /** number: how many decimals. */
  precision?: number;
  /** choice: what can be in it, in its order; a row may hold something else (an entry that is gone). Without, what the rows hold. */
  choices?: (db: Db) => Promise<{ name: string; /** What its label is called by. */ ref: string }[]>;
  /** choice: the kind of its labels (docs/etichette.md). */
  label?: string;
  description?: string;
}

/** A row: its id in the table of the owner, and its values by the key of the column; null for nothing. */
export interface FixedRow {
  id: number;
  values: Record<string, unknown>;
}

/**
 * A table an owner lets be looked at as a whole (docs/registry-tabelle-fisse.md): the movements of the register, the lines of the budget.
 * The rows are the ones its own pages show, worked out by the same functions. Its values are changed in the pages, not here.
 */
export interface FixedTable {
  /** "cash-entry": names it for good. */
  key: string;
  /** The heading it is listed under ("Treasury"). */
  section: string;
  name: string;
  description: string;
  columns: FixedColumn[];
  /** The key of the column that names a row. */
  title: string;
  /** The page of the site its rows are changed in ("/register"), when it is one. */
  page?: string;
  /** Every row, whoever asks (who may is `canRead`). */
  rows: (db: Db) => Promise<FixedRow[]>;
  canRead: (user: User) => boolean;
  /** Who names its columns and keeps its views. */
  canManage: (user: User) => boolean;
}

/** Each owner declares the tables it publishes; a table of an owner that is off is not there. */
export const fixedTables = defineDeclaration<FixedTable>("fixedTables");

// --- Ctrl+Z --------------------------------------------------------------------------------------

/** A row of the History that Ctrl+Z puts back: the change the trigger wrote, with the row before and after it. */
export interface UndoRow {
  table: string;
  rowId: number;
  action: "insert" | "update" | "delete";
  before: AuditRow | null;
  after: AuditRow | null;
}

/**
 * How an owner lets Ctrl+Z put back the rows of its tables (docs/accesso-e-storico.md, §8.5): the tables it puts back and the ones it
 * keeps out, the check that refuses what the person could not do today (the rules of its own services: permissions, the season open),
 * and what to do once the rows are back. Every table with a history is in the rule of exactly one owner (a test checks it).
 */
export interface UndoRule {
  tables: string[];
  /** Tables of the owner with a history that Ctrl+Z never puts back (a key of a service, a file). */
  never?: string[];
  /** Throws (403, 409…) when the person could not make today the change that putting these rows back is. `rows` are of the owner's tables. */
  check: (tx: Tx, rows: UndoRow[], user: User) => Promise<void>;
  /** After the rows are back, in the same transaction (the listeners of the registry); what it returns runs after the commit (its webhooks). */
  after?: (tx: Tx, rows: UndoRow[], user: User) => Promise<(() => void) | void>;
  /** What the message adds about these rows (what does not come back with them), or null. */
  note?: (rows: UndoRow[]) => string | null;
}

/** Each owner says how Ctrl+Z puts back the rows of its tables; the core does not know the tables. */
export const undoRules = defineDeclaration<UndoRule>("undoRules");

/** A number in a column of a row of the History (an id), or null. */
export const auditNumber = (row: AuditRow | null, key: string): number | null => (typeof row?.[key] === "number" ? (row[key] as number) : null);

/** The numbers in a column (an id) of the rows of one table, before and after the change, each once. */
export function undoIds(rows: UndoRow[], table: string, key = "id"): number[] {
  const ids = rows.filter((r) => r.table === table).flatMap((r) => [auditNumber(r.before, key), auditNumber(r.after, key)]);
  return [...new Set(ids.filter((id): id is number => id !== null))];
}

/** A check for the tables that only need a permission: refuses with `message` the person who does not have it today. */
export const undoNeeds =
  (permission: string, message: string) =>
  async (_tx: Tx, _rows: UndoRow[], user: User): Promise<void> => {
    if (!can(user, permission)) throw forbidden(message);
  };

// --- the boxes of a person ----------------------------------------------------------------------

/** A box of a person that a module offers (Treasury, Sponsors): what the Users page calls it and who may have it. */
export interface UserFlag {
  key: string;
  label: string;
  explanation: string;
  /** The roles that may have it: a box is cleared when the person is made something else. */
  roles: Role[];
}

/** Each module declares its boxes at the start; the core keeps who has them (`user_flag`) and does not know what they are for. */
export const userFlags = defineDeclaration<UserFlag>("userFlags");

/** The boxes of the modules that are on, in the order the modules were read. */
export const declaredFlags = (): UserFlag[] => contracts.declared(userFlags, currentActive());

/** Every box any module declares, on or off: what a role may keep does not depend on the switches. */
export const everyFlag = (): UserFlag[] => contracts.declared(userFlags, ALL_ACTIVE);

// --- what a person may do ------------------------------------------------------------------------

/** A rule of a permission, as the module that knows it writes it: the person's role and boxes in, yes or no out. */
export interface PermissionRule {
  /** The name of the permission (`canManageCash`): the interface is told it in GET /api/me. */
  key: string;
  rule: (user: { role: Role; flags: string[] }) => boolean;
}

/** Each module (or bridge) declares the rules of the permissions it knows: the treasury says who keeps the money, the bridge who may change the inflows. */
export const permissionRules = defineDeclaration<PermissionRule>("permissionRules");

/**
 * Whether any rule declared for `key` says yes: a bridge can widen what a module allows. The rules of every owner count, on or off: turning
 * a module off hides it, it does not change what a person may do (with the treasury off, the BANK of CASH FLOW is still written by hand by
 * who kept the money; docs/moduli-architettura.md, G8).
 */
export function can(user: { role: Role; flags: string[] }, key: string): boolean {
  return contracts.declared(permissionRules, ALL_ACTIVE).some((p) => p.key === key && p.rule(user));
}
