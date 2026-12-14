import type { ItemRow, ItemType } from "./types";

// The items of INVENTORY by what they are, as the types are: a group for each type, and in it one for each type under it («IC» › «Op-amp»).

export interface ItemGroup {
  /** The type; null for the items without one (or of a type that is gone). */
  typeId: number | null;
  name: string;
  /** The items of this very type, and the groups of the types under it. */
  own: ItemRow[];
  groups: ItemGroup[];
  /** Every item in it, at any depth. */
  items: ItemRow[];
}

/**
 * The groups that have items, in the order of the types, the items without a type last; the items keep their order. `from`: the type
 * the list is narrowed to, which is then the only group at the top.
 */
export function itemGroups(items: ItemRow[], types: ItemType[], from?: ItemType): ItemGroup[] {
  const groupOf = (type: ItemType): ItemGroup => {
    const own = items.filter((i) => i.typeId === type.id);
    const groups = filled(types.filter((t) => t.parentId === type.id).map(groupOf));
    return { typeId: type.id, name: type.name, own, groups, items: [...own, ...groups.flatMap((g) => g.items)] };
  };
  const loose = items.filter((i) => !types.some((t) => t.id === i.typeId));
  return filled([...(from ? [from] : types.filter((t) => t.parentId === null)).map(groupOf), { typeId: null, name: "No type", own: loose, groups: [], items: loose }]);
}

const filled = (groups: ItemGroup[]) => groups.filter((g) => g.items.length > 0);

/** The groups and all the ones in them. */
export const everyGroup = (groups: ItemGroup[]): ItemGroup[] => groups.flatMap((g) => [g, ...everyGroup(g.groups)]);
