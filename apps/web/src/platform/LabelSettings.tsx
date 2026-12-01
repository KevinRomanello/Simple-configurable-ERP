import { useState } from "react";
import { platformApi } from "./api";
import { useMe } from "./auth";
import { useLabels } from "./labels";
import type { LabelValue } from "./types";
import { CommitInput } from "../core/CommitInput";
import { Swatches } from "../core/Swatches";
import { Tag } from "../core/Tag";
import { DataTable, Panel, type Column } from "../core/ui";
import { useAction } from "../core/useAction";
import { useSaving } from "../core/useSaving";

// Where the labels are chosen in Settings (docs/etichette.md): the colour beside each entry of a list, and the states with their names.

/** The colour of a value, as its label: an admin presses it and chooses among the ones of the palette. */
function ColorPick({ kind, valueKey, name, none }: { kind: string; valueKey: string; name: string; /** What no choice means. */ none: string }) {
  const act = useAction();
  const labels = useLabels();
  const { canManageSettings } = useMe().permissions;
  const [open, setOpen] = useState(false);
  const [color, save] = useSaving(labels.byKey(kind, valueKey)?.color ?? null, (next: string | null) => act(() => platformApi.setLabel(kind, valueKey, { color: next })));
  const shown = color ? <Tag color={color}>{name}</Tag> : <span className="muted">{none}</span>;
  if (!canManageSettings) return shown;
  const choose = (next: string | null) => {
    setOpen(false);
    void save(next);
  };
  return (
    <>
      <button type="button" className="edit-cell" aria-expanded={open} aria-label={`Change the colour of ${name}`} onClick={() => setOpen(!open)}>{shown}</button>
      {open && <Swatches colors={labels.colors} value={color} name={name} none={none} onChoose={choose} />}
    </>
  );
}

/** The COLOUR column of a list of Settings. */
export const colorColumn = <T extends { id: number }>(kind: string, nameOf: (row: T) => string): Column<T> => ({
  key: "color",
  header: "COLOUR",
  cell: (row) => <ColorPick kind={kind} valueKey={String(row.id)} name={nameOf(row)} none="No colour" />,
});

interface StateRow {
  kind: string;
  /** The title of its kind, on the first of its values. */
  title: string;
  value: LabelValue;
}

/** The states the site shows as labels (admins): they are worked out by the site, so only what they are called and their colour can change. */
export function StatesPanel() {
  const act = useAction();
  const labels = useLabels();
  const rows = labels.states.flatMap((k) => k.values.map((value, i): StateRow => ({ kind: k.kind, title: i === 0 ? k.title : "", value })));
  const columns: Column<StateRow>[] = [
    { key: "kind", header: "WHAT", cell: (r) => <strong>{r.title}</strong> },
    {
      key: "name",
      header: "NAME",
      cell: (r) => (
        <CommitInput value={r.value.name ?? ""} label={`Name of ${r.value.name}`} onCommit={(name) => act(() => platformApi.setLabel(r.kind, r.value.key, { name: name || null }))} />
      ),
    },
    { key: "color", header: "COLOUR", cell: (r) => <ColorPick kind={r.kind} valueKey={r.value.key} name={r.value.name ?? ""} none="Default" /> },
  ];
  return (
    <Panel title="States" help={<>
        <p>The states the site works out by itself (a purchase that is pending, a line to pay…): what they are called and their colour, everywhere they are shown. Emptying a name puts back the one it started with.</p>
        <p>The colours of the lists (categories, priorities, payment methods, places…) are chosen in their own list, in the other sections.</p>
      </>}>
      <DataTable title="States" columns={columns} rows={rows} rowKey={(r) => `${r.kind} ${r.value.key}`} />
    </Panel>
  );
}
