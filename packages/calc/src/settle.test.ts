import { describe, expect, it } from "vitest";
import { fundSummary } from "./funds";
import { figures, line, snapshot, sponsorFund, teamFund } from "./fixtures";
import { computeLines } from "./lines";
import type { Figures, FundInput } from "./snapshot";

// The sponsors as a black box (docs/sponsor-e-fondi.md): the fund chosen on a line decides the
// sponsor discount, the VAT rate, who pays the VAT and what is drawn from each fund.

const contract = (id: number, fundId: number, euros: number) => ({
  id,
  fundId,
  phase: "estimate" as const,
  amountCents: euros * 100,
  inflowDate: null,
});

/** Lines in the order given, in one project; every line is 1 unit at the given net price. */
function build(funds: FundInput[], contracts: ReturnType<typeof contract>[], lines: Figures[]) {
  return snapshot({
    projects: [{ id: 1, areaId: 1, name: "P", ownerName: null, position: 1 }],
    funds: [teamFund, ...funds],
    contracts,
    lines: lines.map((f, index) => line(index + 1, 1, f)),
  });
}
const estimates = (s: ReturnType<typeof build>) => computeLines(s).map((l) => l.estimate);

describe("gifts", () => {
  const gift = sponsorFund(2, { type: "gift", vatRate: 0 });
  const barter = sponsorFund(3, { type: "gift_vat", vatRate: 11 });

  it("a gift covers the whole net and owes no VAT", () => {
    const [p] = estimates(build([gift], [], [figures(1, 1000, { fundIds: [2] })]));
    expect(p!.amounts).toMatchObject({ netCents: 100_000, sponsorCents: 100_000, vatCents: 0, outflowCents: 0, complete: true });
    expect(p!.teamVatCents).toBe(0);
  });

  it("a gift with a counter-invoice leaves the VAT of the whole net to the team, at the sponsor's rate", () => {
    const [p] = estimates(build([barter], [], [figures(1, 1000, { fundIds: [3], purchaseDate: "2026-11-10" })]));
    expect(p!.amounts).toMatchObject({ sponsorCents: 100_000, vatCents: 11_000, outflowCents: 11_000 });
    expect(p!.teamVatCents).toBe(11_000);
    expect(p!.vatDueDate).toBe("2027-02-16");
  });

  it("the team pays that VAT even if the sponsor is marked as paying VAT", () => {
    const paying = sponsorFund(3, { type: "gift_vat", vatRate: 11 });
    const [p] = estimates(build([paying], [], [figures(1, 1000, { fundIds: [3] })]));
    expect(p!.teamVatCents).toBe(11_000);
  });

  it("a gift needs no contract and is never short", () => {
    const [p] = estimates(build([gift], [], [figures(1, 1000, { fundIds: [2] })]));
    expect(p!.shortCents).toBe(0);
    // goods have no sum of money: the summary lists them with what is spent (nothing yet) and no total
    expect(fundSummary(build([gift], [], []), "estimate")).toEqual([
      { fundId: 2, name: "Sponsor 2", totalContractCents: null, outflowCents: 0, vatCents: 0, leftCents: null },
    ]);
  });
});

describe("a sponsor's fund", () => {
  it("brings its own VAT rate, whatever was typed on the line", () => {
    const fund = sponsorFund(2, { vatRate: 11 });
    const [p] = estimates(build([fund], [contract(1, 2, 5000)], [figures(1, 1000, { fundIds: [2], vatRate: 22 })]));
    expect(p!.amounts.vatCents).toBe(11_000);
  });

  it("is complete as soon as it is chosen: the sponsor type is not asked any more", () => {
    const fund = sponsorFund(2);
    const [p] = estimates(build([fund], [contract(1, 2, 5000)], [figures(1, 1000, { fundIds: [2], sponsorType: null })]));
    expect(p!.amounts).toMatchObject({ complete: true, sponsorCents: 0, outflowCents: 122_000 });
  });

  it("covers the VAT of its purchases, at its own rate", () => {
    const fund = sponsorFund(2);
    const [p] = estimates(build([fund], [contract(1, 2, 5000)], [figures(1, 1000, { fundIds: [2] })]));
    expect(p!.teamVatCents).toBe(0);
    expect(p!.shares[0]!.drawnCents).toBe(122_000); // the net and its VAT
  });

  it("a fund at 0% has no VAT to cover", () => {
    const fund = sponsorFund(2, { vatRate: 0 });
    const [p] = estimates(build([fund], [contract(1, 2, 5000)], [figures(1, 1000, { fundIds: [2] })]));
    expect(p!.amounts).toMatchObject({ vatCents: 0, grossCents: 100_000, outflowCents: 100_000 });
    expect(p!.shares[0]!.drawnCents).toBe(100_000);
  });

});

describe("funds that pay together", () => {
  const a = sponsorFund(2, { name: "A", group: "g" });
  const b = sponsorFund(3, { name: "B", group: "g", vatRate: 11 });

  it("the first fund pays up to what it has left, VAT included, and the next one pays the rest", () => {
    const s = build([a, b], [contract(1, 2, 1000), contract(2, 3, 5000)], [figures(1, 1500, { fundIds: [2, 3] })]);
    const [p] = estimates(s);
    expect(p!.shares.map((x) => [x.fundName, x.netCents, x.vatCents, x.drawnCents, x.shortCents])).toEqual([
      ["A", 81_967, 18_033, 100_000, 0], // all of its 1 000.00: the net that fits with 22% VAT
      ["B", 68_033, 7_484, 75_517, 0], // the rest, with 11% VAT
    ]);
    expect(p!.amounts.vatCents).toBe(25_517); // each part with its own sponsor's rate
    expect(p!.fundName).toBe("A + B");
    expect(p!.shortCents).toBe(0);
  });

  it("funds are drawn down in the order of the sheet", () => {
    const s = build([a, b], [contract(1, 2, 1000), contract(2, 3, 5000)], [
      figures(1, 800, { fundIds: [2, 3] }),
      figures(1, 500, { fundIds: [2, 3] }),
    ]);
    const [first, second] = estimates(s);
    expect(first!.shares.map((x) => x.netCents)).toEqual([80_000, 0]);
    expect(second!.shares.map((x) => x.netCents)).toEqual([1_967, 48_033]); // A had 24.00 left: 19.67 and its VAT
  });

  it("the last fund takes what remains, goes negative, and the line is flagged as short", () => {
    const s = build([a, b], [contract(1, 2, 100), contract(2, 3, 100)], [figures(1, 500, { fundIds: [2, 3] })]);
    const [p] = estimates(s);
    expect(p!.shares.map((x) => x.netCents)).toEqual([8_196, 41_804]);
    expect(p!.shortCents).toBe(36_402); // B only had 100.00 of the 464.02 it was asked (net and VAT)
    const [rowA, rowB] = fundSummary(s, "estimate");
    expect([rowA!.leftCents, rowB!.leftCents]).toEqual([1, -36_402]); // A is left with a cent that fits nothing
  });

  it("goes on with a third, a fourth fund... until the line is covered", () => {
    const funds = [2, 3, 4, 5].map((id) => sponsorFund(id, { name: `F${id}`, group: "g" }));
    const contracts = [contract(1, 2, 100), contract(2, 3, 100), contract(3, 4, 100), contract(4, 5, 5000)];
    const s = build(funds, contracts, [figures(1, 450, { fundIds: [2, 3, 4, 5] })]);
    const [p] = estimates(s);
    expect(p!.shares.map((x) => x.netCents)).toEqual([8_196, 8_196, 8_196, 20_412]);
    expect(p!.shortCents).toBe(0);
    // with the last one left out the same line is short by what the others could not pay
    expect(estimates(build(funds, contracts, [figures(1, 450, { fundIds: [2, 3, 4] })]))[0]!.shortCents).toBe(24_902);
  });

  it("a single fund that is not enough flags the line too", () => {
    const [p] = estimates(build([a], [contract(1, 2, 100)], [figures(1, 300, { fundIds: [2] })]));
    expect(p!.shortCents).toBe(26_600); // 300.00 and its 66.00 of VAT, on a 100.00 contract
  });

  it("a fund only pays the net that fits with its VAT; the next fund pays the rest", () => {
    const covers = sponsorFund(2, { name: "Covers", group: "g" });
    const next = sponsorFund(3, { name: "Next", group: "g" });
    const s = build([covers, next], [contract(1, 2, 122), contract(2, 3, 5000)], [figures(1, 200, { fundIds: [2, 3] })]);
    const [p] = estimates(s);
    expect(p!.shares.map((x) => [x.fundName, x.netCents, x.vatCents, x.drawnCents])).toEqual([
      ["Covers", 10_000, 2_200, 12_200], // 122.00 = 100.00 + 22.00 of VAT: all it has
      ["Next", 10_000, 2_200, 12_200], // the rest, with its VAT
    ]);
    expect(p!.teamVatCents).toBe(0);
    expect(p!.shortCents).toBe(0);
  });
});

describe("lines without funds", () => {
  it("keep the single-rate formula of the old sheet", () => {
    const [p] = estimates(build([], [], [figures(1, 1000, { sponsorType: "none", vatRate: 22 })]));
    expect(p!.amounts).toMatchObject({ vatCents: 22_000, complete: true });
    expect(p!.shares).toEqual([]);
    expect(p!.fundName).toBeNull();
  });

  it("a team-fund line with no rate yet is incomplete", () => {
    const [p] = estimates(build([], [], [figures(1, 1000, { fundIds: [1], vatRate: null })]));
    expect(p!.amounts.complete).toBe(false);
    expect(p!.amounts.vatCents).toBe(0);
  });
});

describe("a fund with no ceiling", () => {
  // ACTUAL only: there is no sum of money behind it, the team buys with it and the CASH FROM page says how much was spent
  const free = sponsorFund(2, { name: "Free", vatRate: 22, unlimited: true });
  const actuals = (lines: Figures[]) =>
    computeLines(
      snapshot({
        projects: [{ id: 1, areaId: 1, name: "P", ownerName: null, position: 1 }],
        funds: [teamFund, free],
        contracts: [],
        lines: lines.map((f, index) => line(index + 1, 1, null, f)),
      }),
    ).map((l) => l.actual);

  it("pays any line, with the VAT at its own rate, and the team pays nothing", () => {
    const [p] = actuals([figures(1, 1_000_000, { fundIds: [2] })]);
    expect(p!.amounts).toMatchObject({ netCents: 100_000_000, vatCents: 22_000_000, outflowCents: 122_000_000, complete: true });
    expect(p!.teamVatCents).toBe(0);
    expect(p!.shortCents).toBe(0);
  });

  it("is never short, however many lines it pays", () => {
    const paid = actuals([figures(1, 5000, { fundIds: [2] }), figures(1, 7000, { fundIds: [2] }), figures(3, 900, { fundIds: [2] })]);
    expect(paid.map((p) => p.shortCents)).toEqual([0, 0, 0]);
    expect(paid.map((p) => p.shares[0]!.drawnCents)).toEqual([610_000, 854_000, 329_400]);
  });

  it("pays a price typed with the VAT in it, VAT included", () => {
    const [p] = actuals([figures(1, 0, { fundIds: [2], unitGrossE4: 12_200_000 })]); // 1 220,00 with VAT
    expect(p!.amounts).toMatchObject({ netCents: 100_000, vatCents: 22_000, grossCents: 122_000, outflowCents: 122_000 });
    expect(p!.shortCents).toBe(0);
  });

  it("pays what a fund of its group cannot cover, when it comes after it", () => {
    const small = sponsorFund(3, { name: "Small", group: "g", vatRate: 22 });
    const rest = sponsorFund(2, { name: "Free", group: "g", vatRate: 22, unlimited: true });
    const s = snapshot({
      projects: [{ id: 1, areaId: 1, name: "P", ownerName: null, position: 1 }],
      funds: [teamFund, rest, small],
      contracts: [{ id: 1, fundId: 3, phase: "actual", amountCents: 61_000, inflowDate: null }], // covers 500,00 net with VAT
      lines: [line(1, 1, null, figures(1, 1000, { fundIds: [3, 2] }))],
    });
    const [p] = computeLines(s).map((l) => l.actual);
    expect(p!.shares.map((x) => [x.fundName, x.netCents])).toEqual([["Small", 50_000], ["Free", 50_000]]);
    expect(p!.shortCents).toBe(0);
  });
});

// Cases the mutation testing found unchecked (docs/collaudo.md, «Quanto sono buone le prove»): changing the code here did not fail a test.
describe("a sponsor that covers the whole net", () => {
  const fund = sponsorFund(2, { name: "Covers" });

  it("pays only the VAT out of its balance, and the line costs the team nothing", () => {
    const s = build([fund], [contract(1, 2, 5000)], [figures(1, 1000, { fundIds: [2], sponsorType: "total" })]);
    const [p] = estimates(s);
    expect(p!.amounts).toEqual({ netCents: 100_000, vatCents: 22_000, grossCents: 122_000, sponsorCents: 100_000, outflowCents: 22_000, complete: true });
    expect(p!.shares).toEqual([{ fundId: 2, fundName: "Covers", netCents: 0, vatCents: 22_000, teamPaysVat: false, drawnCents: 22_000, shortCents: 0 }]);
    expect(p!.teamVatCents).toBe(0);
    expect(fundSummary(s, "estimate")[0]!.leftCents).toBe(478_000); // 5 000.00 less the VAT it paid
  });

  it("with no VAT rate the line is incomplete and has no VAT", () => {
    const [p] = estimates(build([sponsorFund(2, { vatRate: null })], [contract(1, 2, 5000)], [figures(1, 1000, { fundIds: [2], sponsorType: "total" })]));
    expect(p!.amounts).toMatchObject({ vatCents: 0, complete: false });
  });

  it("on a price typed with the VAT, draws that VAT", () => {
    const s = build([fund], [contract(1, 2, 5000)], [figures(1, 0, { fundIds: [2], sponsorType: "total", unitGrossE4: 12_200_000 })]);
    const [p] = estimates(s);
    expect(p!.amounts).toEqual({ netCents: 100_000, vatCents: 22_000, grossCents: 122_000, sponsorCents: 100_000, outflowCents: 22_000, complete: true });
    expect(p!.shares[0]).toMatchObject({ teamPaysVat: false, drawnCents: 22_000 });
    expect(fundSummary(s, "estimate")[0]!.leftCents).toBe(478_000);
  });

  it("the team's fund marked as covering it: the team pays the VAT at the rate of the line, nothing is drawn", () => {
    const [p] = estimates(build([], [], [figures(1, 1000, { fundIds: [1], sponsorType: "total", vatRate: 10 })]));
    expect(p!.amounts).toMatchObject({ vatCents: 10_000, sponsorCents: 100_000, complete: true });
    expect(p!.shares[0]).toMatchObject({ teamPaysVat: true, drawnCents: 0 });
    expect(p!.teamVatCents).toBe(10_000);
  });
});

describe("a price typed with the VAT, paid from the funds", () => {
  it("a sponsor's fund pays it all, VAT included, and is short of what it does not have", () => {
    const s = build([sponsorFund(2)], [contract(1, 2, 500)], [figures(1, 0, { fundIds: [2], unitGrossE4: 12_200_000 })]);
    const [p] = estimates(s);
    expect(p!.shares).toEqual([{ fundId: 2, fundName: "Sponsor 2", netCents: 100_000, vatCents: 22_000, teamPaysVat: false, drawnCents: 122_000, shortCents: 72_000 }]);
    expect(fundSummary(s, "estimate")[0]!.leftCents).toBe(-72_000);
  });

  it("the team's fund pays what a sponsor cannot, at the rate of the line, and its VAT is the team's", () => {
    const s = build([sponsorFund(2)], [contract(1, 2, 500)], [figures(1, 0, { fundIds: [2, 1], unitGrossE4: 12_200_000 })]);
    const [p] = estimates(s);
    expect(p!.shares.map((x) => [x.fundId, x.netCents, x.vatCents, x.drawnCents, x.teamPaysVat])).toEqual([
      [2, 40_984, 9_016, 50_000, false], // all its 500.00, VAT inside
      [1, 59_016, 12_984, 59_016, true], // the rest: the team pays the net now and the VAT on its deadline
    ]);
    expect(p!.amounts).toMatchObject({ grossCents: 122_000, outflowCents: 122_000 });
    expect(p!.teamVatCents).toBe(12_984);
    expect(p!.teamFundCents).toBe(59_016);
  });
});

describe("the team's fund", () => {
  it("pays the net, the team pays the VAT, and no balance moves", () => {
    const [p] = estimates(build([], [], [figures(2, 500, { fundIds: [1], vatRate: 22 })]));
    expect(p!.shares).toEqual([{ fundId: 1, fundName: "Team's fund", netCents: 100_000, vatCents: 22_000, teamPaysVat: true, drawnCents: 100_000, shortCents: 0 }]);
    expect(p!.teamVatCents).toBe(22_000);
    expect(p!.teamFundCents).toBe(100_000);
  });
});
