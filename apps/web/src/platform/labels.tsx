import { useQuery } from "@tanstack/react-query";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { platformApi } from "./api";
import type { LabelsView, LabelValue } from "./types";
import type { Choice } from "../core/SearchSelect";
import { Tag } from "../core/Tag";

// The labels of the site (docs/etichette.md): the names of the states and the colours of every value an admin coloured. They are read
// once, here, and every page asks this: a table of hundreds of rows does not ask the server, nor the cache, for each of them.

export interface Labels {
  /** The colours there are to choose. */
  colors: string[];
  /** What the site calls and how it colours a value, by what the rows that use it hold; nothing for an entry of a list without a colour. */
  of: (kind: string, ref: string) => LabelValue | undefined;
  /** The same, by what names the value to change it (the id of an entry, the state). */
  byKey: (kind: string, key: string) => LabelValue | undefined;
  /** The states with their values, as Settings lists them. */
  states: LabelsView["kinds"];
  /** The values of a state, in their order, to choose from. */
  fixed: (kind: string) => Choice[];
  /** An entry of a list to choose: its colour is the one of the label. */
  choice: (kind: string, value: string, label: string) => Choice;
}

export function labelsOf(view: LabelsView | undefined): Labels {
  const byKind = new Map((view?.kinds ?? []).map((k) => [k.kind, new Map(k.values.map((v) => [v.ref, v]))]));
  const of = (kind: string, ref: string) => byKind.get(kind)?.get(ref);
  return {
    colors: view?.colors ?? [],
    of,
    byKey: (kind, key) => view?.kinds.find((k) => k.kind === kind)?.values.find((v) => v.key === key),
    states: (view?.kinds ?? []).filter((k) => k.fixed),
    fixed: (kind) => [...(byKind.get(kind)?.values() ?? [])].map((v) => ({ value: v.ref, label: v.name ?? v.ref, color: v.color })),
    choice: (kind, value, label) => ({ value, label, color: of(kind, value)?.color }),
  };
}

const LabelsContext = createContext<Labels>(labelsOf(undefined));

/** Reads the labels for the pages below it (the Shell does it). */
export function LabelsProvider({ children }: { children: ReactNode }) {
  const view = useQuery({ queryKey: ["labels"], queryFn: platformApi.labels });
  const labels = useMemo(() => labelsOf(view.data), [view.data]);
  return <LabelsContext.Provider value={labels}>{children}</LabelsContext.Provider>;
}

export const useLabels = () => useContext(LabelsContext);

/** The entries of a list to choose from, with their colours, after an empty one. */
export const choicesWithNone = (labels: Labels, kind: string, entries: { value: string; label: string }[]): Choice[] => [
  { value: "", label: "—" },
  ...entries.map((e) => labels.choice(kind, e.value, e.label)),
];

/**
 * A value as its label. `name` is what an entry of a list is called (the list's own name); a state has its name in the label itself,
 * and shows nothing until it is read.
 */
export function Label({ kind, value, name, title }: { kind: string; value: string | number | null | undefined; name?: string; title?: string }) {
  const labels = useLabels();
  if (value === null || value === undefined || value === "") return null;
  const found = labels.of(kind, String(value));
  return <Tag color={found?.color} title={title}>{name ?? found?.name}</Tag>;
}
