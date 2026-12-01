import { describe, expect, it } from "vitest";
import type { CalcLine, PhaseCalc } from "../../core/calcTypes";
import { lineState } from "./lineState";

const BOTH = { payments: true, arrivals: true };

const line = (actual: Partial<PhaseCalc>, status: CalcLine["arrival"]["status"] = "ordered"): CalcLine =>
  ({
    actual: { figures: { quantityMilli: 1000 }, teamFundCents: 1000, teamVatCents: 220, paidCents: 0, unpaidFundCents: 1000, unpaidVatCents: 220, ...actual },
    arrival: { status },
  }) as CalcLine;

const states = (l: CalcLine, known = BOTH) => lineState(l, known).map((s) => `${s.kind} ${s.value}`);

describe("the state of a line of the budget", () => {
  it("is planned until it has an ACTUAL quantity", () => {
    expect(states(line({ figures: null }, "planned"))).toEqual(["line planned"]);
    expect(states(line({ figures: { quantityMilli: 0 } as PhaseCalc["figures"] }, "planned"))).toEqual(["line planned"]);
  });

  it("says whether the team has paid its part, and whether it has arrived", () => {
    expect(states(line({}))).toEqual(["payment due", "arrival ordered"]);
    expect(states(line({ paidCents: 500, unpaidFundCents: 500 }, "partial"))).toEqual(["payment partial", "arrival partial"]);
    expect(states(line({ paidCents: 1220, unpaidFundCents: 0, unpaidVatCents: 0 }, "received"))).toEqual(["payment paid", "arrival received"]);
    expect(states(line({ paidCents: 1220, unpaidFundCents: 0, unpaidVatCents: 0 }, "over"))).toEqual(["payment paid", "arrival over"]);
  });

  it("has no payment to show when a sponsor pays all of it", () => {
    expect(states(line({ teamFundCents: 0, teamVatCents: 0, unpaidFundCents: 0, unpaidVatCents: 0 }))).toEqual(["arrival ordered"]);
  });

  it("says nothing the site does not know: no payments with the treasury off, no arrivals with the inventory off", () => {
    expect(states(line({}), { payments: false, arrivals: true })).toEqual(["arrival ordered"]);
    expect(states(line({}), { payments: true, arrivals: false })).toEqual(["payment due"]);
    expect(states(line({}), { payments: false, arrivals: false })).toEqual(["line bought"]);
  });
});
