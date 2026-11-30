import type { Found } from "./manifest";

/** Whether every word typed is somewhere in these texts (capitals do not count): «brake hw» finds the brakes of HW. */
export function matches(typed: string, texts: (string | null | undefined)[]): boolean {
  const all = texts.filter(Boolean).join(" ").toLowerCase();
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  return words.length > 0 && words.every((word) => all.includes(word));
}

/** How many of each kind the quick search shows. */
export const FOUND_LIMIT = 6;

/** The pages of the menu the person sees, read from the menu itself: whatever is in it can be found (the areas, the tables of the registry). */
export function pagesOfMenu(typed: string, menu: ParentNode = document): Found[] {
  return [...menu.querySelectorAll<HTMLAnchorElement>("#sidebar a.nav-link")]
    .map((a) => ({ to: a.getAttribute("href") ?? "/", label: a.textContent?.trim() ?? "" }))
    .filter((page) => typed.trim() === "" || matches(typed, [page.label]))
    .map((page) => ({ key: page.to, ...page }));
}
