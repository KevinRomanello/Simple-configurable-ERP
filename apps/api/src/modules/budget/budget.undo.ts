import { inArray } from "drizzle-orm";
import { forbidden } from "../../core/errors";
import type { Tx } from "../../core/tx";
import { budgetLine, fund, lineFigures, project } from "../../db/schema/budget";
import { canWrite, requireAdmin, type User } from "../../platform/auth/auth.service";
import { assertSeasonOpen } from "../../platform/seasons/seasons.service";
import { auditNumber, can, undoIds, type UndoRow, type UndoRule } from "../../platform/platform.public";

// How Ctrl+Z puts back the rows of the budget (docs/accesso-e-storico.md, §8.5): the same rules as its services, for the person as they
// are today. A line, its figures and its funds: who may change the area of its project, in a season that is open; the sponsors and
// their contracts: who keeps the funds; the inflows: who changes them; the BANK: the treasury; the suppliers: who keeps them; the
// priorities: the admins.

/** A column of the rows of a table in the save, by the id of the row (before or after: the row may be gone, the History has it). */
function column(rows: UndoRow[], table: string, key: string): Map<number, number> {
  const out = new Map<number, number>();
  for (const r of rows) {
    const value = r.table === table ? (auditNumber(r.after, key) ?? auditNumber(r.before, key)) : null;
    if (value !== null) out.set(r.rowId, value);
  }
  return out;
}

/** What the save says of these ids, and the database of the ones it does not have. */
async function resolve(known: Map<number, number>, ids: number[], read: (missing: number[]) => Promise<[number, number][]>): Promise<Map<number, number>> {
  const missing = ids.filter((id) => !known.has(id));
  const found = missing.length > 0 ? await read(missing) : [];
  return new Map([...known, ...found]);
}

/** The projects (with their area and season) of the lines, figures and funds of lines in the save. */
async function projectsOf(tx: Tx, rows: UndoRow[]): Promise<{ areaId: number; seasonId: number }[]> {
  const figuresLine = await resolve(column(rows, "line_figures", "line_id"), undoIds(rows, "line_fund", "figures_id"), async (ids) =>
    (await tx.select({ id: lineFigures.id, lineId: lineFigures.lineId }).from(lineFigures).where(inArray(lineFigures.id, ids))).map((r) => [r.id, r.lineId]),
  );
  const lineIds = [...new Set([...undoIds(rows, "budget_line"), ...figuresLine.values()])];
  const lineProject = await resolve(column(rows, "budget_line", "project_id"), lineIds, async (ids) =>
    (await tx.select({ id: budgetLine.id, projectId: budgetLine.projectId }).from(budgetLine).where(inArray(budgetLine.id, ids))).map((r) => [r.id, r.projectId]),
  );
  const projectIds = [...new Set([...undoIds(rows, "project"), ...lineProject.values()])];
  const areas = await resolve(column(rows, "project", "area_id"), projectIds, async (ids) =>
    (await tx.select({ id: project.id, areaId: project.areaId }).from(project).where(inArray(project.id, ids))).map((r) => [r.id, r.areaId]),
  );
  const seasons = await resolve(column(rows, "project", "season_id"), projectIds, async (ids) =>
    (await tx.select({ id: project.id, seasonId: project.seasonId }).from(project).where(inArray(project.id, ids))).map((r) => [r.id, r.seasonId]),
  );
  return projectIds.filter((id) => areas.has(id) && seasons.has(id)).map((id) => ({ areaId: areas.get(id)!, seasonId: seasons.get(id)! }));
}

/** The seasons of the sponsors and their contracts in the save. */
async function fundSeasons(tx: Tx, rows: UndoRow[]): Promise<number[]> {
  const fundIds = [...new Set([...undoIds(rows, "fund"), ...undoIds(rows, "fund_contract", "fund_id")])];
  const seasons = await resolve(column(rows, "fund", "season_id"), fundIds, async (ids) =>
    (await tx.select({ id: fund.id, seasonId: fund.seasonId }).from(fund).where(inArray(fund.id, ids))).map((r) => [r.id, r.seasonId]),
  );
  return [...new Set(seasons.values())];
}

const has = (rows: UndoRow[], ...tables: string[]) => rows.some((r) => tables.includes(r.table));

async function check(tx: Tx, rows: UndoRow[], user: User) {
  const seasons = new Set<number>();
  if (has(rows, "project", "budget_line", "line_figures", "line_fund")) {
    for (const p of await projectsOf(tx, rows)) {
      if (!(await canWrite(user, p.areaId))) throw forbidden("You cannot change the budget of this area");
      seasons.add(p.seasonId);
    }
  }
  if (has(rows, "fund", "fund_contract")) {
    if (!can(user, "canManageFunds")) throw forbidden("Only who keeps the sponsors can change them");
    for (const s of await fundSeasons(tx, rows)) seasons.add(s);
  }
  if (has(rows, "team_inflow") && !can(user, "canChangeInflows")) throw forbidden("You cannot change the inflows");
  if (has(rows, "bank_snapshot") && !can(user, "canManageCash")) throw forbidden("Only the treasury and the admins can set the BANK");
  if (has(rows, "priority")) requireAdmin(user);
  if (has(rows, "supplier") && !can(user, "canManageSuppliers")) throw forbidden("You cannot change the suppliers");
  for (const s of [...undoIds(rows, "team_inflow", "season_id"), ...undoIds(rows, "bank_snapshot", "season_id")]) seasons.add(s);
  for (const seasonId of seasons) await assertSeasonOpen(tx, seasonId);
}

export const budgetUndo: UndoRule = {
  tables: ["project", "budget_line", "line_figures", "line_fund", "fund", "fund_contract", "team_inflow", "bank_snapshot", "supplier", "priority"],
  check,
};
