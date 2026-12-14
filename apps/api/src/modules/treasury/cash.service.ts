import { balancesAt, balancesAtStart, registerTimeline, registerWindow, totalOf, type Balances, type CashAccount, type Opening, type RegisterEntry, type Timeline } from "@erp/calc";
import { and, asc, count, eq, gte, lte } from "drizzle-orm";
import { conflict, forbidden, invalid, notFound } from "../../core/errors";
import { fromCents, toCents } from "../../core/money";
import { today } from "../../core/today";
import { contracts } from "../../core/contracts";
import { runWrite, type Tx } from "../../core/tx";
import { db } from "../../db/client";
import { cashCategory, cashEntry, cashMethod, cashOpening, cashYear } from "../../db/schema/treasury";
import { canManageCash, getCurrentUser } from "../../platform/auth/auth.service";
import { currentActive } from "../../platform/platform.public";
import { assertAccount, countedOf, keysOf, loadAccounts, type Account } from "./accounts.service";
import type { CreateEntryInput, UpdateEntryInput } from "./cash.schema";
import { periodOf, type Period } from "./period";
import { entryChanging, entryLinks, type EntryLink } from "./treasury.links";
import { readTogether } from "../../core/tx";

// The register of the team's money (docs/registro-di-cassa.md): every movement on its accounts (Cassa, Banca, Paypal and the ones
// added in Settings). Balances are never stored: they are worked out from the movements at every reading.

type Reader = Pick<Tx, "select">;
type EntryRow = typeof cashEntry.$inferSelect;

/** Only the treasury and the admins: the descriptions carry the names of members and sponsors. */
export async function assertCanManageCash() {
  const actor = await getCurrentUser();
  if (!(await canManageCash(actor))) throw forbidden("Only the treasury and the admins can use the register");
  return actor;
}

const entryOf = (row: EntryRow): RegisterEntry => ({
  id: row.id,
  on: row.entryOn,
  description: row.description,
  categoryId: row.categoryId,
  methodId: row.methodId,
  account: row.account,
  cents: toCents(row.amount),
  invoiceChecked: row.invoiceChecked,
  sponsorship: row.sponsorship,
});

/** The register as its balances are worked out from it: every movement, every opening balance and the accounts. */
export interface Register {
  entries: RegisterEntry[];
  openings: Opening[];
  accounts: Account[];
}

/** Every movement, every opening balance and the accounts: the register is small, and its balances run through all of it. */
export async function loadRegister(reader: Reader = db): Promise<Register> {
  const [entries, openings, accounts] = await readTogether(
    reader,
    () => reader.select().from(cashEntry).orderBy(asc(cashEntry.entryOn), asc(cashEntry.id)),
    () => reader.select().from(cashOpening),
    () => loadAccounts(reader),
  );
  return {
    entries: entries.map(entryOf),
    openings: openings.map((o) => ({ year: o.year, account: o.account, cents: toCents(o.amount) })),
    accounts,
  };
}

/** The running balances of the whole register. */
export const timelineOf = (register: Register): Timeline => registerTimeline(register.entries, register.openings, keysOf(register.accounts));

const yearOf = (day: string) => Number(day.slice(0, 4));

/** The years added by hand (they are there before they have anything). */
export async function loadAddedYears(reader: Reader = db): Promise<number[]> {
  return (await reader.select({ year: cashYear.year }).from(cashYear)).map((r) => r.year);
}

/** The calendar years of the register: this one, the ones with a movement or an opening, the ones added by hand; newest first. */
export function registerYears(register: Pick<Register, "entries" | "openings">, added: number[]): number[] {
  const years = [yearOf(today()), ...register.entries.map((e) => yearOf(e.on)), ...register.openings.map((o) => o.year), ...added];
  return [...new Set(years)].sort((a, b) => b - a);
}

/** A row of the balances, among the movements: the start of the period, or a 1 January inside it. */
export interface OpeningRow {
  on: string;
  balances: Balances;
  total: number;
  /** Which accounts have an opening typed on that day; null when none can be typed there (the start of a season). */
  typed: Record<CashAccount, boolean> | null;
  /** For the typed accounts, how much they differ from where the year before ended; null when none does, or there is nothing before. */
  gap: Partial<Balances> | null;
}

/** How much the openings typed for a year differ from what the year before ended with, for the accounts that differ. */
function gapOf(timeline: Timeline, year: number, typed: Set<CashAccount>): Partial<Balances> | null {
  const balances = timeline.years.get(year);
  if (!balances?.carried) return null;
  const gap = [...typed].map((a) => [a, (balances.opening[a] ?? 0) - (balances.carried![a] ?? 0)] as const).filter(([, cents]) => cents !== 0);
  return gap.length > 0 ? (Object.fromEntries(gap) as Partial<Balances>) : null;
}

/**
 * The rows of the balances of a period, in the order they go among the movements: what it starts with (on a 1 January, with the boxes
 * of its typed openings; on 1 September, computed), then every other 1 January inside it that has an opening typed for some account.
 */
function openingRows(timeline: Timeline, register: Register, period: Period): OpeningRow[] {
  const { openings, accounts } = register;
  const row = (on: string, typed: Set<CashAccount> | null): OpeningRow => {
    const balances = balancesAtStart(timeline, on);
    return {
      on,
      balances,
      total: totalOf(balances, countedOf(accounts)),
      typed: typed && Object.fromEntries(accounts.map((a) => [a.key, typed.has(a.key)])),
      gap: typed && gapOf(timeline, yearOf(on), typed),
    };
  };
  const rows = period.from.endsWith("-01-01") ? [] : [row(period.from, null)];
  for (let year = yearOf(period.from); `${year}-01-01` <= period.to; year++) {
    const day = `${year}-01-01`;
    const typed = new Set(openings.filter((o) => o.year === year).map((o) => o.account));
    if (day === period.from || (day > period.from && typed.size > 0)) rows.push(row(day, typed));
  }
  return rows;
}

/**
 * The accounts as the register of a period shows them, with `shown` on the ones that have their columns: the open ones, and a closed one
 * only where it has a movement or a balance that is not zero.
 */
function accountsShown(accounts: Account[], window: ReturnType<typeof registerWindow>) {
  const busy = new Set(window.rows.map((r) => r.entry.account));
  return accounts.map((a) => ({ ...a, shown: !a.closed || busy.has(a.key) || window.opening[a.key] !== 0 || window.closing[a.key] !== 0 }));
}

/**
 * The register of a period: a calendar year (default: the current one) or the season chosen in the site, with the balances after every
 * movement, which are the ones of the whole register whatever the period.
 */
export async function getRegister(query: { by?: "year" | "season"; year?: number }) {
  await assertCanManageCash();
  // the movements, what they are tied to and the years added are separate reads: they go to the database together
  const [period, register, links, added] = await Promise.all([periodOf(query), loadRegister(), loadLinks(), loadAddedYears()]);
  const timeline = timelineOf(register);
  const window = registerWindow(timeline, period.from, period.to);
  const counted = countedOf(register.accounts);
  const year = Number(period.name);
  return {
    period,
    years: registerYears(register, added),
    accounts: accountsShown(register.accounts, window),
    openings: openingRows(timeline, register, period),
    closing: window.closing,
    total: { opening: totalOf(window.opening, counted), closing: totalOf(window.closing, counted) },
    /** The year shown was added by hand and has nothing in it: it can be taken away. */
    removable:
      period.by === "year" && added.includes(year) && !register.entries.some((e) => yearOf(e.on) === year) && !register.openings.some((o) => o.year === year),
    entries: window.rows.map((r) => movementOf(r, counted, links)),
  };
}

/** A movement as the register shows it: with the balances after it and what it is tied to. */
const movementOf = (r: Timeline["rows"][number], counted: CashAccount[], links: Map<number, EntryLink>) =>
  ({ ...r.entry, balances: r.balances, total: totalOf(r.balances, counted), ...tiesOf(links.get(r.entry.id)) });

/** Every movement there is, as the register shows them. */
export async function allMovements() {
  const [register, links] = await Promise.all([loadRegister(), loadLinks()]);
  const counted = countedOf(register.accounts);
  return timelineOf(register).rows.map((r) => movementOf(r, counted, links));
}

/** Adds a year to the register, with the balances of its 1 January that are given (the others carry over from the year before). */
export async function addYear(input: { year: number; openings?: Record<CashAccount, string> }) {
  const actor = await assertCanManageCash();
  return runWrite(actor, async (tx) => {
    const [register, added] = await readTogether(tx, () => loadRegister(tx), () => loadAddedYears(tx));
    if (registerYears(register, added).includes(input.year)) throw conflict(`${input.year} is already in the register`);
    await tx.insert(cashYear).values({ year: input.year });
    const typed = Object.entries(input.openings ?? {});
    for (const [account] of typed) await assertAccount(tx, account, true);
    if (typed.length > 0) await tx.insert(cashOpening).values(typed.map(([account, amount]) => ({ year: input.year, account, amount })));
    return { year: input.year };
  });
}

/** Takes away a year added by hand, while it has nothing: no movement and no opening balance. */
export async function removeYear(year: number) {
  const actor = await assertCanManageCash();
  await runWrite(actor, async (tx) => {
    const [found] = await tx.select({ id: cashYear.id }).from(cashYear).where(eq(cashYear.year, year));
    if (!found) throw notFound("Year");
    const [moves] = await tx.select({ n: count() }).from(cashEntry).where(and(gte(cashEntry.entryOn, `${year}-01-01`), lte(cashEntry.entryOn, `${year}-12-31`)));
    if (moves!.n > 0) throw conflict(`${year} has ${moves!.n} ${moves!.n === 1 ? "movement" : "movements"}: it cannot be taken away`);
    const [opened] = await tx.select({ id: cashOpening.id }).from(cashOpening).where(eq(cashOpening.year, year)).limit(1);
    if (opened) throw conflict(`${year} has an opening balance: it cannot be taken away`);
    await tx.delete(cashYear).where(eq(cashYear.id, found.id));
  });
}

/** What a movement is tied to, from whoever ties them (the bridge to the budget): by movement; a movement tied to nothing is not there. */
async function loadLinks() {
  const links = await contracts.ask(entryLinks, currentActive(), db, {});
  return new Map<number, EntryLink>(links.map((l) => [l.entryId, l]));
}

/** What a movement is tied to, as the register shows it (a movement tied to nothing has none). */
const tiesOf = (link: EntryLink | undefined): Pick<EntryLink, "inflow" | "lines"> => ({ inflow: link?.inflow ?? null, lines: link?.lines ?? [] });

/** What the accounts that count in the total held at the end of a day, for the BANK of CASH FLOW; null if the register knows nothing up to then. */
export async function registerTotalAt(reader: Reader, date: string): Promise<number | null> {
  const { entries, openings, accounts } = await loadRegister(reader);
  const held = balancesAt(entries, openings, date, keysOf(accounts));
  return held && totalOf(held, countedOf(accounts));
}

// --- the movements ---------------------------------------------------------------------------------

export async function assertListed(tx: Tx, categoryId: number | null | undefined, methodId: number | null | undefined) {
  if (categoryId != null) {
    const [found] = await tx.select({ id: cashCategory.id }).from(cashCategory).where(eq(cashCategory.id, categoryId));
    if (!found) throw invalid("That Voce does not exist");
  }
  if (methodId != null) {
    const [found] = await tx.select({ id: cashMethod.id }).from(cashMethod).where(eq(cashMethod.id, methodId));
    if (!found) throw invalid("That payment method does not exist");
  }
}

/** The signed amount as the database stores it, and the sponsorship box, which only money in can have. */
function money(direction: "in" | "out", amount: string, sponsorship: boolean) {
  return { amount: fromCents(direction === "in" ? toCents(amount) : -toCents(amount)), sponsorship: direction === "in" && sponsorship };
}

/** Adds a movement inside a transaction: the register's own form and "Mark as received" both end here. */
export async function insertEntry(tx: Tx, input: CreateEntryInput) {
  await assertListed(tx, input.categoryId, input.methodId);
  await assertAccount(tx, input.account);
  const [created] = await tx
    .insert(cashEntry)
    .values({
      entryOn: input.on,
      description: input.description,
      categoryId: input.categoryId,
      methodId: input.methodId,
      account: input.account,
      invoiceChecked: input.invoiceChecked,
      ...money(input.direction, input.amount, input.sponsorship),
    })
    .returning();
  return entryOf(created!);
}

export async function createEntry(input: CreateEntryInput) {
  const actor = await assertCanManageCash();
  return runWrite(actor, (tx) => insertEntry(tx, input));
}

export async function updateEntry(entryId: number, input: UpdateEntryInput) {
  const actor = await assertCanManageCash();
  return runWrite(actor, async (tx) => {
    const [current] = await tx.select().from(cashEntry).where(eq(cashEntry.id, entryId)).for("update");
    if (!current) throw notFound("Movement");
    await assertListed(tx, input.categoryId, input.methodId);
    // a movement that stays on its account can still change when the account is closed; one cannot move to a closed account
    if (input.account !== undefined) await assertAccount(tx, input.account, input.account === current.account);
    const cents = toCents(current.amount);
    const direction = input.direction ?? (cents > 0 ? "in" : "out");
    const amount = input.amount ?? fromCents(Math.abs(cents));
    // whoever tied the movement to something (an inflow it received, budget lines it paid) may refuse the change
    await contracts.emit(entryChanging, currentActive(), tx, { entryId, direction, cents: toCents(amount) });
    const [updated] = await tx
      .update(cashEntry)
      .set({
        ...(input.on !== undefined ? { entryOn: input.on } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
        ...(input.methodId !== undefined ? { methodId: input.methodId } : {}),
        ...(input.account !== undefined ? { account: input.account } : {}),
        ...(input.invoiceChecked !== undefined ? { invoiceChecked: input.invoiceChecked } : {}),
        ...money(direction, amount, input.sponsorship ?? current.sponsorship),
      })
      .where(eq(cashEntry.id, entryId))
      .returning();
    return entryOf(updated!);
  });
}

/** Deletes a movement inside a transaction that is already open (deleting an inflow can take its movements with it). */
export async function deleteEntryIn(tx: Tx, entryId: number) {
  const deleted = await tx.delete(cashEntry).where(eq(cashEntry.id, entryId)).returning({ id: cashEntry.id });
  if (deleted.length === 0) throw notFound("Movement");
}

export async function deleteEntry(entryId: number) {
  const actor = await assertCanManageCash();
  await runWrite(actor, (tx) => deleteEntryIn(tx, entryId));
}

/** Sets what an account held on 1 January of a year; without an amount the year starts from the year before again. */
export async function setOpening(input: { year: number; account: CashAccount; amount: string | null }) {
  const actor = await assertCanManageCash();
  await runWrite(actor, async (tx) => {
    await assertAccount(tx, input.account, true);
    const same = and(eq(cashOpening.year, input.year), eq(cashOpening.account, input.account));
    if (input.amount === null) {
      await tx.delete(cashOpening).where(same);
      return;
    }
    await tx
      .insert(cashOpening)
      .values({ year: input.year, account: input.account, amount: input.amount })
      .onConflictDoUpdate({ target: [cashOpening.year, cashOpening.account], set: { amount: input.amount } });
  });
}
