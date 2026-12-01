import { describe, expect, it } from "vitest";
import { choicesWithNone, labelsOf } from "./labels";
import type { LabelsView } from "./types";

const view: LabelsView = {
  colors: ["red", "deep-red"],
  kinds: [
    { kind: "arrival", title: "The arrival of a purchase", fixed: true, values: [{ key: "ordered", ref: "ordered", name: "Pending", color: "amber" }] },
    { kind: "category", title: "Categories", fixed: false, values: [{ key: "7", ref: "Components", name: null, color: "blue" }, { key: "8", ref: "Asset", name: null, color: null }] },
  ],
};

describe("the labels of the site", () => {
  it("are found by what the rows hold, and by what names them to change them", () => {
    const labels = labelsOf(view);
    expect(labels.of("category", "Components")).toMatchObject({ key: "7", color: "blue" });
    expect(labels.byKey("category", "7")).toMatchObject({ ref: "Components" });
    expect([labels.of("category", "Nothing"), labels.of("nothing", "Components")]).toEqual([undefined, undefined]);
    expect(labels.states.map((k) => k.kind)).toEqual(["arrival"]);
  });

  it("are choices with their colour, after an empty one", () => {
    const choices = choicesWithNone(labelsOf(view), "category", [{ value: "Components", label: "Components" }, { value: "Asset", label: "Asset" }]);
    expect(choices.map((c) => [c.value, c.label, c.color])).toEqual([["", "—", undefined], ["Components", "Components", "blue"], ["Asset", "Asset", null]]);
    expect(labelsOf(view).fixed("arrival").map((c) => [c.value, c.label, c.color])).toEqual([["ordered", "Pending", "amber"]]);
  });

  it("can be coloured from the menu only by who may, and only when they are in the list", () => {
    expect(labelsOf(view).choice("category", "Asset", "Asset").recolor).toBeUndefined();
    const saved: unknown[] = [];
    const labels = labelsOf(view, (...colour) => void saved.push(colour));
    const asset = labels.choice("category", "Asset", "Asset").recolor!;
    expect([asset.colors, asset.none]).toEqual([["red", "deep-red"], "No colour"]);
    asset.save("red");
    labels.fixed("arrival")[0]!.recolor!.save(null);
    expect(saved).toEqual([["category", "8", "red"], ["arrival", "ordered", null]]); // by its id, not by its name
    expect(labels.choice("category", "Nothing", "Nothing").recolor).toBeUndefined();
  });
});
