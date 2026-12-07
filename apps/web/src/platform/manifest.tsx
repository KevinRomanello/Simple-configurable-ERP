// What a module or a bridge tells the site about itself (docs/moduli-architettura.md, §7.2): its pages, its groups and entries of the
// menu, its sections of Settings. App.tsx hands the list to the platform; the pages, the menu and Settings are built from the manifests
// that are on. A module the server says is off (Settings › App › Modules) is left out, and so is a bridge with one of its modules off.
import type { IconDefinition } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import type { QueryClient } from "@tanstack/react-query";
import { createContext, useContext, useMemo, type ComponentType, type ReactNode } from "react";
import { matchPath, NavLink } from "react-router";
import type { Fill } from "../core/slots";
import { useMe } from "./auth";
import { moduleOn } from "./modules";
import type { Me } from "./types";

/** A page: its address, written as a Route of react-router takes it, and what it shows. */
export interface PageRoute {
  path: string;
  element: ReactNode;
  /**
   * How the page depends on the season, one for the whole site (docs/stagioni-anni-fiscali-e-macchine.md). "chosen": it shows that season,
   * so the season is chosen in its header. "used": only something in it does (the lines a payment can be tied to, the projects a movement
   * is for), so it only says so when the season is not today's. Without it, the season does not matter there.
   */
  season?: "chosen" | "used";
}

/** A group of the menu (Budget, Views, Treasury…). */
export interface MenuGroup {
  id: string;
  title: string;
  /** Its place in the menu: the groups follow the sheets of the Excel file (Budget 26-27), then the ones it does not have. */
  order: number;
  /** The beginnings of the addresses of its pages: the group of the page you are on opens by itself. */
  paths: string[];
  /** Whether the person sees the group. It is called as a hook, so it may ask the server (the Registry does). Without it, everyone does. */
  useShown?: (me: Me) => boolean;
}

/** An entry of the menu, in a group of its own module or of another one (TO PAY, of a bridge, is in the Treasury group). */
export interface MenuEntry {
  group: string;
  /** Its place in the group. */
  order: number;
  /** Who sees it, among those who see the group. Without it, all of them. */
  shown?: (me: Me) => boolean;
  /** The beginnings of the addresses of its pages that the group's own do not cover: they open the group too. */
  paths?: string[];
  /** A `MenuLink`, or a component that draws several (the areas of the budget, the tables of the registry). */
  element: ReactNode;
}

/** The lists of the core that a section of a module shows (the seasons and the VAT rates in Budget, the categories in Inventory). */
export type CoreList = "seasons" | "vatRates" | "categories";

/** A section of Settings: its tab and its address (`/settings/<key>`), who may use it, and what it shows. */
export interface SettingsSection {
  key: string;
  label: string;
  /** Its place among the tabs. */
  order: number;
  allowed: (me: Me) => boolean;
  Content: ComponentType;
  /** The lists of the core it shows: while no section that is on shows one, it is in Settings › App (docs/impostazioni.md). */
  shows?: CoreList[];
}

/**
 * A part of HOME, the first page of the site: a tile of «To do» (a `HomeTodo`, nothing when there is nothing to do) or a section under
 * them (a `Panel`, drawn as a tile too).
 * Each module and bridge brings its own, and says who sees it: whoever opens the site finds their own work.
 */
export interface HomePart {
  key: string;
  place: "todo" | "section";
  /** Its place among the parts of the same kind. */
  order: number;
  /** Its place on a phone, where the sections are one under the other and the workshop comes first. Without it, `order`. */
  phoneOrder?: number;
  /** How much of the row a section takes: a wide and a narrow one share it (and either takes it all when alone). Default: all. */
  size?: "wide" | "narrow";
  /** Who sees it. Without it, everyone. */
  shown?: (me: Me) => boolean;
  element: ReactNode;
}

/** Something found by the quick search (Ctrl+K): its name, where it is, and its page. */
export interface Found {
  key: string;
  label: string;
  detail?: string;
  to: string;
}

/** What a module looks through in the quick search, and how; it asks only when the person has typed something. */
export interface Finder {
  key: string;
  title: string;
  order: number;
  find: (text: string, queryClient: QueryClient) => Promise<Found[]>;
}

export interface Manifest {
  key: string;
  /** For a bridge, the modules it joins: it is on only while all of them are (the server says so in GET /api/me). The platform needs none. */
  needs?: string[];
  routes?: PageRoute[];
  /** Pages outside the sign-in (the public forms of the registry). */
  openRoutes?: PageRoute[];
  menuGroups?: MenuGroup[];
  menu?: MenuEntry[];
  settings?: SettingsSection[];
  /** What it puts in the slots of the pages of others (docs/moduli-architettura.md, §7.4): a bridge fills those of its two modules. */
  fills?: Fill[];
  /** What it puts on the first page of the site (HOME). */
  home?: HomePart[];
  /** What the quick search (Ctrl+K) looks through. */
  finders?: Finder[];
}

/** Whether a manifest is on for this site, as the server says (GET /api/me): a module that is not off, a bridge that is on, the platform always. */
export function manifestOn(manifest: Manifest, me: Pick<Me, "modules" | "bridges">): boolean {
  if (manifest.needs === undefined) return moduleOn(me, manifest.key);
  return manifest.needs.length === 0 || me.bridges[manifest.key] === true;
}

export const byOrder = (a: { order: number }, b: { order: number }) => a.order - b.order;

const Manifests = createContext<Manifest[]>([]);

/** Hands every manifest of the site to the pages below it (App.tsx). */
export const ManifestsProvider = Manifests.Provider;

/** How the page at an address depends on the season (`PageRoute.season`), by the manifests that are on. */
export function seasonOfPage(manifests: Manifest[], pathname: string): PageRoute["season"] {
  return manifests.flatMap((m) => m.routes ?? []).find((route) => matchPath(`/${route.path}`, pathname))?.season;
}

/** The manifests that are on for this site. */
export function useManifests(): Manifest[] {
  const me = useMe();
  const all = useContext(Manifests);
  return useMemo(() => all.filter((manifest) => manifestOn(manifest, me)), [all, me]);
}

/** A link of the menu. `end`: it is lit only for its own page, not for the pages below it (INVENTORY next to PENDING). */
export function MenuLink({ to, icon, end, children }: { to: string; icon: IconDefinition; end?: boolean; children: string }) {
  return (
    <NavLink to={to} end={end} className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
      <FontAwesomeIcon icon={icon} fixedWidth />
      {children}
    </NavLink>
  );
}
