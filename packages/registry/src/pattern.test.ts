import { describe, expect, it } from "vitest";
import { openRegistry } from "./compute";
import { evaluateFormula, parseFormula } from "./formula";
import { slowPattern } from "./pattern";

describe("patterns that could block the server", () => {
  it("lets the patterns of everyday checks through", () => {
    for (const ok of [
      "^[A-Z]{6}\\d{2}[A-Z]\\d{2}[A-Z]\\d{3}[A-Z]$", // a fiscal code
      "^\\+?\\d{6,15}$", // a phone number
      "^[^@\\s]+@[^@\\s]+\\.[a-z]{2,}$", // an email
      "^\\d{5}$", // a postcode
      "^(\\+39)?\\d+$",
      "^[a-z]+(-[a-z]+)?$",
      "(cat|dog)",
      "^\\(\\d+\\)$",
      "[(+*)]+",
    ]) expect(slowPattern(ok), ok).toBeNull();
  });

  it("refuses a repetition inside a repetition, a repeated choice, a back-reference", () => {
    for (const slow of ["(a+)+$", "(a*)*", "([a-z]+)*@", "(.*a){10}", "^(([a-z])+.)+[A-Z]([a-z])+$", "(a|aa)+", "(x|y)*z", "(a)\\1", "(?<x>a)\\k<x>", "((ab)*c)+", "(a?a?)+a$", "(a?b?)*$"]) {
      expect(slowPattern(slow), slow).not.toBeNull();
    }
  });

  it("sees a repetition written with an escape or with braces, and reads classes of characters as one character", () => {
    for (const slow of ["(\\d+)+$", "(\\w{2,})*", "(a{2,10})+", "([^\"]+)+", "((ab)+c)*"]) expect(slowPattern(slow), slow).not.toBeNull();
    for (const ok of ["[]a]+", "[^]]+", "^[\\]x]+$", "^(abc)+$", "((ab)c)+", "(ab)(cd)+", "\\(a\\)+", "^[a-z]{2,10}$"]) expect(slowPattern(ok), ok).toBeNull();
  });

  it("says which kind of pattern it refuses", () => {
    expect(slowPattern("(a+)+")).toContain("repetition inside a repetition");
    expect(slowPattern("(a|b)+")).toContain("repeated choice");
    expect(slowPattern("(a)\\1")).toContain("back-reference");
  });

  it("a formula whose pattern comes from a value does not run a slow one: it gives an error, at once", () => {
    const reg = openRegistry({ tables: [], fields: [], views: [], records: [], links: [], files: [], users: [], settings: { peopleTableId: null, emailFieldId: null }, today: "2026-12-13", now: "2026-12-13T10:00:00.000Z" });
    const node = parseFormula('REGEX_MATCH({#1}, {#2})');
    const values: Record<string, string> = { "#1": "a".repeat(40) + "!", "#2": "(a+)+$" };
    const start = Date.now();
    const result = evaluateFormula(node, (ref) => values[ref] ?? null, { today: reg.snapshot.today, now: reg.snapshot.now });
    expect(Date.now() - start).toBeLessThan(100);
    expect(String(result)).not.toBe("1");
  });
});
