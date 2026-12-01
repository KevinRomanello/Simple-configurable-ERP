import { describe, expect, it } from "vitest";
import type { CalcLine } from "../../core/calcTypes";
import { canCopyToActual } from "./copyToActual";

const figures = (quantityMilli: number, unitCostE4 = 0, unitGrossE4: number | null = null) => ({ quantityMilli, unitCostE4, unitGrossE4 });
const line = (estimate: object | null, actual: object | null) => ({ estimate: { figures: estimate }, actual: { figures: actual } }) as CalcLine;

describe("a line whose EXPECTED can be copied into ACTUAL", () => {
  it("has an EXPECTED quantity and nothing bought", () => {
    expect(canCopyToActual(line(figures(1000, 5), null))).toBe(true);
    expect(canCopyToActual(line(figures(1000), figures(0)))).toBe(true); // a supplier or a date alone is not a purchase
  });

  it("is not one without EXPECTED, or with a quantity or a price in ACTUAL", () => {
    expect(canCopyToActual(line(null, null))).toBe(false);
    expect(canCopyToActual(line(figures(0, 5), null))).toBe(false);
    expect(canCopyToActual(line(figures(1000), figures(500)))).toBe(false);
    expect(canCopyToActual(line(figures(1000), figures(0, 1)))).toBe(false);
    expect(canCopyToActual(line(figures(1000), figures(0, 0, 1)))).toBe(false);
  });
});
