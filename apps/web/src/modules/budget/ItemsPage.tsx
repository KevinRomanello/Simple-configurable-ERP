import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { budgetApi } from "./api";
import { platformApi } from "../../platform/api";
import type { ItemsView } from "../../core/calcTypes";
import { SearchSelect } from "../../core/SearchSelect";
import { DataTable, PageHeader, Panel, type Column } from "../../core/ui";
import { Label, useLabels } from "../../platform/labels";
import { AnalysisTabs } from "./viewTabs";
import { date, money } from "../../core/format";

type ItemLine = ItemsView["rows"][number];

const bold = () => "bold";

const columnsOf = (priorities: string[]): Column<ItemLine>[] => [
  { key: "area", header: "AREA", sort: (r) => r.areaName, cellClass: bold, cell: (r) => r.areaName },
  { key: "project", header: "PROJECT", sort: (r) => r.projectName, cellClass: bold, cell: (r) => r.projectName },
  { key: "item", header: "ITEM", sort: (r) => r.item, cell: (r) => r.item },
  { key: "category", header: "CATEGORY", sort: (r) => r.category, cell: (r) => <Label kind="category" value={r.category} name={r.category} /> },
  {
    key: "priority",
    header: "PRIORITY",
    sort: (r) => (r.priority === null ? null : priorities.indexOf(r.priority)),
    cell: (r) => <Label kind="priority" value={r.priority} name={r.priority ?? undefined} />,
  },
  { key: "estOutflow", header: "EXPECTED OUTFLOW", num: true, sort: (r) => r.estimate.outflowCents, cell: (r) => money(r.estimate.outflowCents) },
  { key: "estFund", header: "EXPECTED CASH FROM", sort: (r) => r.estimate.fundName, cell: (r) => r.estimate.fundName },
  { key: "estSupplier", header: "EXPECTED BOUGHT FROM", sort: (r) => r.estimate.supplierName, cell: (r) => r.estimate.supplierName },
  { key: "estDate", header: "EXPECTED BUY DATE", sort: (r) => r.estimate.purchaseDate, cell: (r) => date(r.estimate.purchaseDate) },
  { key: "actOutflow", header: "ACTUAL OUTFLOW", num: true, sort: (r) => r.actual.outflowCents, cell: (r) => money(r.actual.outflowCents) },
  { key: "actFund", header: "ACTUAL CASH FROM", sort: (r) => r.actual.fundName, cell: (r) => r.actual.fundName },
  { key: "actSupplier", header: "ACTUAL BOUGHT FROM", sort: (r) => r.actual.supplierName, cell: (r) => r.actual.supplierName },
  { key: "actDate", header: "ACTUAL BUY DATE", sort: (r) => r.actual.purchaseDate, cell: (r) => date(r.actual.purchaseDate) },
];

/** CATEGORY ANALYSES: a read-only list of the items, filtered by category and priority. */
export function ItemsPage() {
  const categories = useQuery({ queryKey: ["categories"], queryFn: platformApi.categories });
  const priorities = useQuery({ queryKey: ["priorities"], queryFn: budgetApi.priorities });
  const labels = useLabels();
  const [selected, setSelected] = useState<string[]>([]);
  const [priority, setPriority] = useState<string>("all");

  const query = new URLSearchParams({ categories: selected.join(","), priority }).toString();
  const items = useQuery({ queryKey: ["items", query], queryFn: () => budgetApi.items(query) });

  const toggle = (category: string) =>
    setSelected((current) => (current.includes(category) ? current.filter((c) => c !== category) : [...current, category]));

  return (
    <>
      <PageHeader title="ANALYSES" description="Spending per item, by category. Items without a category are not listed here." tabs={<AnalysisTabs />} />

      <Panel>
        <div className="toolbar">
          <div className="toggle-row" role="group" aria-label="Categories">
            <button type="button" className={`chip${selected.length === 0 ? " on" : ""}`} onClick={() => setSelected([])}>
              All Categories
            </button>
            {categories.data?.map((c) => (
              <button key={c} type="button" className={`chip${selected.includes(c) ? " on" : ""}`} aria-pressed={selected.includes(c)} onClick={() => toggle(c)}>
                {c}
              </button>
            ))}
          </div>
          <div className="toolbar-end">
            <SearchSelect
              label="Priority"
              value={priority}
              onChange={setPriority}
              choices={[{ value: "all", label: "All priorities" }, ...(priorities.data ?? []).map((p) => labels.choice("priority", p, p))]}
            />
          </div>
        </div>

        {/* the oldest expected buy date first, until a header is clicked */}
        <DataTable
          title="Category analyses"
          columns={columnsOf(priorities.data ?? [])}
          rows={items.data?.rows}
          rowKey={(r) => r.lineId}
          initialSort={{ key: "estDate", direction: 1 }}
          empty="No items found for the selected filters."
        />
      </Panel>
    </>
  );
}
