import { describe, expect, it } from "vitest";
import { changeIdsOf, EDITABLE, forgetUndo, isEditable, noteRedone, noteSave, noteUndone, ownUndo, takeRedo, takeUndo, undoKeyOf, undoRules } from "./undo";

// Ctrl+Z in the site (docs/accesso-e-storico.md, §8.6): the saves of each page, to undo and redo, in this tab.

/** A tab's storage, in memory. */
function memory() {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) };
}
const T = 1_000_000;

describe("the saves of a page", () => {
  it("are undone last first, each page on its own", () => {
    const store = memory();
    noteSave("/budget/mt", [1], T, store);
    noteSave("/budget/mt", [2, 3], T + 1, store);
    noteSave("/register", [4], T + 2, store);
    expect(takeUndo("/budget/mt", T + 3, store)?.ids).toEqual([2, 3]);
    expect(takeUndo("/budget/mt", T + 3, store)?.ids).toEqual([1]);
    expect(takeUndo("/budget/mt", T + 3, store)).toBeNull();
    expect(takeUndo("/register", T + 3, store)?.ids).toEqual([4]);
  });

  it("redo what was undone, until a new save on the page: then there is nothing to redo", () => {
    const store = memory();
    noteSave("/p", [1], T, store);
    takeUndo("/p", T, store);
    noteUndone("/p", 10, T, store);
    expect(takeRedo("/p", T, store)?.ids).toEqual([10]);
    noteRedone("/p", 11, T, store);
    expect(takeUndo("/p", T, store)?.ids).toEqual([11]); // the redo can be undone again

    noteUndone("/p", 12, T, store);
    noteSave("/p", [13], T, store);
    expect(takeRedo("/p", T, store)).toBeNull();
  });

  it("forget what is older than a day, keep at most the last ones, and are the person's: another person and the logout start empty", () => {
    const store = memory();
    noteSave("/p", [1], T, store);
    expect(takeUndo("/p", T + undoRules().maxAgeMs + 1, store)).toBeNull();

    for (let i = 1; i <= undoRules().maxPerPage + 5; i++) noteSave("/p", [i], T, store);
    const taken: number[] = [];
    for (let entry = takeUndo("/p", T, store); entry; entry = takeUndo("/p", T, store)) taken.push(entry.ids[0]!);
    expect(taken).toHaveLength(undoRules().maxPerPage);
    expect(taken.at(-1)).toBe(6);

    ownUndo(7, store);
    noteSave("/p", [1], T, store);
    ownUndo(7, store); // the same person: the lists stay
    expect(takeUndo("/p", T, store)?.ids).toEqual([1]);
    noteSave("/p", [2], T, store);
    ownUndo(8, store);
    expect(takeUndo("/p", T, store)).toBeNull();
    noteSave("/p", [3], T, store);
    forgetUndo(store);
    expect(takeUndo("/p", T, store)).toBeNull();
  });

  it("read the numbers of an answer", () => {
    expect(changeIdsOf("12")).toEqual([12]);
    expect(changeIdsOf("12, 13")).toEqual([12, 13]);
    expect(changeIdsOf(null)).toEqual([]);
    expect(changeIdsOf("x")).toEqual([]);
  });
});

describe("the keys", () => {
  const press = (over: Partial<Parameters<typeof undoKeyOf>[0]>) =>
    undoKeyOf({ key: "z", ctrl: false, meta: false, shift: false, alt: false, mac: false, editable: false, handled: false, ...over });

  it("are Ctrl+Z and Ctrl+Shift+Z or Ctrl+Y on Windows, ⌘Z and ⌘⇧Z on a Mac", () => {
    expect(press({ ctrl: true })).toBe("undo");
    expect(press({ ctrl: true, shift: true, key: "Z" })).toBe("redo");
    expect(press({ ctrl: true, key: "y" })).toBe("redo");
    expect(press({ meta: true, mac: true })).toBe("undo");
    expect(press({ meta: true, mac: true, shift: true, key: "Z" })).toBe("redo");
    expect(press({ ctrl: true, mac: true })).toBeNull(); // Ctrl on a Mac is not the command key
    expect(press({ meta: true, mac: true, key: "y" })).toBeNull();
    expect(press({})).toBeNull();
    expect(press({ ctrl: true, alt: true })).toBeNull();
    expect(press({ ctrl: true, key: "k" })).toBeNull();
  });

  it("are left to the browser while typing in a box, and to whoever handled them already", () => {
    expect(press({ ctrl: true, editable: true })).toBeNull();
    expect(press({ ctrl: true, handled: true })).toBeNull();
  });

  it("say which places are boxes: text to type and a cell of the grid being edited, not a tick, a button or a choice", () => {
    const at = (inside: string[]) => ({ closest: (selector: string) => (inside.some((s) => selector.split(", ").includes(s)) ? {} : null) });
    expect(isEditable(at(["textarea"]))).toBe(true);
    expect(isEditable(at([".ag-cell-inline-editing"]))).toBe(true);
    expect(isEditable(at(["button"]))).toBe(false);
    expect(isEditable(null)).toBe(false);
    expect(EDITABLE).toContain("input:not([type=checkbox])");
    expect(EDITABLE).not.toMatch(/(^|, )select(,|$)/);
  });
});
