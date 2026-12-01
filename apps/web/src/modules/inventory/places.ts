import type { Choice } from "../../core/SearchSelect";
import type { Labels } from "../../platform/labels";

/** The places to choose from, by code, with the colour of their label (which knows a place by its name). */
export const placeChoices = (labels: Labels, places: { code: string; label: string }[]): Choice[] =>
  places.map((p) => ({ value: p.code, label: p.label, color: labels.of("location", p.label)?.color }));
