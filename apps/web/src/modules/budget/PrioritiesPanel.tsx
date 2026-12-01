import { useQuery } from "@tanstack/react-query";
import { budgetApi } from "./api";
import type { PriorityRow } from "./types";
import { colorColumn } from "../../platform/LabelSettings";
import { CommitInput } from "../../core/CommitInput";
import { DeleteButton } from "../../core/ListButtons";
import { QuickAdd, usedBy } from "../../core/QuickAdd";
import { DataTable, Panel, type Column } from "../../core/ui";
import { useAction } from "../../core/useAction";

/** The priorities of the lines, a list of the budget (admins): their order is what they mean. */
export function PrioritiesPanel() {
  const act = useAction();
  const priorities = useQuery({ queryKey: ["priority-list"], queryFn: budgetApi.priorityList });
  const columns: Column<PriorityRow>[] = [
    { key: "name", header: "PRIORITY", cell: (p) => <CommitInput value={p.name} label={`Name of ${p.name}`} onCommit={(name) => name !== "" && act(() => budgetApi.renamePriority(p.id, name))} /> },
    colorColumn<PriorityRow>("priority", (p) => p.name),
    usedBy<PriorityRow>(),
    { key: "delete", header: "", num: true, cell: (p) => <DeleteButton label={p.name} usedBy={p.usedBy} onDelete={() => act(() => budgetApi.deletePriority(p.id))} /> },
  ];
  return (
    <Panel title="Priorities" help={<>The priorities a line can have, the highest first. Renaming one renames it on every line.</>}>
      <DataTable title="Priorities" columns={columns} rows={priorities.data} rowKey={(p) => p.id} empty="No priorities" reorder={{ label: (p) => p.name, onOrder: (ids) => act(() => budgetApi.orderPriorities(ids)) }} />
      <QuickAdd id="new-priority" noun="priority" label="Name" onAdd={(name) => act(() => budgetApi.createPriority(name))} />
    </Panel>
  );
}
