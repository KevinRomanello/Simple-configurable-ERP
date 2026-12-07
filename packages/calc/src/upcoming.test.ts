import { describe, expect, it } from "vitest";
import { figures, line, snapshot, teamFund } from "./fixtures";
import { computeLines } from "./lines";
import { upcoming } from "./upcoming";

const lines = computeLines(
  snapshot({
    projects: [{ id: 1, areaId: 1, name: "P", ownerName: null, position: 1 }],
    funds: [teamFund],
    lines: [
      line(1, 1, figures(1, 100, { fundIds: [1], purchaseDate: "2026-12-20" })), // planned
      line(2, 1, figures(1, 50, { fundIds: [1], purchaseDate: "2026-11-01" })), // planned for a day already past
      // bought: it counts what is to pay, not the estimate
      line(3, 1, figures(1, 900, { fundIds: [1], purchaseDate: "2027-01-05" }), figures(1, 200, { fundIds: [1], purchaseDate: "2027-01-10" })),
    ],
  }),
);

describe("upcoming", () => {
  it("lists purchases, expected inflows and the VAT of a day in one sum, the nearest first, from today on", () => {
    const list = upcoming(
      lines,
      [{ name: "Sponsor B", cents: 5_000, date: "2026-12-15" }, { name: "Old", cents: 1, date: "2026-12-01" }, { name: "No day", cents: 1, date: null }],
      [{ dueDate: "2027-05-17", cents: 1_000 }, { dueDate: "2026-11-16", cents: 7 }],
      "2026-12-07",
    );
    expect(list.map((u) => [u.date, u.kind, u.label, u.cents])).toEqual([
      ["2026-12-15", "inflow", "Sponsor B", 5_000],
      ["2026-12-20", "purchase", lines[0]!.item, -12_200],
      ["2027-01-10", "purchase", lines[2]!.item, -20_000],
      ["2027-05-17", "vat", "", -5_400], // 4_400 of the purchase of January and 1_000 on an inflow
    ]);
  });
});
