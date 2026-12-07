import { faBoxesStacked, faChartPie, faPuzzlePiece } from "@fortawesome/free-solid-svg-icons";
import { lazyPage } from "../../core/lazyPage";
import { MenuLink, type Manifest } from "../../platform/manifest";
import { findItems } from "./findItems";
import { HomeMovements, HomeShelf } from "./HomeInventory";

const ComponentPage = lazyPage(() => import("./ComponentPage"), "ComponentPage");
const ComponentsPage = lazyPage(() => import("./ComponentsPage"), "ComponentsPage");
const InventoryPage = lazyPage(() => import("./InventoryPage"), "InventoryPage");
const InventorySettings = lazyPage(() => import("./InventorySettings"), "InventorySettings");
const InventoryStatsPage = lazyPage(() => import("./InventoryStatsPage"), "InventoryStatsPage");
const ItemPage = lazyPage(() => import("./ItemPage"), "ItemPage");

/** The inventory (docs/moduli-architettura.md, §7.2): the items, the components, the statistics, and its section of Settings. */
export const inventoryManifest: Manifest = {
  key: "inventory",
  routes: [
    // the projects an arrival or a movement can be for are those of the season
    { path: "inventory", season: "used", element: <InventoryPage /> },
    { path: "inventory/items/:id", season: "used", element: <ItemPage /> },
    { path: "inventory/components", element: <ComponentsPage /> },
    { path: "inventory/components/:id", season: "used", element: <ComponentPage /> },
    { path: "inventory/stats", season: "chosen", element: <InventoryStatsPage /> },
  ],
  menuGroups: [{ id: "inventory", title: "Inventory", order: 60, paths: ["/inventory"] }],
  menu: [
    { group: "inventory", order: 10, element: <MenuLink to="/inventory" icon={faBoxesStacked} end>INVENTORY</MenuLink> },
    { group: "inventory", order: 30, element: <MenuLink to="/inventory/components" icon={faPuzzlePiece}>COMPONENTS</MenuLink> },
    { group: "inventory", order: 40, element: <MenuLink to="/inventory/stats" icon={faChartPie}>INVENTORY STATS</MenuLink> },
  ],
  settings: [
    { key: "inventory", label: "Inventory", order: 20, allowed: (me) => me.permissions.canManageSettings || me.permissions.canManageInventory, Content: InventorySettings, shows: ["categories"] },
  ],
  finders: [{ key: "items", title: "Inventory", order: 20, find: findItems }],
  // on a phone the shelf and its search come first: that is who is in the workshop
  home: [
    { key: "movements", place: "section", order: 30, phoneOrder: 2, size: "wide", element: <HomeMovements /> },
    { key: "shelf", place: "section", order: 40, phoneOrder: 1, size: "narrow", element: <HomeShelf /> },
  ],
};
