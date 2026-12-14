import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { areaSheet } from "./budget";
import { addDays } from "./dates";
import { figures, line, settings, snapshot, sponsorFund, teamFund } from "./fixtures";
import { splitGross } from "./line";
import { roundDiv } from "./money";
import { settleLine, type FundBalances } from "./settle";
import type { FundInput } from "./snapshot";

// Rules that hold for every input, checked on hundreds of generated ones (fast-check, docs/collaudo.md, «Le prove con input
// generati»). When one breaks, fast-check shrinks it to the smallest input that breaks it and prints it.

const cents = fc.integer({ min: -1_000_000_000, max: 1_000_000_000 });
const rate = fc.oneof(fc.constantFrom(0, 4, 5, 10, 11, 22), fc.integer({ min: 0, max: 10_000 }).map((n) => n / 100));

describe("money, for any amount", () => {
  it("rounding is never more than half a cent off, and the same for a negative amount", () => {
    fc.assert(
      fc.property(fc.integer({ min: -1e12, max: 1e12 }), fc.integer({ min: 1, max: 1_000_000 }), (n, d) => {
        const r = roundDiv(n, d);
        expect(Number.isInteger(r)).toBe(true);
        expect(Math.abs(r - n / d)).toBeLessThanOrEqual(0.5);
        expect(roundDiv(-n, d)).toBe(r === 0 ? 0 : -r);
      }),
    );
  });

  it("a gross split into net and VAT adds back to the very same gross", () => {
    fc.assert(
      fc.property(cents, rate, (gross, r) => {
        const { net, vat } = splitGross(gross, r, null, settings);
        expect(net + vat).toBe(gross);
        if (gross >= 0) expect(vat).toBeGreaterThanOrEqual(0);
      }),
    );
  });
});

describe("a line settled against its funds, for any funds and balances", () => {
  const sponsor = fc.record({
    vatRate: fc.constantFrom(0, 11, 22),
    unlimited: fc.boolean(),
    balance: fc.integer({ min: 0, max: 5_000_000 }),
  });
  const input = fc.record({
    sponsors: fc.array(sponsor, { minLength: 0, maxLength: 3 }),
    teamToo: fc.boolean(),
    qty: fc.integer({ min: 1, max: 50 }),
    euros: fc.integer({ min: 0, max: 50_000 }),
    typedWithVat: fc.boolean(),
    lineRate: fc.constantFrom(0, 4, 10, 22),
  });

  it("the shares add up to the line, each sponsor's balance falls by what it paid, and only the last can be short", () => {
    fc.assert(
      fc.property(input, ({ sponsors, teamToo, qty, euros, typedWithVat, lineRate }) => {
        const funds: FundInput[] = sponsors.map((s, i) => sponsorFund(i + 2, { vatRate: s.vatRate, unlimited: s.unlimited }));
        if (teamToo) funds.push(teamFund);
        const balances: FundBalances = new Map(sponsors.map((s, i) => [i + 2, s.balance]));
        const before = new Map(balances);
        const f = figures(qty, typedWithVat ? 0 : euros, { vatRate: lineRate, fundIds: funds.map((x) => x.id), ...(typedWithVat ? { unitGrossE4: euros * 10_000 } : {}) });
        const s = settleLine(f, funds, balances, settings);

        expect(s.amounts.grossCents).toBe(s.amounts.netCents + s.amounts.vatCents);
        if (typedWithVat) expect(s.amounts.grossCents).toBe(qty * euros * 100);
        if (funds.length === 0) return;
        expect(s.shares.reduce((sum, x) => sum + x.netCents, 0)).toBe(s.amounts.netCents);
        expect(s.shares.reduce((sum, x) => sum + x.vatCents, 0)).toBe(s.amounts.vatCents);
        s.shares.forEach((share, i) => {
          expect(share.netCents).toBeGreaterThanOrEqual(0);
          if (i < s.shares.length - 1) expect(share.shortCents).toBe(0);
          const fund = funds[i]!;
          if (fund.kind === "team") expect(balances.has(fund.id)).toBe(false);
          else expect(balances.get(fund.id)).toBe(before.get(fund.id)! - share.drawnCents);
        });
        expect(s.teamFundCents).toBe(teamToo ? s.shares[s.shares.length - 1]!.netCents : 0);
      }),
    );
  });
});

describe("an area, for any lines", () => {
  it("its total is the sum of its lines, phase by phase", () => {
    const lineArb = fc.record({ project: fc.constantFrom(1, 2), qty: fc.integer({ min: 0, max: 100 }), euros: fc.integer({ min: 0, max: 10_000 }), rate: fc.constantFrom(0, 4, 10, 22), actual: fc.boolean() });
    fc.assert(
      fc.property(fc.array(lineArb, { maxLength: 30 }), (lines) => {
        const s = snapshot({
          projects: [
            { id: 1, areaId: 1, name: "A", ownerName: null, position: 1 },
            { id: 2, areaId: 1, name: "B", ownerName: null, position: 2 },
          ],
          lines: lines.map((l, i) => line(i + 1, l.project, figures(l.qty, l.euros, { vatRate: l.rate }), l.actual ? figures(l.qty, l.euros, { vatRate: l.rate }) : null)),
        });
        const sheet = areaSheet(s, "mt-dmt");
        for (const phase of ["estimate", "actual"] as const) {
          const all = sheet.projects.flatMap((p) => p.lines);
          expect(sheet.total[phase].netCents).toBe(all.reduce((sum, l) => sum + l[phase].amounts.netCents, 0));
          expect(sheet.total[phase].vatCents).toBe(all.reduce((sum, l) => sum + l[phase].amounts.vatCents, 0));
        }
      }),
    );
  });
});

describe("days, for any day of the century", () => {
  it("adding and taking away the same days comes back to the same day", () => {
    const day = fc.date({ min: new Date("2000-01-01T00:00:00Z"), max: new Date("2099-12-31T00:00:00Z"), noInvalidDate: true }).map((d) => d.toISOString().slice(0, 10));
    fc.assert(
      fc.property(day, fc.integer({ min: -5000, max: 5000 }), (d, n) => {
        expect(addDays(addDays(d, n), -n)).toBe(d);
      }),
    );
  });
});
