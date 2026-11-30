import { describe, expect, it } from "vitest";
import type { CalcLine, PhaseCalc } from "../../core/calcTypes";
import { lineState } from "./lineState";

const BOTH = { payments: true, arrivals: true };

const line = (actual: Partial<PhaseCalc>, status: CalcLine["arrival"]["status"] = "ordered"): CalcLine =>
  ({
    actual: { figures: { quantityMilli: 1000 }, teamFundCents: 1000, teamVatCents: 220, paidCents: 0, unpaidFundCents: 1000, unpaidVatCents: 220, ...actual },
    arrival: { status },
  }) as CalcLine;

const labels = (l: CalcLine, known = BOTH) => lineState(l, known).map((s) => s.label);

describe("the state of a line of the budget", () => {
  it("is planned until it has an ACTUAL quantity", () => {
    expect(labels(line({ figures: null }, "planned"))).toEqual(["Planned"]);
    expect(labels(line({ figures: { quantityMilli: 0 } as PhaseCalc["figures"] }, "planned"))).toEqual(["Planned"]);
  });

  it("says whether the team has paid its part, and whether it has arrived", () => {
    expect(labels(line({}))).toEqual(["To pay", "Pending"]);
    expect(labels(line({ paidCents: 500, unpaidFundCents: 500 }, "partial"))).toEqual(["Part paid", "Partial"]);
    expect(labels(line({ paidCents: 1220, unpaidFundCents: 0, unpaidVatCents: 0 }, "received"))).toEqual(["Paid", "Arrived"]);
    expect(labels(line({ paidCents: 1220, unpaidFundCents: 0, unpaidVatCents: 0 }, "over"))).toEqual(["Paid", "Too many"]);
  });

  it("has no payment to show when a sponsor pays all of it", () => {
    expect(labels(line({ teamFundCents: 0, teamVatCents: 0, unpaidFundCents: 0, unpaidVatCents: 0 }))).toEqual(["Pending"]);
  });

  it("says nothing the site does not know: no payments with the treasury off, no arrivals with the inventory off", () => {
    expect(labels(line({}), { payments: false, arrivals: true })).toEqual(["Pending"]);
    expect(labels(line({}), { payments: true, arrivals: false })).toEqual(["To pay"]);
    expect(labels(line({}), { payments: false, arrivals: false })).toEqual(["Bought"]);
  });
});
