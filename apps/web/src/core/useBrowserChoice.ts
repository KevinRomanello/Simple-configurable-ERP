import { useState } from "react";

/**
 * A choice among a few, remembered in this browser under `key`. The first value is what it is without a choice; a browser that does not
 * allow it (a private window) keeps the choice until the page is closed.
 */
export function useBrowserChoice<T extends string>(key: string, values: readonly [T, ...T[]]): [T, (next: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = localStorage.getItem(key);
      return values.find((v) => v === saved) ?? values[0];
    } catch {
      return values[0];
    }
  });
  const choose = (next: T) => {
    try {
      if (next === values[0]) localStorage.removeItem(key);
      else localStorage.setItem(key, next);
    } catch {
      // private window or blocked storage: not remembered
    }
    setValue(next);
  };
  return [value, choose];
}
