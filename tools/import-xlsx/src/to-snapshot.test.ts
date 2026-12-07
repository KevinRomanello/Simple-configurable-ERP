import { describe, expect, it } from "vitest";
import { parseSponsorOption, slug, unitPriceE4 } from "./to-snapshot";

describe("parseSponsorOption", () => {
  it("reads all nine options of the sheet's dropdown", () => {
    const expected: [string, string, number][] = [
      ["Total sponsorized without VAT", "total", 0],
      ["Total sponsorized with VAT (11%)", "total", 11],
      ["Total sponsorized with VAT (22%)", "total", 22],
      ["Partially sponsorized without VAT", "none", 0],
      ["Partially sponsorized with VAT (11%)", "none", 11],
      ["Partially sponsorized with VAT (22%)", "none", 22],
      ["No sponsorized without VAT", "none", 0],
      ["No sponsorized with VAT (11%)", "none", 11],
      ["No sponsorized with VAT (22%)", "none", 22],
    ];
    for (const [text, type, rate] of expected) {
      expect(parseSponsorOption(text)).toEqual({ type, rate });
    }
  });

  it("rejects text that is not one of the options", () => {
    expect(parseSponsorOption("TRUE")).toBeNull();
  });
});

describe("unitPriceE4", () => {
  it("takes the sheet's partial sponsor off the price, spread over the units", () => {
    expect(unitPriceE4("Partially sponsorized with VAT (22%)", 1000, 1, 400)).toBe(6_000_000);
    expect(unitPriceE4("Partially sponsorized without VAT", 100, 3, 100)).toBe(666_667);
    expect(unitPriceE4("No sponsorized with VAT (22%)", 1000, 1, 400)).toBe(10_000_000);
    expect(unitPriceE4("Partially sponsorized without VAT", 100, 0, 100)).toBe(1_000_000);
  });
});

describe("slug", () => {
  it("makes the area codes used by the seed", () => {
    expect(slug("MT + DMT")).toBe("mt-dmt");
    expect(slug("SW")).toBe("sw");
  });
});
