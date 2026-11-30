import { createContext, type ReactNode } from "react";

/**
 * What the pages below it are about, beside their title (the season): the same thing for all of them, set once by the frame of the site
 * and drawn by `PageHeader`, so no page has to know about it.
 */
export const PageScope = createContext<ReactNode>(null);
