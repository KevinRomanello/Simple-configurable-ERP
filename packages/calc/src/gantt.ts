import { isAfterBank } from "./bank";
import { ALL_BLOCK, blocksOf } from "./blocks";
import { bankInflows, inflowVat } from "./cash";
import { monthKey, monthRange, monthSpan } from "./dates";
import { drawnFrom, fundSummary } from "./funds";
import { computeLines, type CalcLine } from "./lines";
import type { Snapshot } from "./snapshot";
import type { Phase } from "./types";

/** Cents per month key ("2026-11"). */
export type ByMonth = Record<string, number>;

export interface GanttRow {
  /** Null for the "VAT Outflow" row that collects the VAT the team pays in each area. */
  projectId: number | null;
  name: string;
  byMonth: ByMonth;
  sumCents: number;
}

export interface GanttArea {
  areaCode: string;
  areaName: string;
  rows: GanttRow[];
  /** "Monthly sum <area>" of the old sheet. */
  monthlySum: ByMonth;
  sumCents: number;
}

export interface GanttBlock {
  block: string;
  areas: GanttArea[];
  total: { byMonth: ByMonth; sumCents: number };
}

/** A month of the table of a fund: the team's, or a sponsor's. */
export interface FundRow {
  month: string;
  inflowCents: number;
  /** Purchases paid from the team fund (VAT excluded) plus the VAT the team pays (also on cash sponsors' money). */
  outflowAllCents: number;
  outflowByCategory: Record<string, number>;
  outflowVatCents: number;
  /** Running balance; null before the month of the BANK balance, and always for a sponsor with no sum of money. */
  finalCents: number | null;
}

/** The table of a sponsor, like the Team's fund: its money coming in, the lines it pays going out, what is left. */
export interface SponsorFund {
  fundId: number;
  name: string;
  /** False for goods and for a fund with no ceiling: no money comes in and nothing is left. */
  hasSum: boolean;
  rows: FundRow[];
  /** Drawn by lines with no purchase date yet, which are in no month. */
  undatedCents: number;
}

export interface Gantt {
  phase: Phase;
  months: string[];
  /** Blocks without any movement are left out. */
  blocks: GanttBlock[];
  teamFund: { categories: string[]; rows: FundRow[] };
  /** The sponsors of CASH FROM's summary of the phase, by name. */
  sponsors: SponsorFund[];
}

/** A cash movement of one line: the purchase on its date, or the VAT on its deadline. */
interface Movement {
  line: CalcLine;
  kind: "purchase" | "vat";
  date: string;
  month: string;
  cents: number;
  /** The part of a purchase still to leave the team fund (VAT excluded); zero for a VAT movement. */
  teamFundCents: number;
  /** The VAT of a VAT movement still to leave the team fund; zero for a purchase. */
  teamVatDueCents: number;
  /** When it leaves the team fund: the day of the movement, or later for a purchase that is late (see `PhaseCalc.cashDate`). */
  cashDate: string;
  cashMonth: string;
}

const VAT_ROW_NAME = "VAT Outflow";

function movementsOf(lines: CalcLine[], phase: Phase): Movement[] {
  const movements: Movement[] = [];
  for (const line of lines) {
    const p = line[phase];
    // A line without a purchase date is not on the timeline at all.
    if (p.purchaseDate) {
      // When the team pays the VAT it leaves later, on the deadline: only the rest goes out now.
      const cents = p.teamVatCents > 0 ? p.amounts.outflowCents - p.teamVatCents : p.amounts.outflowCents;
      movements.push({
        line,
        kind: "purchase",
        date: p.purchaseDate,
        month: monthKey(p.purchaseDate),
        cents,
        teamFundCents: p.teamFundDueCents,
        teamVatDueCents: 0,
        cashDate: p.cashDate ?? p.purchaseDate,
        cashMonth: monthKey(p.cashDate ?? p.purchaseDate),
      });
    }
    if (p.teamVatCents > 0 && p.vatDueDate) {
      movements.push({
        line,
        kind: "vat",
        date: p.vatDueDate,
        month: monthKey(p.vatDueDate),
        cents: p.teamVatCents,
        teamFundCents: 0,
        teamVatDueCents: p.teamVatDueCents,
        cashDate: p.vatCashDate ?? p.vatDueDate,
        cashMonth: monthKey(p.vatCashDate ?? p.vatDueDate),
      });
    }
  }
  return movements;
}

function add(target: ByMonth, month: string, cents: number) {
  target[month] = (target[month] ?? 0) + cents;
}

function sum(byMonth: ByMonth): number {
  return Object.values(byMonth).reduce((a, b) => a + b, 0);
}

function buildBlock(snapshot: Snapshot, block: string, movements: Movement[]): GanttBlock | null {
  const mine = movements.filter((m) => block === ALL_BLOCK || m.line.category === block);
  if (mine.length === 0) return null;

  const areas: GanttArea[] = [];
  for (const area of snapshot.areas) {
    const inArea = mine.filter((m) => m.line.areaId === area.id);
    if (inArea.length === 0) continue;

    // One row per project with a dated purchase, in project order; the VAT row goes last.
    const rows: GanttRow[] = [];
    for (const m of inArea.filter((m) => m.kind === "purchase")) {
      let row = rows.find((r) => r.projectId === m.line.projectId);
      if (!row) {
        row = { projectId: m.line.projectId, name: m.line.projectName, byMonth: {}, sumCents: 0 };
        rows.push(row);
      }
      add(row.byMonth, m.month, m.cents);
    }
    const vat = inArea.filter((m) => m.kind === "vat");
    if (vat.length > 0) {
      const row: GanttRow = { projectId: null, name: VAT_ROW_NAME, byMonth: {}, sumCents: 0 };
      for (const m of vat) add(row.byMonth, m.month, m.cents);
      rows.push(row);
    }

    const monthlySum: ByMonth = {};
    for (const row of rows) {
      row.sumCents = sum(row.byMonth);
      for (const [month, cents] of Object.entries(row.byMonth)) add(monthlySum, month, cents);
    }
    areas.push({
      areaCode: area.code,
      areaName: area.name,
      rows,
      monthlySum,
      sumCents: sum(monthlySum),
    });
  }

  const totalByMonth: ByMonth = {};
  for (const area of areas) {
    for (const [month, cents] of Object.entries(area.monthlySum)) add(totalByMonth, month, cents);
  }
  return { block, areas, total: { byMonth: totalByMonth, sumCents: sum(totalByMonth) } };
}

const total = <T>(list: T[], cents: (item: T) => number) => list.reduce((sum, item) => sum + cents(item), 0);

function sponsorFunds(snapshot: Snapshot, lines: CalcLine[], phase: Phase): SponsorFund[] {
  return fundSummary(snapshot, phase, lines).map(({ fundId, name, totalContractCents }) => {
    const fund = snapshot.funds.find((f) => f.id === fundId)!;
    const hasSum = totalContractCents !== null;
    const contracts = hasSum ? snapshot.contracts.filter((c) => c.fundId === fundId && c.phase === phase) : [];
    const drawn = lines.flatMap((line) =>
      line[phase].shares
        .filter((share) => share.fundId === fundId)
        .map((share) => ({ ...drawnFrom(fund, share, line[phase].amounts), category: line.category, date: line[phase].purchaseDate })),
    );
    const dates = [...contracts.map((c) => c.inflowDate), ...drawn.map((d) => d.date)];
    const span = monthSpan(dates.flatMap((date) => (date ? [monthKey(date)] : [])));

    let left = 0;
    const rows = (span ? monthRange(span[0], span[1]) : []).map((month, index): FundRow => {
      // a contract without a date is money the sponsor has promised already: it counts from the first month
      const inflowCents = total(contracts.filter((c) => (c.inflowDate ? monthKey(c.inflowDate) === month : index === 0)), (c) => c.amountCents);
      const inMonth = drawn.filter((d) => d.date && monthKey(d.date) === month);
      const outflowVatCents = total(inMonth, (d) => d.vatCents);
      const outflowAllCents = total(inMonth, (d) => d.netCents) + outflowVatCents;
      const outflowByCategory = Object.fromEntries(
        snapshot.lookups.categories.map((category) => [category, total(inMonth.filter((d) => d.category === category), (d) => d.netCents)]),
      );
      left += inflowCents - outflowAllCents;
      return { month, inflowCents, outflowAllCents, outflowByCategory, outflowVatCents, finalCents: hasSum ? left : null };
    });

    return { fundId, name, hasSum, rows, undatedCents: total(drawn.filter((d) => !d.date), (d) => d.netCents + d.vatCents) };
  });
}

/**
 * EXPECTED/ACTUAL GANTT of one phase (rules: docs/regole-script-attuale.md, section 10):
 * outflows per area, project and month, plus the "Team's fund" balance table and the same table for each sponsor.
 */
export function gantt(snapshot: Snapshot, phase: Phase): Gantt {
  const lines = computeLines(snapshot);
  const movements = movementsOf(lines, phase);
  const { bank } = snapshot;
  const bankDate = bank?.asOfDate ?? null; // a BANK without a date does not cut the timeline
  const mode = snapshot.lookups.settings.bankCompare.timeline;
  const afterBank = (date: string | null) => bankDate === null || isAfterBank(date, bankDate, mode);

  const inflows = bankInflows(snapshot, phase).filter((i) => i.inflowDate !== null);
  // The VAT on the inflows belongs to the team fund, not to a project.
  const inflowVatDue = inflowVat(snapshot, phase);

  // The timeline spans every month with a movement, an inflow, or the BANK balance.
  const monthKeys = new Set<string>([
    ...movements.map((m) => m.month),
    ...movements.map((m) => m.cashMonth),
    ...inflows.map((i) => monthKey(i.inflowDate!)),
    ...inflowVatDue.map((v) => monthKey(v.dueDate)),
  ]);
  if (bankDate !== null) monthKeys.add(monthKey(bankDate));
  const span = monthSpan(monthKeys);
  const months = span ? monthRange(span[0], span[1]) : [];

  const blocks = blocksOf(snapshot)
    .map((block) => buildBlock(snapshot, block, movements))
    .filter((b): b is GanttBlock => b !== null);

  // --- Team's fund table -------------------------------------------------------------------
  const categories = snapshot.lookups.categories;
  const counted = movements.filter((m) => afterBank(m.cashDate));
  const bankMonth = bankDate === null ? null : monthKey(bankDate);

  let running = bank !== null && bankDate === null ? bank.amountCents : 0;
  const rows = months.map((month): FundRow => {
    let inflowCents = inflows
      .filter((i) => monthKey(i.inflowDate!) === month && afterBank(i.inflowDate))
      .reduce((total, i) => total + i.amountCents, 0);
    if (bank && bankMonth === month) inflowCents += bank.amountCents;

    const inMonth = counted.filter((m) => m.cashMonth === month);
    const purchases = inMonth.filter((m) => m.kind === "purchase" && m.teamFundCents > 0);
    const outflowVatCents =
      inMonth.filter((m) => m.kind === "vat").reduce((total, m) => total + m.teamVatDueCents, 0) +
      inflowVatDue
        .filter((v) => monthKey(v.dueDate) === month && afterBank(v.dueDate))
        .reduce((total, v) => total + v.cents, 0);
    const outflowAllCents = purchases.reduce((total, m) => total + m.teamFundCents, 0) + outflowVatCents;

    const outflowByCategory = Object.fromEntries(
      categories.map((category) => [
        category,
        purchases.filter((m) => m.line.category === category).reduce((total, m) => total + m.teamFundCents, 0),
      ]),
    );

    let finalCents: number | null = null;
    if (bankMonth === null || month >= bankMonth) {
      running += inflowCents - outflowAllCents;
      finalCents = running;
    }
    return { month, inflowCents, outflowAllCents, outflowByCategory, outflowVatCents, finalCents };
  });

  return { phase, months, blocks, teamFund: { categories, rows }, sponsors: sponsorFunds(snapshot, lines, phase) };
}
