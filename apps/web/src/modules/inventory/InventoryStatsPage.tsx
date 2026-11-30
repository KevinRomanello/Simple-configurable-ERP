import type { StatsRow } from "@erp/calc";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { inventoryApi } from "./api";
import type { StatsResult } from "./types";
import { BarsChart } from "../../core/BarsChart";
import { Chips } from "../../core/Chips";
import { PriceSelector } from "./PriceSelector";
import { DataTable, PageHeader, Panel, type Column } from "../../core/ui";
import { date, money } from "../../core/format";
import { usePrice } from "./price";
import { useProjects } from "./projects";

const BY: { value: StatsResult["by"]; label: string }[] = [
  { value: "project", label: "By project" },
  { value: "area", label: "By area" },
  { value: "category", label: "By category" },
  { value: "location", label: "By place" },
  { value: "car", label: "By car" },
];

type Amount = "boughtCents" | "pendingCents" | "usedCents" | "stockCents";

/** The amounts, in the order of the table; which of them mean something depends on the cut (below). */
const AMOUNTS: { key: Amount; header: string; series: string }[] = [
  { key: "boughtCents", header: "BOUGHT", series: "Bought" },
  { key: "pendingCents", header: "ON ITS WAY", series: "On its way" },
  { key: "usedCents", header: "USED", series: "Used" },
  { key: "stockCents", header: "ON THE SHELF", series: "On the shelf" },
];

/** Which amounts mean something for each cut: stock cannot be split by project, purchases cannot be split by place. */
const SHOWN: Record<StatsResult["by"], Amount[]> = {
  project: ["boughtCents", "pendingCents", "usedCents"],
  area: ["boughtCents", "pendingCents", "usedCents"],
  category: ["boughtCents", "pendingCents", "usedCents", "stockCents"],
  location: ["stockCents"],
  // what is taken from the shelf does not say which car it goes on
  car: ["boughtCents", "pendingCents"],
};

/** INVENTORY STATS: what was bought, what is on its way, what was used and what is on the shelf, cut the way you need. */
export function InventoryStatsPage() {
  const [price, setPrice] = usePrice();
  const [params, setParams] = useSearchParams();
  // the cuts by project and by area go through the projects of the budget: without it there are none
  const cuts = useProjects(false).available ? BY : BY.filter((b) => b.value !== "project" && b.value !== "area");
  const by = (cuts.find((b) => b.value === params.get("by"))?.value ?? cuts[0]!.value) as StatsResult["by"];
  const stats = useQuery({ queryKey: ["inventory-stats", by, price.basis], queryFn: () => inventoryApi.inventoryStats(by, price.basis) });
  const rows = stats.data?.rows ?? [];
  const amounts = AMOUNTS.filter((a) => SHOWN[by].includes(a.key));
  const total = (key: Amount) => rows.reduce((sum, r) => sum + r[key], 0);
  const label = cuts.find((b) => b.value === by)!.label;

  const columns: Column<StatsRow>[] = [
    { key: "label", header: by.toUpperCase(), sort: (r) => r.label, cell: (r) => r.label },
    { key: "items", header: "ITEMS", num: true, sort: (r) => r.items, cell: (r) => r.items || "" },
    ...amounts.map((a): Column<StatsRow> => ({ key: a.key, header: a.header, num: true, sort: (r) => r[a.key], cell: (r) => money(r[a.key], true) })),
  ];

  return (
    <>
      <PageHeader
        title="INVENTORY STATS"
        description={
          `${stats.data ? `The season ${stats.data.season.name}: what arrived or was used from ${date(stats.data.season.from)} to ${date(stats.data.season.to)}; the shelf is as it is today. ` : ""}` +
          "Bought is what has arrived, at the price of each arrival. On its way is what the budget bought and has not arrived. Used is what was taken from the shelf for a project, at the average price paid until then. On the shelf is valued at the average price paid. By car: the car a purchase is for (the car of its season, unless another one was chosen)."
        }
      />

      <Panel>
        <div className="toolbar">
          <Chips label="How to cut it" options={cuts} value={by} onChange={(value) => setParams({ by: value, basis: price.basis }, { replace: true })} />
          <div className="toolbar-end">
            <PriceSelector value={price} onChange={(change) => setPrice(change)} method={false} />
          </div>
        </div>

        <DataTable
          title={`Stats ${label.toLowerCase()}`}
          columns={columns}
          rows={stats.data?.rows}
          rowKey={(r) => r.key}
          empty="Nothing yet"
          footer={
            rows.length > 0 && (
              <tr className="total">
                <td>Total</td>
                <td />
                {amounts.map((a) => <td key={a.key} className="num">{money(total(a.key))}</td>)}
              </tr>
            )
          }
        />

        <BarsChart title={label} data={rows.map((r) => ({ ...r }))} xKey="label" series={amounts.map((a) => ({ key: a.key, label: a.series }))} height={280} />
      </Panel>
    </>
  );
}
