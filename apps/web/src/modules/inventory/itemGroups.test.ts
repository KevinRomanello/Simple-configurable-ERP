import { describe, expect, it } from "vitest";
import { everyGroup, itemGroups, type ItemGroup } from "./itemGroups";
import type { ItemRow, ItemType } from "./types";

const type = (id: number, parentId: number | null, name: string) => ({ id, parentId, name }) as ItemType;
const item = (name: string, typeId: number | null) => ({ name, typeId }) as ItemRow;
const drawn = (g: ItemGroup): unknown[] => [g.name, g.items.length, g.own.map((i) => i.name), ...g.groups.map(drawn)];

describe("the groups of INVENTORY", () => {
  const types = [type(1, null, "Cable"), type(2, null, "IC"), type(3, 2, "Microcontroller"), type(4, 3, "AVR"), type(6, 2, "Op-amp"), type(5, null, "Empty")];
  const items = [item("Glue", null), item("ATmega", 4), item("Wire", 1), item("74HC595", 2), item("Lost", 99)];

  it("are one in the other as the types are, with how many items they have at any depth; the empty ones are not there, and no type (or one that is gone) is last", () => {
    expect(itemGroups(items, types).map(drawn)).toEqual([
      ["Cable", 1, ["Wire"]],
      ["IC", 2, ["74HC595"], ["Microcontroller", 1, [], ["AVR", 1, ["ATmega"]]]],
      ["No type", 2, ["Glue", "Lost"]],
    ]);
  });

  it("start from the type the list is narrowed to", () => {
    expect(itemGroups([item("ATmega", 4)], types, types[2]).map(drawn)).toEqual([["Microcontroller", 1, [], ["AVR", 1, ["ATmega"]]]]);
  });

  it("can all be listed, to close them all", () => {
    expect(everyGroup(itemGroups(items, types)).map((g) => g.typeId)).toEqual([1, 2, 3, 4, null]);
  });
});
