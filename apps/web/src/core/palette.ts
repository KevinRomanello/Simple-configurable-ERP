// The palette of the labels as this browser draws it (theme/tokens.css); which colours there are to choose the server says (GET /api/labels).

/** The hue of each colour, as the HSL of a screen colour counts it; grey has none. */
const HUES: Record<string, number> = { red: 0, orange: 25, amber: 42, lime: 70, green: 135, teal: 170, sky: 198, blue: 222, violet: 255, purple: 285, pink: 330 };

/** Every name of the palette: the colours, and the strong tones (`deep`) of the ones that have one. */
const NAMES = new Set(["grey", ...Object.keys(HUES), ...["grey", "red", "orange", "amber", "green", "teal", "blue", "violet"].map((c) => `deep-${c}`)]);

/** A colour for the `index`-th of a list that has none of its own: never grey, and another for the next one. */
export function startColor(index: number): string {
  const wheel = ["blue", "amber", "green", "violet", "orange", "teal", "pink", "lime", "sky", "red", "purple"];
  return wheel[((index % wheel.length) + wheel.length) % wheel.length]!;
}

/**
 * The colour of the palette nearest to one written as `#rrggbb` (the choices of a registry may come from elsewhere): by its hue, so that
 * it reads in light and in dark whatever it was. A name of the palette stays as it is; anything else is no colour.
 */
export function paletteColor(color: string | null | undefined): string | undefined {
  if (!color) return undefined;
  if (NAMES.has(color)) return color;
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(color);
  if (!hex) return undefined;
  const [r, g, b] = hex.slice(1, 4).map((part) => parseInt(part, 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const spread = max - Math.min(r, g, b);
  const lightness = max - spread / 2;
  // how much colour there is in it (the saturation of HSL)
  if (spread === 0 || spread / (1 - Math.abs(2 * lightness - 1)) < 0.25) return "grey";
  const sector = max === r ? ((g - b) / spread + 6) % 6 : max === g ? (b - r) / spread + 2 : (r - g) / spread + 4;
  const hue = sector * 60;
  const distance = (h: number) => Math.min(Math.abs(h - hue), 360 - Math.abs(h - hue));
  return Object.entries(HUES).sort(([, x], [, y]) => distance(x) - distance(y))[0]![0];
}
