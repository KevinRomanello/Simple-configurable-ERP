import { describe, expect, it } from "vitest";
import { parseIds } from "./browserIds";

describe("parseIds", () => {
  it("reads a saved list, and anything else is an empty one", () => {
    expect(parseIds("[3,1,2]")).toEqual([3, 1, 2]);
    expect(parseIds(null)).toEqual([]);
    expect(parseIds("not json")).toEqual([]);
    expect(parseIds('{"a":1}')).toEqual([]);
    expect(parseIds('[1,"2",null,2.5,3]')).toEqual([1, 3]);
  });
});
