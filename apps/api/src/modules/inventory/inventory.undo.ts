import { and, inArray, isNotNull, notExists, eq } from "drizzle-orm";
import { inventoryItem, itemImage } from "../../db/schema/inventory";
import { undoNeeds, type UndoRow, type UndoRule } from "../../platform/platform.public";

// How Ctrl+Z puts back the rows of the inventory (docs/accesso-e-storico.md, §8.5): who keeps the inventory, as for every change of it.
// A deleted item comes back with what the History has (its values, its stock, its parts), not with its picture or the files of its data
// sheets, which the History does not keep (decision of the user, 30 November 2026).

/** The items of the save that were deleted and come back. */
const itemsBack = (rows: UndoRow[]) => rows.filter((r) => r.table === "inventory_item" && r.action === "delete").map((r) => r.rowId);

export const inventoryUndo: UndoRule = {
  tables: ["category_field", "unit", "location", "inventory_item", "item_type", "item_type_param", "item_param_value", "stock_movement", "component_part"],
  never: ["item_datasheet"],
  check: undoNeeds("canManageInventory", "You cannot change the inventory"),
  // an item that comes back without its picture does not say it has one
  after: async (tx, rows) => {
    const ids = itemsBack(rows);
    if (ids.length === 0) return;
    await tx
      .update(inventoryItem)
      .set({ imageUpdatedAt: null })
      .where(and(inArray(inventoryItem.id, ids), isNotNull(inventoryItem.imageUpdatedAt), notExists(tx.select().from(itemImage).where(eq(itemImage.itemId, inventoryItem.id)))));
  },
  note: (rows) => (itemsBack(rows).length > 0 ? "Pictures and data sheet files do not come back" : null),
};
