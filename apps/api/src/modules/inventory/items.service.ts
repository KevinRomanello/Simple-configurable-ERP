import {
  bom, byItem, costContext, onHandMilli, priceHistory, receivedMilli, shelfPrice, stockRows,
  type Bom, type PricePoint, type StockRow,
} from "@erp/calc";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { contracts, type Db } from "../../core/contracts";
import { conflict, invalid, notFound } from "../../core/errors";
import { runWrite, type Tx } from "../../core/tx";
import { today } from "../../core/today";
import { db } from "../../db/client";
import { componentPart, inventoryItem, itemDatasheet, itemImage, stockMovement } from "../../db/schema/inventory";
import { appUser, area } from "../../db/schema/platform";
import { listCategories } from "../../platform/lookups/lookups.service";
import { currentActive } from "../../platform/platform.public";
import { itemWorks, keepMakeProject, knownProjects, makeProjects, movementTies, type ItemWork } from "./inventory.ports";
import { assertCanManageInventory } from "./access";
import { listLocations, listUnits } from "./lists.service";
import { IMAGE_LIMITS, type CreateItemInput, type ParamFilter, type PriceQuery, type UpdateItemInput } from "./inventory.schema";
import { itemLabel, loadInventory } from "./inventory.data";
import { categoryOfType, checkAreaAndType, itemsMatching, subtreeIds, valuesByItem, writeValues, type ParamValues } from "./types.service";

export { assertCanManageInventory } from "./access";

type MakeDefaults = { makeProjectId?: number | null; makeTo?: string | null; makeToSpot?: string };

/** The project and the place «Make new» starts from must exist, and only an item made by the team has them. */
async function checkMakeDefaults(origin: "bought" | "made", input: MakeDefaults) {
  const set = input.makeProjectId != null || input.makeTo != null || (input.makeToSpot ?? "") !== "";
  if (set && origin !== "made") throw invalid("Only an item made by the team has what it takes to make some");
  if (input.makeProjectId != null && (await contracts.ask(knownProjects, currentActive(), db, { ids: [input.makeProjectId] })).length === 0) {
    throw invalid(`Unknown project ${input.makeProjectId}`);
  }
  const places = (await listLocations()).map((l) => l.code);
  if (input.makeTo != null && !places.includes(input.makeTo)) throw invalid(`Unknown location "${input.makeTo}"`);
}

async function checkItemFields(input: { category?: string | null; unit?: string; areaId?: number | null; typeId?: number | null }) {
  await checkAreaAndType(db, input);
  if (input.category != null && !(await listCategories()).includes(input.category)) {
    throw invalid(`Unknown category "${input.category}"`);
  }
  if (input.unit !== undefined && !(await listUnits()).includes(input.unit)) {
    throw invalid(`Unknown unit "${input.unit}"`);
  }
}

/** What says which item it is: its name, brand and model together (any case, a missing brand or model counts as empty), and its code. */
type Identity = { name: string; brand: string | null; model: string | null; code: string | null };

/** The id of another item that has this name, brand and model together (or this code), if there is one. */
export async function findDuplicate(tx: Pick<Tx, "select">, item: Identity, exceptId?: number) {
  const same = [
    sql`(lower(${inventoryItem.name}) = lower(${item.name}) and lower(coalesce(${inventoryItem.brand}, '')) = lower(${item.brand ?? ""}) and lower(coalesce(${inventoryItem.model}, '')) = lower(${item.model ?? ""}))`,
    item.code ? sql`lower(${inventoryItem.code}) = lower(${item.code})` : undefined,
  ].filter((c) => c !== undefined);
  const [found] = await tx
    .select()
    .from(inventoryItem)
    .where(and(sql`(${sql.join(same, sql` or `)})`, exceptId === undefined ? undefined : sql`${inventoryItem.id} <> ${exceptId}`));
  return found;
}

/** The identity is taken: say by which item, so the person can use that one instead. */
async function assertNotTaken(tx: Pick<Tx, "select">, item: Identity, exceptId?: number) {
  const found = await findDuplicate(tx, item, exceptId);
  if (found) throw conflict(`There is already an item "${itemLabel(found)}" with this name, brand and model or this code`);
}

/** The project «Make new» starts from, for these items (or every item), from whoever keeps it (the bridge to the budget; none without it). */
export async function makeProjectsOf(reader: Db, itemIds?: number[]): Promise<Map<number, number>> {
  const rows = itemIds !== undefined && itemIds.length === 0 ? [] : await contracts.ask(makeProjects, currentActive(), reader, itemIds === undefined ? {} : { itemIds });
  return new Map(rows.map((r) => [r.itemId, r.projectId]));
}

/** An item as its pages and its writes answer it: its row and the project «Make new» starts from. */
export async function withMakeProject<T extends { id: number }>(reader: Db, item: T): Promise<T & { makeProjectId: number | null }> {
  return { ...item, makeProjectId: (await makeProjectsOf(reader, [item.id])).get(item.id) ?? null };
}

/** Sets (or, with null, takes away) the project «Make new» starts from: whoever keeps it does (the bridge to the budget). */
async function setMakeProject(tx: Tx, itemId: number, projectId: number | null) {
  await contracts.ask(keepMakeProject, currentActive(), tx, { itemId, projectId });
}

/** Creates an item (used by the receiving flow too, inside its own transaction). */
export async function insertItem(tx: Tx, input: CreateItemInput) {
  const { params, makeProjectId, ...columns } = input;
  await checkItemFields(columns);
  await checkMakeDefaults(columns.origin, { ...columns, makeProjectId });
  await assertNotTaken(tx, columns);
  // an item takes the category of its type: what is sent is only for an item without a type (or of a type with none yet)
  const category = (await categoryOfType(tx, columns.typeId)) ?? columns.category;
  const [created] = await tx.insert(inventoryItem).values({ ...columns, category }).returning();
  await writeValues(tx, created!.id, created!.typeId, params);
  if (makeProjectId != null) await setMakeProject(tx, created!.id, makeProjectId);
  return { ...created!, makeProjectId: makeProjectId ?? null };
}

export async function createItem(input: CreateItemInput) {
  const actor = await assertCanManageInventory();
  return runWrite(actor, (tx) => insertItem(tx, input));
}

export async function updateItem(itemId: number, input: UpdateItemInput) {
  const actor = await assertCanManageInventory();
  const { params = [], makeProjectId, ...columns } = input;
  await checkItemFields(columns);
  return runWrite(actor, async (tx) => {
    const [target] = await tx.select().from(inventoryItem).where(eq(inventoryItem.id, itemId)).for("update");
    if (!target) throw notFound("Item");
    await checkMakeDefaults(target.origin, { ...columns, makeProjectId });
    let updated = target;
    // the category follows the type (the one the item has now, or the one it is given): see insertItem
    const typeCategory = columns.typeId !== undefined || columns.category !== undefined ? await categoryOfType(tx, columns.typeId === undefined ? target.typeId : columns.typeId) : null;
    const changes = typeCategory === null ? columns : { ...columns, category: typeCategory };
    if (Object.keys(changes).length > 0) {
      await assertNotTaken(tx, { ...target, ...changes }, itemId);
      const [row] = await tx.update(inventoryItem).set(changes).where(eq(inventoryItem.id, itemId)).returning();
      updated = row!;
    }
    // checked against the type the item has now: a type and its parameters can change together
    await writeValues(tx, itemId, updated.typeId, params);
    if (makeProjectId !== undefined) await setMakeProject(tx, itemId, makeProjectId);
    return withMakeProject(tx, updated);
  });
}

/** Deletes an item nothing has ever happened to and no bill of materials uses. */
export async function deleteItem(itemId: number) {
  const actor = await assertCanManageInventory();
  await runWrite(actor, async (tx) => {
    const [target] = await tx.select().from(inventoryItem).where(eq(inventoryItem.id, itemId));
    if (!target) throw notFound("Item");
    const [moved] = await tx.select({ n: sql<number>`count(*)::int` }).from(stockMovement).where(eq(stockMovement.itemId, itemId));
    if ((moved?.n ?? 0) > 0) throw conflict(`"${itemLabel(target)}" has ${moved?.n} movements: they stay in the history`);
    const [used] = await tx.select({ n: sql<number>`count(*)::int` }).from(componentPart).where(eq(componentPart.partId, itemId));
    if ((used?.n ?? 0) > 0) throw conflict(`"${itemLabel(target)}" is a part of ${used?.n} other items: remove it from them first`);
    await tx.delete(inventoryItem).where(eq(inventoryItem.id, itemId));
  });
}

// --- reading --------------------------------------------------------------------------------------

export interface ItemRow {
  id: number;
  code: string | null;
  name: string;
  brand: string | null;
  model: string | null;
  category: string | null;
  areaId: number | null;
  typeId: number | null;
  /** What is written in the parameters of its type. */
  values: ParamValues;
  unit: string;
  origin: "bought" | "made";
  hasImage: boolean;
  onHandMilli: number;
  /** How much came in through receipts, whatever happened to it since. */
  boughtMilli: number;
  /** What one unit costs now (null: never bought, or a made item with nothing priced). */
  unitE4: number | null;
  /** False when something in the cost is missing: a material of a made item that was never bought. */
  complete: boolean;
  /** What is on the shelf, at that price. */
  valueCents: number | null;
  places: string[];
  flammable: boolean;
  toxic: boolean;
  carcinogenic: boolean;
}

/**
 * The items with their stock and price. Filters are applied here, there are few items; those on
 * parameters are read in the database, where the numbers are exact.
 */
export async function listItems(
  query: PriceQuery & {
    search?: string; category?: string; origin?: string; location?: string; area?: string; type?: number;
    flammable?: boolean; toxic?: boolean; carcinogenic?: boolean; params?: ParamFilter[];
  },
): Promise<ItemRow[]> {
  const data = await loadInventory();
  const on = query.on ?? today();
  const ctx = costContext(data, query.basis);
  const stock = byItem(stockRows(data.movements));
  const moved = byItem(data.movements);
  const withImage = new Set((await db.select({ id: itemImage.itemId }).from(itemImage)).map((r) => r.id));
  const [rows, labels] = [await db.select().from(inventoryItem), new Map((await listLocations()).map((l) => [l.code, l.label]))];
  const needle = query.search?.toLowerCase();
  const values = await valuesByItem();
  const matching = await itemsMatching(query.params ?? []);
  // the items of a type are those of the types under it too (IC: the op-amps and the microcontrollers)
  const ofTypes = query.type ? new Set(await subtreeIds(db, query.type)) : null;
  // an unknown area code finds nothing, like an unknown category
  const areaId = query.area ? ((await db.select({ id: area.id }).from(area).where(eq(area.code, query.area)))[0]?.id ?? 0) : null;

  return rows
    .filter((r) => (areaId !== null ? r.areaId === areaId : true))
    .filter((r) => (ofTypes ? r.typeId !== null && ofTypes.has(r.typeId) : true))
    .filter((r) => (matching ? matching.has(r.id) : true))
    .filter((r) => (query.category ? r.category === query.category : true))
    .filter((r) => (query.origin ? r.origin === query.origin : true))
    .filter((r) => (query.flammable ? r.flammable : true))
    .filter((r) => (query.toxic ? r.toxic : true))
    .filter((r) => (query.carcinogenic ? r.carcinogenic : true))
    .filter((r) => (needle ? [r.name, r.brand, r.model, r.code, r.purpose, r.category].some((v) => v?.toLowerCase().includes(needle)) : true))
    .filter((r) => (query.location ? (stock.get(r.id) ?? []).some((s) => s.location === query.location) : true))
    .map((r): ItemRow => {
      const cost = shelfPrice(r.id, ctx, query.method, on);
      const shelf = stock.get(r.id) ?? [];
      const onHand = onHandMilli(shelf, r.id);
      return {
        id: r.id,
        code: r.code,
        name: r.name,
        brand: r.brand,
        model: r.model,
        category: r.category,
        areaId: r.areaId,
        typeId: r.typeId,
        values: values.get(r.id) ?? {},
        unit: r.unit,
        origin: r.origin,
        hasImage: withImage.has(r.id),
        onHandMilli: onHand,
        boughtMilli: receivedMilli(moved.get(r.id) ?? [], r.id),
        unitE4: cost.unitE4,
        complete: cost.complete,
        valueCents: cost.unitE4 === null ? null : Math.round((onHand * cost.unitE4) / 100_000),
        places: [...new Set(shelf.map((s) => labels.get(s.location) ?? s.location))],
        flammable: r.flammable,
        toxic: r.toxic,
        carcinogenic: r.carcinogenic,
      };
    })
    .sort((a, b) => itemLabel(a).toLowerCase().localeCompare(itemLabel(b).toLowerCase()));
}

export interface MovementRow {
  id: number;
  kind: string;
  on: string;
  quantity: string;
  location: string;
  spot: string;
  toLocation: string | null;
  toSpot: string | null;
  unitNet: string | null;
  unitGross: string | null;
  unitTeam: string | null;
  projectName: string | null;
  budgetLineId: number | null;
  /** The build that took these parts, when it did. */
  builtBy: number | null;
  note: string | null;
}

/** A data sheet as the page lists it: what it is, never its bytes (they are fetched when it is opened). */
export interface DatasheetRow {
  id: number;
  name: string;
  sizeBytes: number;
  uploadedAt: string;
  uploadedBy: string | null;
}

export interface ItemDetail {
  item: typeof inventoryItem.$inferSelect & { makeProjectId: number | null };
  /** What is written in the parameters of its type. */
  values: ParamValues;
  datasheets: DatasheetRow[];
  hasImage: boolean;
  stock: (StockRow & { label: string })[];
  onHandMilli: number;
  boughtMilli: number;
  unitE4: number | null;
  complete: boolean;
  history: PricePoint[];
  /** What the budget had done on it (a machining): it moves nothing, but it is part of its history. */
  works: ItemWork[];
  movements: MovementRow[];
  /** A made item: what it is made of, priced. */
  bom: Bom | null;
  /** The made items this one is a part of. */
  usedIn: { id: number; name: string }[];
}

export async function getItem(itemId: number, query: PriceQuery): Promise<ItemDetail> {
  const [item] = await db.select().from(inventoryItem).where(eq(inventoryItem.id, itemId));
  if (!item) throw notFound("Item");
  const data = await loadInventory();
  const on = query.on ?? today();
  const ctx = costContext(data, query.basis);
  const labels = new Map((await listLocations()).map((l) => [l.code, l.label]));
  const stock = stockRows(data.movements.filter((m) => m.itemId === itemId));
  const cost = shelfPrice(itemId, ctx, query.method, on);
  const sheets = await db
    .select({ id: itemDatasheet.id, name: itemDatasheet.name, sizeBytes: itemDatasheet.sizeBytes, uploadedAt: itemDatasheet.uploadedAt, uploadedBy: appUser.name })
    .from(itemDatasheet)
    .leftJoin(appUser, eq(appUser.id, itemDatasheet.uploadedBy))
    .where(eq(itemDatasheet.itemId, itemId))
    .orderBy(itemDatasheet.id);
  const [image] = await db.select({ id: itemImage.itemId }).from(itemImage).where(eq(itemImage.itemId, itemId));
  const moves = await db.select().from(stockMovement).where(eq(stockMovement.itemId, itemId)).orderBy(desc(stockMovement.occurredOn), desc(stockMovement.id)).limit(200);
  // the project and the purchase of each movement, from whoever ties them (the bridge to the budget)
  const ties = new Map((await contracts.ask(movementTies, currentActive(), db, { movementIds: moves.map((m) => m.id) })).map((t) => [t.movementId, t]));
  const projectIds = [...new Set([...ties.values()].flatMap((t) => (t.projectId === null ? [] : [t.projectId])))];
  const projectNames = new Map(projectIds.length === 0 ? [] : (await contracts.ask(knownProjects, currentActive(), db, { ids: projectIds })).map((p) => [p.id, p.name]));
  const rows = moves.map((movement) => {
    const tie = ties.get(movement.id);
    return { movement, projectName: tie?.projectId == null ? null : (projectNames.get(tie.projectId) ?? null), budgetLineId: tie?.lineId ?? null };
  });
  const made = data.parts.some((p) => p.componentId === itemId);
  const itemsById = new Map(data.items.map((i) => [i.id, i]));

  return {
    item: await withMakeProject(db, item),
    values: (await valuesByItem(db, itemId)).get(itemId) ?? {},
    datasheets: sheets.map((s) => ({ ...s, uploadedAt: s.uploadedAt.toISOString() })),
    hasImage: image !== undefined,
    stock: stock.map((s) => ({ ...s, label: labels.get(s.location) ?? s.location })),
    onHandMilli: onHandMilli(stock, itemId),
    boughtMilli: receivedMilli(data.movements, itemId),
    unitE4: cost.unitE4,
    complete: cost.complete,
    history: priceHistory(data.movements, itemId, query.basis),
    movements: rows.map(({ movement: m, projectName, budgetLineId }) => ({
      id: m.id,
      kind: m.kind,
      on: m.occurredOn,
      quantity: m.quantity,
      location: labels.get(m.location) ?? m.location,
      spot: m.spot,
      toLocation: m.toLocation === null ? null : (labels.get(m.toLocation) ?? m.toLocation),
      toSpot: m.toSpot,
      unitNet: m.unitNet,
      unitGross: m.unitGross,
      unitTeam: m.unitTeam,
      projectName,
      budgetLineId,
      builtBy: m.builtBy,
      note: m.note,
    })),
    works: await contracts.ask(itemWorks, currentActive(), db, { itemId }),
    bom: made ? bom(itemId, ctx, query.method, on) : null,
    usedIn: data.parts
      .filter((p) => p.partId === itemId)
      .map((p) => ({ id: p.componentId, name: itemsById.get(p.componentId)?.name ?? `#${p.componentId}` })),
  };
}

/** The latest movements of the whole inventory, for HOME. The parts a build took are left to the build. */
export async function listLatestMovements() {
  const rows = await db
    .select({ movement: stockMovement, name: inventoryItem.name, brand: inventoryItem.brand, model: inventoryItem.model, unit: inventoryItem.unit })
    .from(stockMovement)
    .innerJoin(inventoryItem, eq(inventoryItem.id, stockMovement.itemId))
    .where(isNull(stockMovement.builtBy))
    .orderBy(desc(stockMovement.occurredOn), desc(stockMovement.id))
    .limit(5);
  const labels = new Map((await listLocations()).map((l) => [l.code, l.label]));
  return rows.map(({ movement: m, unit, ...item }) => ({
    id: m.id,
    itemId: m.itemId,
    item: itemLabel(item),
    unit,
    kind: m.kind,
    on: m.occurredOn,
    quantity: m.quantity,
    toLocation: m.toLocation === null ? null : (labels.get(m.toLocation) ?? m.toLocation),
    toSpot: m.toSpot,
  }));
}

// --- pictures -------------------------------------------------------------------------------------

/** The first bytes of a file tell what it really is, whatever it is called. */
function looksLike(mime: string, bytes: Buffer): boolean {
  if (mime === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mime === "image/png") return bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  return bytes.subarray(0, 4).toString("latin1") === "RIFF" && bytes.subarray(8, 12).toString("latin1") === "WEBP";
}

function decodePicture(label: string, text: string, mime: string, max: number): Buffer {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(text)) throw invalid(`The ${label} picture is not valid base64`);
  const bytes = Buffer.from(text, "base64");
  if (bytes.length === 0 || bytes.length > max) throw invalid(`The ${label} picture must be at most ${Math.round(max / 1000)} KB`);
  if (!looksLike(mime, bytes)) throw invalid(`The ${label} picture is not really a ${mime} file`);
  return bytes;
}

export async function setImage(itemId: number, input: { mime: string; full: string; thumb: string }) {
  const actor = await assertCanManageInventory();
  const full = decodePicture("full-size", input.full, input.mime, IMAGE_LIMITS.full);
  const thumb = decodePicture("small", input.thumb, input.mime, IMAGE_LIMITS.thumb);
  await runWrite(actor, async (tx) => {
    const [target] = await tx.select({ id: inventoryItem.id }).from(inventoryItem).where(eq(inventoryItem.id, itemId));
    if (!target) throw notFound("Item");
    await tx
      .insert(itemImage)
      .values({ itemId, mime: input.mime, full, thumb })
      .onConflictDoUpdate({ target: itemImage.itemId, set: { mime: input.mime, full, thumb } });
    await tx.update(inventoryItem).set({ imageUpdatedAt: sql`now()` }).where(eq(inventoryItem.id, itemId));
  }, { undoable: false }); // the picture is not in the history: Ctrl+Z could not bring the old one back
}

export async function removeImage(itemId: number) {
  const actor = await assertCanManageInventory();
  await runWrite(actor, async (tx) => {
    const [target] = await tx.select({ id: inventoryItem.id }).from(inventoryItem).where(eq(inventoryItem.id, itemId));
    if (!target) throw notFound("Item");
    await tx.delete(itemImage).where(eq(itemImage.itemId, itemId));
    await tx.update(inventoryItem).set({ imageUpdatedAt: null }).where(eq(inventoryItem.id, itemId));
  }, { undoable: false });
}

export async function getImage(itemId: number, size: "full" | "thumb") {
  const [row] = await db
    .select({ mime: itemImage.mime, data: size === "full" ? itemImage.full : itemImage.thumb, updatedAt: inventoryItem.imageUpdatedAt })
    .from(itemImage)
    .innerJoin(inventoryItem, eq(inventoryItem.id, itemImage.itemId))
    .where(eq(itemImage.itemId, itemId));
  if (!row) throw notFound("Picture");
  return { mime: row.mime, data: row.data, version: row.updatedAt?.getTime() ?? 0 };
}
