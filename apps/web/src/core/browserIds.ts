import { useState } from "react";

// A list of ids a person chose (what is closed, the order of the projects), remembered in this browser and nowhere else.

/** A list of ids as it was saved: anything that is not a list of whole numbers is "nothing" (the browser's storage can hold anything). */
export function parseIds(text: string | null): number[] {
  try {
    const saved: unknown = JSON.parse(text ?? "[]");
    return Array.isArray(saved) ? saved.filter((id): id is number => Number.isInteger(id)) : [];
  } catch {
    return [];
  }
}

export function readIds(key: string): number[] {
  try {
    return parseIds(localStorage.getItem(key));
  } catch {
    return []; // blocked storage: nothing is remembered
  }
}

export function writeIds(key: string, ids: number[]) {
  try {
    if (ids.length === 0) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(ids));
  } catch {
    // private window or blocked storage: the choice only lasts until the page is closed
  }
}

export function useBrowserIds(key: string): [number[], (ids: number[]) => void] {
  const [ids, setIds] = useState(() => readIds(key));
  const change = (next: number[]) => {
    writeIds(key, next);
    setIds(next);
  };
  return [ids, change];
}
