import { createContext, useContext } from "react";

/** What the panel of an action tells its contents: where the ⓘ of what is in it goes (beside the title of the panel), when it has a place for it. */
export interface ActionFrame {
  info: HTMLElement | null;
}

/**
 * Set inside the panel of an action (`RowAction`) or a big popup (`Peek`). A box drawn there (`Panel`, `FormPanel`) does not draw
 * its own frame and title: the panel has them already, and a box inside a box is noise. The pages do not know about it: it is the
 * panel that tells its contents.
 */
export const InAction = createContext<ActionFrame | null>(null);

export const useInAction = () => useContext(InAction);
