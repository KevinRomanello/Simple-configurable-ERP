import type { MouseEvent } from "react";

/**
 * The click on a whole row or heading that opens something, the same everywhere: what is inside it and has a click of its own (a link, a
 * button, a box, a list or a picture drawn over the page) keeps it, and selecting text to copy it is not a click.
 */
export const rowClick = (open: () => void) => (e: MouseEvent) => {
  const target = e.target as Element;
  if (!e.currentTarget.contains(target) || target.closest("a, button, input, select, textarea, label")) return;
  if (window.getSelection()?.toString()) return;
  open();
};
