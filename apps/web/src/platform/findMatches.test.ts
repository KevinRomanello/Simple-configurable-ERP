import { describe, expect, it } from "vitest";
import { matches } from "./findMatches";

describe("the quick search", () => {
  it("finds what has every word typed, in any order and whatever the capitals", () => {
    expect(matches("brake HW", ["Brake pads", null, "hw"])).toBe(true);
    expect(matches("hw bra", ["Brake pads", "HW"])).toBe(true);
    expect(matches("brake sw", ["Brake pads", "HW"])).toBe(false);
  });

  it("finds nothing while nothing is typed", () => {
    expect(matches("  ", ["Brake pads"])).toBe(false);
  });
});
