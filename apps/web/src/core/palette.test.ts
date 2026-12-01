import { describe, expect, it } from "vitest";
import { paletteColor } from "./palette";

describe("the colour of the palette for a colour written elsewhere", () => {
  it("is the one of the same hue, strong or pale", () => {
    expect(["#f87171", "#fbbf24", "#4ade80", "#2dd4bf", "#38bdf8", "#a78bfa"].map(paletteColor)).toEqual(["red", "amber", "green", "teal", "sky", "violet"]);
    expect(["#cfdffe", "#ffdce5", "#d1f7c4"].map(paletteColor)).toEqual(["blue", "pink", "green"]);
    expect(paletteColor("#FF0004")).toBe("red"); // the end of the circle is its beginning
  });

  it("is grey for what has no hue, or hardly any", () => {
    expect(["#eeeeee", "#94a3b8", "#000000", "#ffffff"].map(paletteColor)).toEqual(["grey", "grey", "grey", "grey"]);
  });

  it("keeps a name of the palette, and takes nothing else", () => {
    expect([paletteColor("teal"), paletteColor("grey"), paletteColor("deep-red"), paletteColor("deep-lime"), paletteColor("tomato"), paletteColor(""), paletteColor(undefined)]).toEqual(["teal", "grey", "deep-red", undefined, undefined, undefined, undefined]);
  });
});
