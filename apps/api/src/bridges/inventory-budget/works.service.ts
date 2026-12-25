import { desc, eq } from "drizzle-orm";
import type { Db } from "../../core/contracts";
import { forbidden, invalid, notFound } from "../../core/errors";
import { runWrite, type Tx } from "../../core/tx";
import { db } from "../../db/client";
import { lineItem } from "../../db/schema/inventory-budget";
import { canWrite, getCurrentUser, type User } from "../../platform/auth/auth.service";
import { undoIds, type UndoRow } from "../../platform/platform.public";
import { allSeasons, assertSeasonOpen } from "../../platform/seasons/seasons.service";
import { computedSeason, lineFacts, seasonsOfLines } from "../../modules/budget/budget.public";
import { itemIdentities, type ItemWork } from "../../modules/inventory/inventory.public";

// What the budget had done on an item of the inventory (docs/inventario.md, «Le lavorazioni»): a line of a category that never goes on a
// shelf, tied to the item it was done on. It is the line's: who may change the line ties it, and what it says follows the line.

/** The item a line was done on, or null. */
export async function itemOfLine(lineId: number): Promise<{ itemId: number | null }> {
  const [tied] = await db.select({ itemId: lineItem.itemId }).from(lineItem).where(eq(lineItem.lineId, lineId));
  return { itemId: tied?.itemId ?? null };
}

/** Refuses who may not change the area of each of these lines, and a season that is closed: the rules of the lines themselves. */
async function assertMayChange(tx: Tx, user: User, lineIds: number[]) {
  const facts = await lineFacts(tx, lineIds);
  for (const f of facts.values()) {
    if (!(await canWrite(user, f.areaId))) throw forbidden(`You cannot change "${f.item}" (area ${f.areaName})`);
    await assertSeasonOpen(tx, f.seasonId);
  }
  return facts;
}

/** Ties a line to the item it was done on, or with null to none. */
export async function setItemOfLine(lineId: number, itemId: number | null): Promise<void> {
  const actor = await getCurrentUser();
  await runWrite(actor, async (tx) => {
    if (!(await assertMayChange(tx, actor, [lineId])).has(lineId)) throw notFound("Budget line");
    if (itemId !== null && !(await itemIdentities(tx)).some((i) => i.id === itemId)) throw invalid(`Unknown item ${itemId}`);
    if (itemId === null) await tx.delete(lineItem).where(eq(lineItem.lineId, lineId));
    else await tx.insert(lineItem).values({ lineId, itemId }).onConflictDoUpdate({ target: lineItem.lineId, set: { itemId } });
  });
}

/** What was done on an item, the latest first: the tied lines that were bought, as the budget works them out (of every season). */
export async function worksOf(reader: Db, itemId: number): Promise<ItemWork[]> {
  const tied = (await reader.select({ lineId: lineItem.lineId }).from(lineItem).where(eq(lineItem.itemId, itemId)).orderBy(desc(lineItem.id))).map((t) => t.lineId);
  if (tied.length === 0) return [];
  const seasonIds = new Set((await seasonsOfLines(reader, tied)).values());
  const works: ItemWork[] = [];
  for (const season of (await allSeasons()).filter((s) => seasonIds.has(s.id))) {
    for (const line of (await computedSeason(season)).lines) {
      const { figures, unitPriceE4, amounts, purchaseDate, supplierName } = line.actual;
      // a line put back in a category of the shelf is an ordinary purchase again: its tie waits, unseen
      if (!tied.includes(line.id) || !line.offShelf || !figures || figures.quantityMilli === 0) continue;
      works.push({
        lineId: line.id, item: line.item, category: line.category, on: purchaseDate, quantityMilli: figures.quantityMilli, unitNetE4: unitPriceE4.net,
        netCents: amounts.netCents, supplierName, projectName: line.projectName, areaCode: line.areaCode,
      });
    }
  }
  return works.sort((a, b) => (b.on ?? "").localeCompare(a.on ?? "") || b.lineId - a.lineId);
}

/** Ctrl+Z on these ties: who may change their lines today (the lines of the save may be gone: the budget checks those). */
export async function checkUndoOfWorks(tx: Tx, rows: UndoRow[], user: User): Promise<void> {
  await assertMayChange(tx, user, undoIds(rows, "line_item", "line_id"));
}
