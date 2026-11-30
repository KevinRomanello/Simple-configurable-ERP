import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { budgetApi } from "./api";
import { platformApi } from "../../platform/api";
import { useMe } from "../../platform/auth";
import { HomeTodo } from "../../platform/home";
import { useSeason } from "../../platform/season";
import { money } from "../../core/format";
import { DataTable, Panel, type Column } from "../../core/ui";
import type { Totals } from "../../core/calcTypes";

type AreaRow = Totals["blocks"][number]["rows"][number];

/** The areas with what they cost, expected and actual: a user's own (all of them for whoever keeps none, or all). */
export function HomeAreas() {
  const me = useMe();
  const season = useSeason();
  const areas = useQuery({ queryKey: ["areas"], queryFn: platformApi.areas });
  const totals = useQuery({ queryKey: ["totals", "season", String(season?.id ?? "")], queryFn: () => budgetApi.totals(season!.id), enabled: season !== undefined });
  const all = totals.data?.blocks.find((b) => b.block === "ALL")?.rows;
  const mine = areas.data?.filter((area) => me.areaIds.includes(area.id)).map((area) => area.code) ?? [];
  const own = me.role === "pm" && mine.length > 0;
  const pages = new Set(areas.data?.filter((area) => !area.derived).map((area) => area.code));
  const columns: Column<AreaRow>[] = [
    { key: "area", header: "AREA", sort: (r) => r.areaName, cellClass: () => "bold", cell: (r) => (pages.has(r.areaCode) ? <Link to={`/budget/${r.areaCode}`}>{r.areaName}</Link> : r.areaName) },
    { key: "estimate", header: "EXPECTED OUTFLOW", num: true, sort: (r) => r.estimateOutflowCents, cell: (r) => money(r.estimateOutflowCents) },
    { key: "actual", header: "ACTUAL OUTFLOW", num: true, sort: (r) => r.actualOutflowCents, cell: (r) => money(r.actualOutflowCents) },
  ];
  return (
    <Panel title={own ? "Your areas" : "Areas"} actions={<Link to="/total/season" className="item-link">TOTAL</Link>}>
      <DataTable title="Areas" columns={columns} rows={areas.data && all?.filter((r) => !own || mine.includes(r.areaCode))} rowKey={(r) => r.areaCode} empty="Nothing in the budget yet" />
    </Panel>
  );
}

/** The money that was expected by now and has not come. */
export function LateInflows() {
  const inflows = useQuery({ queryKey: ["inflows", "estimate"], queryFn: () => budgetApi.inflows("estimate") });
  const late = inflows.data?.filter((i) => i.late) ?? [];
  return <HomeTodo count={late.length} label={late.length === 1 ? "expected inflow is late" : "expected inflows are late"} detail={late.slice(0, 3).map((i) => i.sourceName).join(", ")} to="/cash-flow" />;
}
