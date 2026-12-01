import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// tokens.css has the dark colours twice: for a system that is dark (a media query) and for a person who chose dark (an attribute).
// CSS cannot share a rule between the two, so this says they never differ. docs/stile-interfaccia.md
const css = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");

/** The declarations of the first rule with this selector, as "name: value" lines. */
function declarations(selector: string): string[] {
  const start = css.indexOf(selector);
  expect(start, `the rule ${selector}`).toBeGreaterThan(-1);
  const body = css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
  return body.replace(/\/\*[\s\S]*?\*\//g, "").split(";").map((d) => d.trim().replace(/\s+/g, " ")).filter(Boolean);
}

describe("the dark tokens", () => {
  const forSystem = declarations(':root:not([data-theme="light"]):not([data-theme="dark"])');
  const chosen = declarations(':root[data-theme="dark"]');

  it("are the same whether the system is dark or the person chose dark", () => {
    expect(chosen).toEqual(forSystem);
    expect(chosen.length).toBeGreaterThan(40);
  });

  it("start by switching the browser to its dark parts (scrollbars, form controls)", () => {
    expect(chosen[0]).toBe("color-scheme: dark");
  });

  it("have a value for every colour of the light theme, except the yellow of the brand and the text on it, which are the same in both", () => {
    const colours = (list: string[]) => list.filter((d) => d.startsWith("--") && /#/.test(d)).map((d) => d.split(":")[0]!);
    const missing = colours(declarations(":root")).filter((name) => !colours(chosen).includes(name));
    // a new colour that is only in the light block makes this fail: say here that it is the same in both, or give it a dark value
    expect(missing.sort()).toEqual(["--on-primary", "--on-primary-negative", "--on-primary-positive", "--primary-default"]);
  });
});

describe("the colours of the labels", () => {
  const value = (selector: string, name: string) => declarations(selector).find((d) => d.startsWith(`${name}:`))!.split(": ")[1]!;
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const contrast = (a: string, b: string) => {
    const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
    return (high! + 0.05) / (low! + 0.05);
  };
  const names = declarations(":root").map((d) => /^--label-([a-z-]+):/.exec(d)?.[1]).filter((n) => n !== undefined && !n.endsWith("-text"));

  it("read on their own text, in light and in dark", () => {
    expect(names).toHaveLength(20);
    for (const selector of [":root", ':root[data-theme="dark"]']) {
      for (const name of names) expect([name, contrast(value(selector, `--label-${name}`), value(selector, `--label-${name}-text`)) >= 4.5]).toEqual([name, true]);
    }
  });

  it("have a pill each (theme/components.css)", () => {
    const components = readFileSync(new URL("./components.css", import.meta.url), "utf8");
    expect(names.filter((name) => !components.includes(`.pill.c-${name} `))).toEqual([]);
  });
});
