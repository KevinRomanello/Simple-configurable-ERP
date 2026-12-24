import {
  matchRegister, normalizeText, registerTimeline, zeroBalances,
  type Balances, type Changed, type SheetEntry, type SiteEntry,
} from "@erp/calc";
import { and, asc, eq, gte, lte, notInArray, sql } from "drizzle-orm";
import { ALL_ACTIVE, contracts } from "../../core/contracts";
import { invalid } from "../../core/errors";
import { fromCents, toCents } from "../../core/money";
import { runWrite, type Tx } from "../../core/tx";
import { db } from "../../db/client";
import { cashCategory, cashEntry, cashMethod, cashOpening } from "../../db/schema/treasury";
import { loadAccounts, type Account } from "./accounts.service";
import { insertAccount } from "./cash-lists.service";
import { loadRegister, assertCanManageCash, timelineOf } from "./cash.service";
import type { ApplyInput, SheetInput, SheetRowInput } from "./cash.schema";
import { entryLinks } from "./treasury.links";

// Loading the sheet of the treasury into the register (docs/registro-di-cassa.md, "L'import"):
// first a check that saves nothing, then one of two ways of applying it.

type Reader = Pick<Tx, "select">;
const yearOf = (date: string) => Number(date.slice(0, 4));

/** The year most rows of the sheet are in. */
function usualYear(rows: SheetRowInput[]): number {
  const counts = new Map<number, number>();
  for (const r of rows) counts.set(yearOf(r.on), (counts.get(yearOf(r.on)) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? Number(new Date().getFullYear());
}

const asSheetEntry = (r: SheetRowInput): SheetEntry => ({
  row: r.row, on: r.on, description: r.description, category: r.category, method: r.method, account: r.account, cents: r.cents, invoiceChecked: r.invoiceChecked,
});

/** The movements of a year as the sheet is compared with them: Voce and method by name. */
async function siteEntries(reader: Reader, year: number): Promise<SiteEntry[]> {
  const rows = await reader
    .select({ entry: cashEntry, category: cashCategory.name, method: cashMethod.name })
    .from(cashEntry)
    .leftJoin(cashCategory, eq(cashCategory.id, cashEntry.categoryId))
    .leftJoin(cashMethod, eq(cashMethod.id, cashEntry.methodId))
    .where(and(gte(cashEntry.entryOn, `${year}-01-01`), lte(cashEntry.entryOn, `${year}-12-31`)))
    .orderBy(asc(cashEntry.entryOn), asc(cashEntry.id));
  return rows.map(({ entry, category, method }) => ({
    id: entry.id, on: entry.entryOn, description: entry.description, category, method, account: entry.account, cents: toCents(entry.amount), invoiceChecked: entry.invoiceChecked,
  }));
}

export type Outside = "skip" | "own" | "year";

/** The same day and month in another year (29 February in a year without one is the 28th). */
function inYear(date: string, year: number): string {
  const day = date.slice(4);
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  return `${year}${day === "-02-29" && !leap ? "-02-28" : day}`;
}

/** The rows that count for a year: its own, and what is done with the ones of other years. */
function rowsFor(input: SheetInput, year: number, outside: Outside): SheetRowInput[] {
  if (outside === "own") return input.rows;
  return input.rows
    .filter((r) => outside === "year" || yearOf(r.on) === year)
    .map((r) => (yearOf(r.on) === year ? r : { ...r, on: inYear(r.on, year) }));
}

function unknownNames(names: (string | null)[], known: string[]): { name: string; rows: number }[] {
  const have = new Set(known.map(normalizeText));
  const counts = new Map<string, { name: string; rows: number }>();
  for (const name of names) {
    if (name === null || name.trim() === "" || have.has(normalizeText(name))) continue;
    const key = normalizeText(name);
    counts.set(key, { name: name.trim(), rows: (counts.get(key)?.rows ?? 0) + 1 });
  }
  return [...counts.values()].sort((a, b) => b.rows - a.rows || a.name.localeCompare(b.name));
}

/** What the sheet would give, year by year, with the balances worked out from its own rows. */
function sheetBalances(input: SheetInput, rows: SheetRowInput[], year: number, accounts: string[]): Balances {
  const opening = { ...zeroBalances(accounts), ...input.opening?.cents };
  const entries = rows.map((r) => ({ id: r.row, on: r.on, description: "", categoryId: null, methodId: null, account: r.account, cents: r.cents, invoiceChecked: false, sponsorship: false }));
  const { years } = registerTimeline(entries, Object.entries(opening).map(([account, cents]) => ({ year, account, cents })), accounts);
  return years.get(year)?.closing ?? opening;
}

// --- the accounts of the sheet: the sheet names them by the title above their columns ---------------------------------------------

/** A name without its accents either: a sheet says "Credit Agricole" for «Crédit Agricole». */
const plainName = (name: string) => normalizeText(name).normalize("NFD").replace(/\p{M}/gu, "");

/** The account a title of the sheet names: the one with that name, else the only one whose name is in it ("Cassa contanti" is CASSA). */
function accountNamed(title: string, accounts: Account[]): Account | undefined {
  const written = plainName(title);
  const inside = accounts.filter((a) => written.includes(plainName(a.name)));
  return accounts.find((a) => plainName(a.name) === written) ?? (inside.length === 1 ? inside[0] : undefined);
}

/** Every title of the sheet: the ones of its movements and of its opening balances. */
const titlesOf = (input: SheetInput) => [...new Set([...input.rows.map((r) => r.account), ...Object.keys(input.opening?.cents ?? {})])];

/** What the person chooses for a title to create its account: no key is like it (a key never has a colon). */
const CREATE = ":new";

/**
 * The key of the account of each title: by its name, or as the person chose for a title that is no account (the key of one, or `CREATE`);
 * null while it is neither.
 */
function accountKeys(input: SheetInput, accounts: Account[], chosen: Record<string, string>): Map<string, string | null> {
  return new Map(
    titlesOf(input).map((title) => {
      const pick = chosen[title];
      return [title, accountNamed(title, accounts)?.key ?? (pick === CREATE || accounts.some((a) => a.key === pick) ? pick! : null)];
    }),
  );
}

/** The sheet with the key of an account in place of each title; `keyOf` says which. Two titles of one account add up their openings. */
function withKeys(input: SheetInput, keyOf: (title: string) => string): SheetInput {
  const opening: Record<string, number> = {};
  for (const [title, cents] of Object.entries(input.opening?.cents ?? {})) opening[keyOf(title)] = (opening[keyOf(title)] ?? 0) + cents;
  return { ...input, rows: input.rows.map((r) => ({ ...r, account: keyOf(r.account) })), opening: input.opening && { ...input.opening, cents: opening } };
}

/** A title of the sheet that is not an account yet stands for itself in the check (a key never has a colon). */
const placeholder = (title: string) => `new:${title}`;

// --- replacing keeps what the budget is tied to ----------------------------------------------------------------------------------

/** The movements of the year that something of the budget is tied to (lines they paid, an inflow they received), also while it is off. */
async function tiedEntries(reader: Tx | typeof db, site: SiteEntry[]): Promise<SiteEntry[]> {
  const tied = new Set((await contracts.ask(entryLinks, ALL_ACTIVE, reader, {})).filter((l) => l.inflow !== null || l.lines.length > 0).map((l) => l.entryId));
  return site.filter((e) => tied.has(e.id));
}

/**
 * The row of the sheet each of these movements is: the same day and amount, better if the text or the account are the same too (the
 * sheet may have put it on another account, or say it with other words). By the id of the movement; one that has no row is not there.
 */
function rowsOfEntries(entries: SiteEntry[], rows: SheetRowInput[]): Map<number, SheetRowInput> {
  const found = new Map<number, SheetRowInput>();
  const free = new Set(rows);
  for (const e of entries) {
    const likeness = (r: SheetRowInput) => (normalizeText(r.description) === normalizeText(e.description) ? 2 : 0) + (r.account === e.account ? 1 : 0);
    const [best] = [...free].filter((r) => r.on === e.on && r.cents === e.cents).sort((a, b) => likeness(b) - likeness(a));
    if (!best) continue;
    found.set(e.id, best);
    free.delete(best);
  }
  return found;
}

/** The check: what is in the sheet against what is in the register, saving nothing. */
export async function previewImport(sheet: SheetInput, options: { year?: number; outside: Outside; accountMap: Record<string, string> }) {
  await assertCanManageCash();
  const year = options.year ?? usualYear(sheet.rows);
  const [site, categories, methods, register] = await Promise.all([
    siteEntries(db, year),
    db.select({ name: cashCategory.name, sponsorship: cashCategory.sponsorship }).from(cashCategory),
    db.select({ name: cashMethod.name }).from(cashMethod),
    loadRegister(),
  ]);
  const keys = accountKeys(sheet, register.accounts, options.accountMap);
  const keyOf = (title: string) => {
    const key = keys.get(title);
    return key && key !== CREATE ? key : placeholder(title);
  };
  const input = withKeys(sheet, keyOf);
  const rows = rowsFor(input, year, options.outside);
  const outside = input.rows.filter((r) => yearOf(r.on) !== year);
  // the columns of the check: the accounts of the register, then the titles of the sheet that are none of them
  const columns = [
    ...register.accounts.map((a) => ({ key: a.key, name: a.name })),
    ...titlesOf(sheet).filter((t) => keyOf(t) === placeholder(t)).map((t) => ({ key: placeholder(t), name: t })),
  ];
  const outsideEffect = zeroBalances(columns.map((c) => c.key));
  for (const r of outside) outsideEffect[r.account] = (outsideEffect[r.account] ?? 0) + r.cents;
  const match = matchRegister(rows.filter((r) => yearOf(r.on) === year).map(asSheetEntry), site);
  const byRow = new Map(rows.map((r) => [r.row, r]));
  const siteById = new Map(site.map((s) => [s.id, s]));
  const defaultSponsorship = new Set(categories.filter((c) => c.sponsorship).map((c) => normalizeText(c.name)));
  const years = new Map<number, number>();
  for (const r of input.rows) years.set(yearOf(r.on), (years.get(yearOf(r.on)) ?? 0) + 1);
  const closing = { ...zeroBalances(columns.map((c) => c.key)), ...(timelineOf(register).years.get(year)?.closing ?? {}) };
  const tied = await tiedEntries(db, site);
  const keptByReplace = rowsOfEntries(tied, rows);
  const rowsOf = (title: string) => sheet.rows.filter((r) => r.account === title).length;

  return {
    year,
    accounts: columns,
    /** Titles of the sheet that are no account of the register by name: they are mapped to one, or created. */
    unknownAccounts: titlesOf(sheet).filter((t) => !accountNamed(t, register.accounts)).map((name) => ({ name, rows: rowsOf(name) })),
    years: [...years.entries()].map(([y, n]) => ({ year: y, rows: n })).sort((a, b) => a.year - b.year),
    rows: { total: input.rows.length, used: rows.length, outsideYear: outside.length },
    outside: outside.slice(0, 50).map((r) => ({ row: r.row, on: r.on, description: r.description, account: r.account, cents: r.cents })),
    /** What the rows of other years add to each account: with them left out, the balances part from the sheet's by this. */
    outsideEffect,
    same: match.same,
    changed: match.changed.slice(0, 200).map((c) => ({ ...c, description: byRow.get(c.row)?.description ?? "", siteDescription: siteById.get(c.entryId)?.description ?? "" })),
    changedCount: match.changed.length,
    added: match.added.slice(0, 500).map((row) => ({ row, on: byRow.get(row)!.on, description: byRow.get(row)!.description, account: byRow.get(row)!.account, cents: byRow.get(row)!.cents })),
    addedCount: match.added.length,
    onlySite: match.onlySite.length,
    /** Replacing the year: how many movements tied to the budget stay as they are tied, and the ones the sheet does not have. */
    tied: {
      kept: keptByReplace.size,
      lost: tied.filter((e) => !keptByReplace.has(e.id)).map((e) => ({ id: e.id, on: e.on, description: e.description, account: e.account, cents: e.cents })),
    },
    noCategory: rows.filter((r) => r.category === null || r.category.trim() === "").length,
    unknownCategories: unknownNames(rows.map((r) => r.category), categories.map((c) => c.name)),
    unknownMethods: unknownNames(rows.map((r) => r.method), methods.map((m) => m.name)),
    sponsorshipAdded: match.added.filter((row) => byRow.get(row)!.cents > 0 && defaultSponsorship.has(normalizeText(byRow.get(row)!.category))).length,
    balances: { sheet: sheetBalances(input, rows.filter((r) => yearOf(r.on) === year), year, columns.map((c) => c.key)), site: closing },
    hasOpening: input.opening !== null,
  };
}

// --- applying --------------------------------------------------------------------------------------

/** The ids of the Voci or methods of the sheet, creating (or mapping) the ones the site does not have yet. */
async function resolveNames(
  tx: Tx,
  table: typeof cashCategory | typeof cashMethod,
  names: (string | null)[],
  mapped: Record<string, number | null>,
): Promise<{ idOf: (name: string | null) => number | null; sponsorship: (name: string | null) => boolean }> {
  const rows = await tx.select().from(table);
  const ids = new Map<string, number>(rows.map((r) => [normalizeText(r.name), r.id]));
  const sponsorship = new Map<string, boolean>(rows.map((r) => [normalizeText(r.name), "sponsorship" in r ? (r.sponsorship as boolean) : false]));
  const [last] = await tx.select({ position: sql<number>`coalesce(max(${table.position}), 0)::int` }).from(table);
  let position = last?.position ?? 0;
  for (const name of names) {
    if (name === null || name.trim() === "" || ids.has(normalizeText(name))) continue;
    const target = mapped[name.trim()];
    if (target != null) {
      if (!rows.some((r) => r.id === target)) throw invalid(`"${name}" is mapped to something that does not exist`);
      ids.set(normalizeText(name), target);
      sponsorship.set(normalizeText(name), Boolean(rows.find((r) => r.id === target && "sponsorship" in r && r.sponsorship)));
      continue;
    }
    position += 1;
    const [created] = await tx.insert(table).values({ name: name.trim(), position }).returning({ id: table.id });
    ids.set(normalizeText(name), created!.id);
    sponsorship.set(normalizeText(name), false);
  }
  return {
    idOf: (name) => (name === null || name.trim() === "" ? null : (ids.get(normalizeText(name)) ?? null)),
    sponsorship: (name) => sponsorship.get(normalizeText(name)) ?? false,
  };
}

/**
 * Applies the sheet. `add`: what the register does not have is added, nothing is deleted, and the rows
 * with something written differently are changed only if asked. `replace`: the year's movements are
 * deleted and the sheet is loaded as it is, with its opening balances; the ones the budget is tied to are
 * not deleted but become their row of the sheet, so that the ties stay. One transaction either way.
 */
export async function applyImport(sheet: ApplyInput) {
  const actor = await assertCanManageCash();
  const year = sheet.year ?? usualYear(sheet.rows);
  if (sheet.mode === "replace" && sheet.confirmYear !== year) throw invalid(`Type the year ${year} to confirm that its movements are replaced`);

  return runWrite(actor, async (tx) => {
    const input = { ...sheet, ...withKeys(sheet, await resolveAccounts(tx, sheet)) };
    const rows = rowsFor(input, year, input.outside);
    const categories = await resolveNames(tx, cashCategory, rows.map((r) => r.category), input.categoryMap);
    const methods = await resolveNames(tx, cashMethod, rows.map((r) => r.method), input.methodMap);
    const values = (r: SheetRowInput) => ({
      entryOn: r.on,
      description: r.description.trim(),
      categoryId: categories.idOf(r.category),
      methodId: methods.idOf(r.method),
      account: r.account,
      amount: fromCents(r.cents),
      invoiceChecked: r.invoiceChecked,
      sponsorship: r.cents > 0 && categories.sponsorship(r.category),
    });
    const insert = async (list: SheetRowInput[]) => {
      for (let i = 0; i < list.length; i += 500) await tx.insert(cashEntry).values(list.slice(i, i + 500).map(values));
    };
    const result = { mode: input.mode, year, added: 0, deleted: 0, updated: 0, kept: 0, openings: 0 };

    if (input.mode === "replace") {
      const kept = rowsOfEntries(await tiedEntries(tx, await siteEntries(tx, year)), rows);
      for (const [id, r] of kept) await tx.update(cashEntry).set(values(r)).where(eq(cashEntry.id, id));
      const deleted = await tx
        .delete(cashEntry)
        .where(and(gte(cashEntry.entryOn, `${year}-01-01`), lte(cashEntry.entryOn, `${year}-12-31`), notInArray(cashEntry.id, [...kept.keys()])))
        .returning({ id: cashEntry.id });
      const already = new Set(kept.values());
      await insert(rows.filter((r) => !already.has(r)));
      Object.assign(result, { deleted: deleted.length, added: rows.length - kept.size, kept: kept.size });
    } else {
      const inYear = rows.filter((r) => yearOf(r.on) === year);
      const match = matchRegister(inYear.map(asSheetEntry), await siteEntries(tx, year));
      const added = new Set(match.added);
      // rows of other years that were asked for are plain additions of their own year
      const outside = rows.filter((r) => yearOf(r.on) !== year);
      const outsideMatch = outside.length > 0 ? matchOutside(outside, await siteEntriesOf(tx, outside)) : new Set<number>();
      const toAdd = [...inYear.filter((r) => added.has(r.row)), ...outside.filter((r) => outsideMatch.has(r.row))];
      await insert(toAdd);
      result.added = toAdd.length;
      if (input.updateChanged) result.updated = await updateChanged(tx, match.changed, new Map(rows.map((r) => [r.row, r])), values);
    }

    if (input.opening) result.openings = await setOpenings(tx, year, input.opening.cents, input.mode === "replace");
    return result;
  }, { undoable: false }); // an import is not undone with Ctrl+Z (docs/accesso-e-storico.md, §8.4): it is redone with the same file
}

/**
 * The key of the account of each title of the sheet, creating the ones the person chose to create. Refused while a title is no account of
 * the register and nothing was chosen for it: its movements would have nowhere to go. A closed account takes the movements of its sheet too.
 */
async function resolveAccounts(tx: Tx, sheet: ApplyInput): Promise<(title: string) => string> {
  const keys = accountKeys(sheet, await loadAccounts(tx), sheet.accountMap);
  for (const [title, key] of keys) {
    if (key === null) throw invalid(`Choose the account of the columns "${title}" of the sheet: one of the register, or a new one`);
    if (key === CREATE) keys.set(title, (await insertAccount(tx, { name: title.trim().slice(0, 40) })).key);
  }
  return (title) => keys.get(title)!;
}

/** Rows of other years, one year at a time against the register: which ones it does not have. */
async function siteEntriesOf(tx: Tx, rows: SheetRowInput[]): Promise<Map<number, SiteEntry[]>> {
  const years = [...new Set(rows.map((r) => yearOf(r.on)))];
  // inside the transaction: one year after the other (its single connection takes one query at a time)
  const found = new Map<number, SiteEntry[]>();
  for (const y of years) found.set(y, await siteEntries(tx, y));
  return found;
}

function matchOutside(rows: SheetRowInput[], site: Map<number, SiteEntry[]>): Set<number> {
  const added = new Set<number>();
  for (const [y, entries] of site) for (const row of matchRegister(rows.filter((r) => yearOf(r.on) === y).map(asSheetEntry), entries).added) added.add(row);
  return added;
}

async function updateChanged(
  tx: Tx,
  changed: Changed[],
  byRow: Map<number, SheetRowInput>,
  values: (r: SheetRowInput) => { description: string; categoryId: number | null; methodId: number | null; invoiceChecked: boolean },
): Promise<number> {
  for (const c of changed) {
    const { description, categoryId, methodId, invoiceChecked } = values(byRow.get(c.row)!);
    await tx.update(cashEntry).set({ description, categoryId, methodId, invoiceChecked }).where(eq(cashEntry.id, c.entryId));
  }
  return changed.length;
}

/** The opening balances of the sheet for the year: replacing sets them all; adding fills only the ones not typed yet. */
async function setOpenings(tx: Tx, year: number, cents: Balances, overwrite: boolean): Promise<number> {
  const existing = new Set((await tx.select({ account: cashOpening.account }).from(cashOpening).where(eq(cashOpening.year, year))).map((o) => o.account));
  let written = 0;
  for (const account of Object.keys(cents)) {
    if (!overwrite && existing.has(account)) continue;
    await tx
      .insert(cashOpening)
      .values({ year, account, amount: fromCents(cents[account]!) })
      .onConflictDoUpdate({ target: [cashOpening.year, cashOpening.account], set: { amount: fromCents(cents[account]!) } });
    written += 1;
  }
  return written;
}
