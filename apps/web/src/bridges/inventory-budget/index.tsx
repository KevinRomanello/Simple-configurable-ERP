import { faHourglassHalf } from "@fortawesome/free-solid-svg-icons";
import { inventoryBudgetApi } from "./api";
import { PurchasesToReceive } from "./HomeParts";
import { DoneOnField } from "./DoneOnField";
import { arrivals, doneOn } from "../../modules/budget/public";
import { purposeProjects } from "../../modules/inventory/public";
import { fill } from "../../core/slots";
import { lazyPage } from "../../core/lazyPage";
import { MenuLink, type Manifest } from "../../platform/manifest";

const PendingPage = lazyPage(() => import("./PendingPage"), "PendingPage");

/**
 * The bridge between the inventory and the budget (docs/moduli-architettura.md, §4.3): on only while both are. PENDING, in the Inventory
 * group; the projects of the budget a movement, an arrival or a build of the inventory can be for; where the goods of the budget's
 * purchases are (ARRIVED, the arrival date of ACTUAL, the states of arrival); the item a line of the budget was done on.
 */
export const inventoryBudgetManifest: Manifest = {
  key: "inventory-budget",
  needs: ["inventory", "budget"],
  routes: [{ path: "inventory/pending", season: "chosen", element: <PendingPage /> }],
  menu: [{ group: "inventory", order: 20, element: <MenuLink to="/inventory/pending" icon={faHourglassHalf}>PENDING</MenuLink> }],
  fills: [fill(purposeProjects, inventoryBudgetApi.inventoryProjects), fill(arrivals, true), fill(doneOn, { Field: DoneOnField, save: (lineId, itemId) => inventoryBudgetApi.setItemOfLine(lineId, itemId === "" ? null : Number(itemId)) })],
  // a viewer cannot take goods in: nothing is waiting for them there
  home: [{ key: "to-receive", place: "todo", order: 40, shown: (me) => me.role !== "viewer", element: <PurchasesToReceive /> }],
};
