// Ctrl+Z in the site (docs/accesso-e-storico.md, §8.6): the numbers of the saves made on each page, kept in this tab of the browser.
// Every answer of a write says its numbers (`X-Change-Ids`, read by `request()`); Ctrl+Z sends the last ones of the page to the server,
// which puts the rows back, and Ctrl+Shift+Z redoes (it undoes the undo). Only the numbers are kept here: what to put back the server reads
// in the History. The lists are the person's (another person signing in starts empty), last a day, and go at the logout.

/** A save to undo or redo: its numbers (one answer may hold several) and when it was made. */
export interface UndoEntry {
  ids: number[];
  at: number;
}

interface PageStacks {
  undo: UndoEntry[];
  redo: UndoEntry[];
}

interface UndoStore {
  /** Whose the lists are: the person signed in when they were started. */
  owner: number | null;
  pages: Record<string, PageStacks>;
}

type Storage = Pick<globalThis.Storage, "getItem" | "setItem" | "removeItem">;

export function undoRules() {
  // HARDCODED: how many saves of a page Ctrl+Z remembers and for how long (the server undoes a day back); settings, when wanted
  return { maxPerPage: 100, maxAgeMs: 24 * 60 * 60 * 1000 };
}

const KEY = "erp.undo";

function read(store?: Storage): UndoStore {
  try {
    const raw = (store ?? sessionStorage).getItem(KEY);
    const parsed = raw === null ? null : (JSON.parse(raw) as UndoStore);
    return parsed && typeof parsed.pages === "object" ? parsed : { owner: null, pages: {} };
  } catch {
    return { owner: null, pages: {} }; // no storage in this browser: Ctrl+Z just has nothing to undo
  }
}

function write(value: UndoStore, store?: Storage) {
  try {
    (store ?? sessionStorage).setItem(KEY, JSON.stringify(value));
  } catch {
    // private window, blocked or full storage: nothing is kept
  }
}

/** Changes the lists of a page, dropping what is too old. */
function change(page: string, now: number, store: Storage | undefined, edit: (stacks: PageStacks) => void) {
  const value = read(store);
  const fresh = (e: UndoEntry) => now - e.at <= undoRules().maxAgeMs;
  const stacks = value.pages[page] ?? { undo: [], redo: [] };
  stacks.undo = stacks.undo.filter(fresh);
  stacks.redo = stacks.redo.filter(fresh);
  edit(stacks);
  value.pages[page] = stacks;
  write(value, store);
}

const capped = (list: UndoEntry[]) => list.slice(-undoRules().maxPerPage);

/** A save made on `page`: it can be undone, and what was undone there can no longer be redone (as in every program). */
export function noteSave(page: string, ids: number[], now: number = Date.now(), store?: Storage) {
  if (ids.length === 0) return;
  change(page, now, store, (s) => {
    s.undo = capped([...s.undo, { ids, at: now }]);
    s.redo = [];
  });
}

/** Takes the last save of the page to undo (null: nothing to undo). */
export function takeUndo(page: string, now: number = Date.now(), store?: Storage): UndoEntry | null {
  let taken: UndoEntry | null = null;
  change(page, now, store, (s) => {
    taken = s.undo.pop() ?? null;
  });
  return taken;
}

/** Takes the last undo of the page to redo (null: nothing to redo). */
export function takeRedo(page: string, now: number = Date.now(), store?: Storage): UndoEntry | null {
  let taken: UndoEntry | null = null;
  change(page, now, store, (s) => {
    taken = s.redo.pop() ?? null;
  });
  return taken;
}

/** An undo was made (its own number): it can be redone. */
export function noteUndone(page: string, changeId: number, now: number = Date.now(), store?: Storage) {
  change(page, now, store, (s) => {
    s.redo = capped([...s.redo, { ids: [changeId], at: now }]);
  });
}

/** A redo was made (its own number): it can be undone again, and what is still to redo stays. */
export function noteRedone(page: string, changeId: number, now: number = Date.now(), store?: Storage) {
  change(page, now, store, (s) => {
    s.undo = capped([...s.undo, { ids: [changeId], at: now }]);
  });
}

/** The lists are of `userId`: those of somebody else who signed in on this tab go. */
export function ownUndo(userId: number, store?: Storage) {
  const value = read(store);
  if (value.owner !== userId) write({ owner: userId, pages: {} }, store);
}

/** The logout: the lists go with the drafts. */
export function forgetUndo(store?: Storage) {
  try {
    (store ?? sessionStorage).removeItem(KEY);
  } catch {
    // nothing to remove from
  }
}

/** The ids of an answer's `X-Change-Ids` (empty when it has none). */
export const changeIdsOf = (header: string | null): number[] =>
  (header ?? "")
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);

/** What a key pressed asks of Ctrl+Z: undo, redo, or nothing (typing in a box: the box undoes its own text). */
export function undoKeyOf(key: { key: string; ctrl: boolean; meta: boolean; shift: boolean; alt: boolean; mac: boolean; editable: boolean; handled: boolean }): "undo" | "redo" | null {
  if (key.handled || key.editable || key.alt) return null;
  const command = key.mac ? key.meta : key.ctrl;
  if (!command) return null;
  const letter = key.key.toLowerCase();
  if (letter === "z") return key.shift ? "redo" : "undo";
  if (letter === "y" && !key.mac && !key.shift) return "redo";
  return null;
}

/**
 * Where the browser undoes the text itself: a box to type in, editable text, or a cell of the budget grid being edited. A tick, a
 * button or a choice (`select`) has no undo of its own: there Ctrl+Z undoes the last save of the page.
 */
export const EDITABLE =
  "input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=reset]):not([type=file]):not([type=range]):not([type=color]), textarea, [contenteditable=''], [contenteditable='true'], .ag-cell-inline-editing, .ag-popup-editor";

export function isEditable(target: EventTarget | { closest?: (selector: string) => unknown } | null): boolean {
  const element = target as { closest?: (selector: string) => unknown } | null;
  return typeof element?.closest === "function" && element.closest(EDITABLE) !== null;
}
