import { describe, expect, it } from "vitest";
import type { ItemRow, ItemType } from "./types";
import { typeSheets } from "./typeSheets";

const param = { unit: null, prefixes: false, choices: [], filledIn: 0, inherited: false, position: 1 };
const type = (id: number, path: string, params: ItemType["params"]): ItemType =>
  ({ id, name: path, path, parentId: null, depth: 0, areaId: null, hazards: false, categoryId: 1, category: "Components", items: 0, params, hiddenParams: [], defaultLocation: null, place: null });
const item = (id: number, name: string, typeId: number | null, values: ItemRow["values"] = {}) =>
  ({ id, name, typeId, values, brand: null, model: null, code: null, areaId: null, onHandMilli: 2000, boughtMilli: 3000, unit: "pcs", unitE4: null, valueCents: null, places: [] }) as unknown as ItemRow;

describe("the download of the inventory by type", () => {
  const types = [
    type(1, "IC", [{ ...param, id: 10, typeId: 1, name: "Pins", kind: "number" }]),
    type(2, "IC › Op-amp", [{ ...param, id: 10, typeId: 1, name: "Pins", kind: "number", inherited: true }, { ...param, id: 11, typeId: 2, name: "Datasheet", kind: "link" }]),
    type(3, "Empty", []),
  ];
  const sheets = typeSheets([item(1, "TL072", 2, { 10: "8", 11: "https://example.test/tl072" }), item(2, "LM358", 2, { 10: "8" }), item(3, "74HC595", 1, { 10: "16" }), item(4, "Glue", null)], types, []);

  it("has a sheet for each type with items, each item in its own type only, by name, and the items without a type last", () => {
    expect(sheets.map((s) => s.title)).toEqual(["IC", "IC › Op-amp", "No type"]);
    const opamp = sheets[1]!.collected.table;
    expect(opamp.head[0]!.map((c) => c.text)).toEqual(["ITEM", "BRAND", "MODEL", "CODE", "AREA", "PINS", "DATASHEET", "ON THE SHELF", "UNIT", "BOUGHT", "UNIT PRICE", "VALUE", "WHERE", "HAZARDS"]);
    expect(opamp.body.map((r) => r[0]!.text)).toEqual(["LM358", "TL072"]);
  });

  it("writes a number as a number and a link as its address", () => {
    const tl072 = sheets[1]!.collected.table.body[1]!;
    expect([tl072[5]!.value, tl072[6]!.text]).toEqual([8, "https://example.test/tl072"]);
  });
});
