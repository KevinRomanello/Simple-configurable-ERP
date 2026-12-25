import { contracts } from "../../core/contracts";
import { auditLabels, bridgeInfo, labelKinds, undoNeeds, undoRules } from "../../platform/platform.public";
import { computedSeason, lineReceipts, projectsByIds } from "../../modules/budget/budget.public";
import { buildNeedsProject, keepMakeProject, keepMovementProject, itemWorks, knownProjects, lineCarsOfReceipts, makeProjects, movementTies, statsBudget } from "../../modules/inventory/inventory.public";
import { checkUndoOfWorks, worksOf } from "./works.service";
import { carsOfReceipts, keepMovementProjectIn, lineReceiptsOf, makeProjectsOf, setMakeProject, tiesOf } from "./ties.service";

// What the bridge between the inventory and the budget does for both (docs/moduli-architettura.md, §5 and §8): it answers what the inventory asks
// of the budget (the projects, the ties of the movements, what the statistics need) and what the budget asks of the inventory (what arrived of each
// line). The bridge is on only when both are on: without it the inventory has no project to offer and the budget sees nothing arrived. It is read
// when the server starts (wiring.ts).

const OWNER = "inventory-budget";

// --- what the inventory asks of the budget ---------------------------------------------------------

contracts.fill(movementTies, OWNER, (reader, { movementIds }) => tiesOf(reader, movementIds));
contracts.fill(knownProjects, OWNER, (reader, { ids }) => projectsByIds(reader, ids));
// with the budget there are projects, and a build is always for one of them
contracts.fill(buildNeedsProject, OWNER, () => true);
contracts.fill(itemWorks, OWNER, (reader, { itemId }) => worksOf(reader, itemId));
contracts.fill(keepMovementProject, OWNER, (tx, input) => keepMovementProjectIn(tx, input));
contracts.fill(makeProjects, OWNER, (reader, { itemIds }) => makeProjectsOf(reader, itemIds));
contracts.fill(keepMakeProject, OWNER, (tx, input) => setMakeProject(tx, input));
contracts.fill(statsBudget, OWNER, (_reader, { season }) => computedSeason(season));
contracts.fill(lineCarsOfReceipts, OWNER, (reader, { movementIds }) => carsOfReceipts(reader, movementIds));

// --- what the budget asks of the inventory -----------------------------------------------------------

contracts.fill(lineReceipts, OWNER, (reader) => lineReceiptsOf(reader));

// --- what the History calls the rows of the bridge's tables --------------------------------------------

contracts.declare(auditLabels, OWNER, {
  receipt_line: (row) => `movement ${String(row.movement_id ?? "")} received for line ${String(row.line_id ?? "")}`,
  movement_project: (row) => `movement ${String(row.movement_id ?? "")} for project ${String(row.project_id ?? "")}`,
  line_item: (row) => `line ${String(row.line_id ?? "")} done on item ${String(row.item_id ?? "")}`,
  item_make_project: (row) => `item ${String(row.item_id ?? "")} made for project ${String(row.project_id ?? "")}`,
});

// where the goods of a purchase are: the states of ARRIVED, of PENDING and of the STATE of a line (docs/etichette.md)
contracts.declare(labelKinds, OWNER, {
  kind: "arrival",
  title: "The arrival of a purchase",
  fixed: [
    { key: "planned", name: "Planned", color: "grey" },
    { key: "ordered", name: "Pending", color: "amber" },
    { key: "partial", name: "Partial", color: "sky" },
    { key: "received", name: "Arrived", color: "green" },
    { key: "over", name: "Too many", color: "red" },
  ],
});

// what joins it to its modules and goes off with either of them (Settings › App › Modules says it under each)
contracts.declare(bridgeInfo, OWNER, {
  key: OWNER,
  needs: ["inventory", "budget"],
  hides: "PENDING, the arrivals of the budget's purchases and the projects in the inventory",
});

// how Ctrl+Z puts back the rows of the bridge (docs/accesso-e-storico.md, §8.5): who keeps the inventory, as for the arrivals and the
// movements these rows belong to
const INVENTORY_TABLES = new Set(["receipt_line", "movement_project", "item_make_project"]);
const keepsInventory = undoNeeds("canManageInventory", "You cannot change the inventory");
contracts.declare(undoRules, OWNER, {
  tables: ["receipt_line", "movement_project", "item_make_project", "line_item"],
  // what was done on an item is of the line of the budget: who may change it
  check: async (tx, rows, user) => {
    if (rows.some((r) => r.table !== "line_item" && INVENTORY_TABLES.has(r.table))) await keepsInventory(tx, rows, user);
    await checkUndoOfWorks(tx, rows, user);
  },
});
