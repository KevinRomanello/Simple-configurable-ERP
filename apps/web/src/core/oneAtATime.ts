import { useState } from "react";

// One save at a time (docs/stile-interfaccia.md): on a slow network a button pressed twice, or Enter twice, must not save twice.

/**
 * Runs `work` unless the one before is still going: while the promise of a call is pending, other calls do nothing. `onBusy` hears
 * when a wait starts and ends. A call that returns no promise has nothing to wait for.
 */
export function oneAtATime(onBusy: (busy: boolean) => void) {
  let busy = false;
  return (work: () => unknown): unknown => {
    if (busy) return undefined;
    const result = work();
    if (!(result instanceof Promise)) return result;
    busy = true;
    onBusy(true);
    return result.finally(() => {
      busy = false;
      onBusy(false);
    });
  };
}

/** `oneAtATime` for a component: whether it is waiting, and the runner. */
export function useOneAtATime() {
  const [busy, setBusy] = useState(false);
  const [run] = useState(() => oneAtATime(setBusy));
  return [busy, run] as const;
}
