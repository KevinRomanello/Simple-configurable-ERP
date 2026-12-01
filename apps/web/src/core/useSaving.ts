import { useState } from "react";

/**
 * A value that is saved as soon as it is changed (a cell, a tick): while it is being saved what is shown is the new one, then again
 * the one of the data, so a refused change goes back by itself. `save` ends when the data are the new ones (`useAction`).
 */
export function useSaving<T>(value: T, save: (next: T) => unknown): [T, (next: T) => Promise<void>] {
  const [pending, setPending] = useState<{ value: T } | null>(null);
  const commit = async (next: T) => {
    const mine = { value: next };
    setPending(mine);
    try {
      await save(next);
    } finally {
      // unless it was changed again meanwhile, and that change is still being saved
      setPending((now) => (now === mine ? null : now));
    }
  };
  return [pending ? pending.value : value, commit];
}
