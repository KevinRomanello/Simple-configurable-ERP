import { budgetApi } from "./api";
import type { CalcLine } from "../../core/calcTypes";
import { useNotify } from "../../core/Notice";
import { useAction } from "../../core/useAction";

// Copying EXPECTED into ACTUAL with a click: one line, or all the ones of a project that are not bought yet. docs/come-funziona.md

/** A line whose EXPECTED can go into ACTUAL: it has an EXPECTED quantity, and neither a quantity nor a price in ACTUAL (the server has the same rule). */
export function canCopyToActual(line: CalcLine): boolean {
  const actual = line.actual.figures;
  const bought = actual !== null && (actual.quantityMilli > 0 || actual.unitCostE4 > 0 || (actual.unitGrossE4 ?? 0) > 0);
  return (line.estimate.figures?.quantityMilli ?? 0) > 0 && !bought;
}

/** Copies these lines, as one change (one Ctrl+Z takes it back). */
export function useCopyToActual() {
  const act = useAction();
  const notify = useNotify();
  return async (lines: CalcLine[]) => {
    let copied = 0;
    const done = await act(async () => {
      copied = (await budgetApi.copyToActual(lines.map((l) => l.id))).copied;
    });
    if (done) notify("info", `Copied to ACTUAL: ${lines.length === 1 ? lines[0]!.item : `${copied} lines`}. Ctrl+Z takes it back`);
  };
}
