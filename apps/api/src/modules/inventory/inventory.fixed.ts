import { contracts } from "../../core/contracts";
import { inventoryItem } from "../../db/schema/inventory";
import { area } from "../../db/schema/platform";
import { fixedTables } from "../../platform/platform.public";
import { listItems } from "./items.service";
import { listTypes } from "./types.service";

// What the inventory publishes (docs/registry-tabelle-fisse.md): its items, with the stock and the price INVENTORY shows.

contracts.declare(fixedTables, "inventory", {
  key: "inventory-item",
  section: "Inventory",
  name: "Items",
  description: "Everything the team keeps, as INVENTORY shows it.",
  title: "name",
  page: "/inventory",
  // the inventory is for everybody who signs in
  canRead: () => true,
  canManage: (user) => user.role === "admin",
  columns: [
    { key: "name", name: "Item", kind: "text" },
    { key: "brand", name: "Brand", kind: "text" },
    { key: "model", name: "Model", kind: "text" },
    { key: "onHand", name: "Qty", kind: "number", precision: 2, description: "What is on the shelf, in every place." },
    { key: "unit", name: "Unit", kind: "choice" },
    { key: "type", name: "Type", kind: "choice", label: "item-type", choices: async () => (await listTypes()).map((t) => ({ name: t.path, ref: String(t.id) })) },
    { key: "area", name: "Area", kind: "choice" },
    { key: "code", name: "Code", kind: "text" },
    { key: "made", name: "Made by the team", kind: "checkbox" },
    { key: "bought", name: "Bought", kind: "number", precision: 2, description: "How much arrived, whatever happened to it since." },
    { key: "unitPrice", name: "Net unit price", kind: "number", precision: 4, description: "Before VAT, of the latest purchase; for an item made by the team, what one costs now." },
    { key: "value", name: "Value", kind: "money", description: "What is on the shelf, at the net unit price." },
    { key: "where", name: "Where", kind: "text" },
    { key: "flammable", name: "Flammable", kind: "checkbox" },
    { key: "toxic", name: "Toxic", kind: "checkbox" },
    { key: "carcinogenic", name: "Carcinogenic", kind: "checkbox" },
    { key: "safetyCodes", name: "Safety codes", kind: "longtext" },
    { key: "purpose", name: "What it is for", kind: "longtext" },
    { key: "storageNotes", name: "Storage", kind: "longtext" },
    { key: "maintenanceNotes", name: "Maintenance", kind: "longtext" },
    { key: "disposal", name: "How to dispose of it", kind: "longtext" },
  ],
  rows: async (db) => {
    const [items, texts, types, areas] = await Promise.all([listItems({ basis: "net", method: "last" }), db.select().from(inventoryItem), listTypes(), db.select().from(area)]);
    const textsOf = new Map(texts.map((t) => [t.id, t]));
    const pathOf = new Map(types.map((t) => [t.id, t.path]));
    const areaOf = new Map(areas.map((a) => [a.id, a.name]));
    return items.map((item) => {
      const text = textsOf.get(item.id);
      return {
        id: item.id,
        values: {
          name: item.name,
          brand: item.brand,
          model: item.model,
          onHand: item.onHandMilli / 1000,
          unit: item.unit,
          type: item.typeId === null ? null : pathOf.get(item.typeId),
          area: item.areaId === null ? null : areaOf.get(item.areaId),
          code: item.code,
          made: item.origin === "made",
          bought: item.origin === "made" ? null : item.boughtMilli / 1000,
          unitPrice: item.unitE4 === null ? null : item.unitE4 / 10_000,
          value: item.valueCents,
          where: item.places.join(", "),
          flammable: item.flammable,
          toxic: item.toxic,
          carcinogenic: item.carcinogenic,
          safetyCodes: text?.safetyCodes,
          purpose: text?.purpose,
          storageNotes: text?.storageNotes,
          maintenanceNotes: text?.maintenanceNotes,
          disposal: text?.disposal,
        },
      };
    });
  },
});
