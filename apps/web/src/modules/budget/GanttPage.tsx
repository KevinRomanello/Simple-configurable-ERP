import { useQuery } from "@tanstack/react-query";
import { Fragment, useState, type ReactNode } from "react";
import { useParams } from "react-router";
import { budgetApi } from "./api";
import type { Gantt, Phase } from "../../core/calcTypes";
import { BarsChart } from "../../core/BarsChart";
import { Chips } from "../../core/Chips";
import { blockTitle } from "./blocks";
import { money, month } from "../../core/format";
import { TableBox } from "../../core/ExportBlocks";
import { SortTh } from "../../core/SortTh";
import { Loading, Message, PageHeader, Panel, Table, Tabs } from "../../core/ui";
import { useBrowserChoice } from "../../core/useBrowserChoice";
import { GanttTabs } from "./viewTabs";
import { useSort } from "../../core/sort";

type ProjectRow = Gantt["blocks"][number]["areas"][number]["rows"][number];
type FundRow = Gantt["teamFund"]["rows"][number];

/** EXPECTED GANTT / ACTUAL GANTT: outflows per area, project and month, and the team fund balance. */
export function GanttPage() {
  const { phase = "estimate" } = useParams();
  const current: Phase = phase === "actual" ? "actual" : "estimate";
  const gantt = useQuery({ queryKey: ["gantt", current], queryFn: () => budgetApi.gantt(current) });
  const [block, setBlock] = useState("ALL");

  if (!gantt.data) return <Loading />;
  const data = gantt.data;
  const selected = data.blocks.find((b) => b.block === block) ?? data.blocks[0];

  return (
    <>
      <PageHeader
        title="GANTT"
        description="Outflow per month, EXPECTED or ACTUAL. When the team pays the VAT, only the net leaves on the purchase date and the VAT leaves on its deadline. Below, month by month, the team's own cash or the money of a sponsor: what comes in, what goes out, what is left."
        tabs={<GanttTabs />}
      />

      {data.blocks.length === 0 ? (
        <Message>No purchase has a date yet.</Message>
      ) : (
        <BlockTable
          gantt={data}
          blockName={selected!.block}
          chips={
            <Chips
              label="Block"
              value={selected!.block}
              onChange={setBlock}
              options={data.blocks.map((b) => ({ value: b.block, label: blockTitle(b.block) }))}
            />
          }
        />
      )}

      <Funds gantt={data} />
    </>
  );
}

function BlockTable({ gantt, blockName, chips }: { gantt: Gantt; blockName: string; chips: ReactNode }) {
  const block = gantt.blocks.find((b) => b.block === blockName);
  const columns = gantt.months;
  // the projects of each area are sorted among themselves; the sums and the total stay where they are
  const sort = useSort<ProjectRow>({
    project: (r) => r.name,
    sum: (r) => r.sumCents,
    ...Object.fromEntries(columns.map((m) => [m, (r: ProjectRow) => r.byMonth[m] ?? 0])),
  });
  if (!block) return null;
  const cell = (byMonth: Record<string, number>, key: string) => money(byMonth[key] ?? 0, true);
  const chartData = columns.map((m) => ({
    month: month(m),
    ...Object.fromEntries(block.areas.map((area) => [area.areaName, area.monthlySum[m] ?? 0])),
  }));

  return (
    // tables by area with their sums: built from the common pieces rather than DataTable
    <Panel>
      {chips}
      <TableBox title={`Monthly outflow per area (${blockTitle(blockName)})`}>
        <Table className="frozen">
          <thead>
            <tr>
              <SortTh sort={sort} by="project">PROJECT</SortTh>
              {columns.map((m) => <SortTh key={m} sort={sort} by={m} className="num">{month(m)}</SortTh>)}
              <SortTh sort={sort} by="sum" className="num sum sum-last">SUM PROJECT</SortTh>
            </tr>
          </thead>
          <tbody>
            {block.areas.map((area) => (
              <Fragment key={area.areaCode}>
                <tr className="group"><td colSpan={columns.length + 2}>{area.areaName}</td></tr>
                {sort.sorted(area.rows).map((row) => (
                  <tr key={`${area.areaCode}-${row.name}`}>
                    <td>{row.name}</td>
                    {columns.map((m) => <td key={m} className="num">{cell(row.byMonth, m)}</td>)}
                    <td className="num sum sum-last">{money(row.sumCents)}</td>
                  </tr>
                ))}
                <tr className="total">
                  <td>Monthly sum {area.areaName}</td>
                  {columns.map((m) => <td key={m} className="num">{cell(area.monthlySum, m)}</td>)}
                  <td className="num sum sum-last">{money(area.sumCents)}</td>
                </tr>
              </Fragment>
            ))}
            <tr className="total">
              <td>TOTAL</td>
              {columns.map((m) => <td key={m} className="num">{cell(block.total.byMonth, m)}</td>)}
              <td className="num sum sum-last">{money(block.total.sumCents)}</td>
            </tr>
          </tbody>
        </Table>
      </TableBox>
      <BarsChart
        title={`Monthly Outflow Timeline (${blockName === "ALL" ? "All Items" : blockName})`}
        data={chartData}
        xKey="month"
        series={block.areas.map((a) => ({ key: a.areaName, label: a.areaName }))}
        stacked
      />
    </Panel>
  );
}

/** The money of a fund month by month: the team's own cash (starting from the BANK balance), or a sponsor's, chosen with the tabs. */
function Funds({ gantt }: { gantt: Gantt }) {
  const [chosen, choose] = useBrowserChoice<string>("erp.gantt-fund", ["team", ...gantt.sponsors.map((s) => String(s.fundId))]);
  const sponsor = gantt.sponsors.find((s) => String(s.fundId) === chosen);
  const name = sponsor?.name ?? "Team's fund";
  const rows = sponsor?.rows ?? gantt.teamFund.rows;
  if (gantt.sponsors.length === 0 && rows.length === 0) return null;

  return (
    <Panel title={gantt.sponsors.length === 0 ? name : undefined}>
      {gantt.sponsors.length > 0 && (
        <Tabs label="Fund" value={sponsor ? chosen : "team"} onChange={choose} tabs={[{ key: "team", label: "Team's fund" }, ...gantt.sponsors.map((s) => ({ key: String(s.fundId), label: s.name }))]} />
      )}
      {rows.length === 0 ? (
        <Message>Nothing with a date yet.</Message>
      ) : (
        <FundTable key={name} name={name} rows={rows} categories={gantt.teamFund.categories} withSum={sponsor?.hasSum ?? true} />
      )}
      {sponsor && sponsor.undatedCents > 0 && <p className="hint">Without a purchase date, in no month: {money(sponsor.undatedCents)}.</p>}
    </Panel>
  );
}

/** `withSum` false for a sponsor of goods or with no ceiling: no money comes in and nothing is left. */
function FundTable({ name, rows, categories, withSum }: { name: string; rows: FundRow[]; categories: string[]; withSum: boolean }) {
  const sort = useSort<FundRow>({
    month: (r) => r.month,
    inflow: (r) => r.inflowCents,
    all: (r) => r.outflowAllCents,
    ...Object.fromEntries(categories.map((c) => [`category:${c}`, (r: FundRow) => r.outflowByCategory[c] ?? 0])),
    vat: (r) => r.outflowVatCents,
    final: (r) => r.finalCents,
  });

  return (
    <>
      <TableBox title={`${name} monthly outflow`}>
        <Table className="frozen">
          <thead>
            <tr>
              <SortTh sort={sort} by="month">MONTH</SortTh>
              {withSum && <SortTh sort={sort} by="inflow" className="num">INFLOW</SortTh>}
              <SortTh sort={sort} by="all" className="num">OUTFLOW ALL</SortTh>
              {categories.map((c) => <SortTh key={c} sort={sort} by={`category:${c}`} className="num">{`OUTFLOW ${c.toUpperCase()}`}</SortTh>)}
              <SortTh sort={sort} by="vat" className="num">OUTFLOW VAT</SortTh>
              {withSum && <SortTh sort={sort} by="final" className="num sum sum-last">FINAL ALL</SortTh>}
            </tr>
          </thead>
          <tbody>
            {sort.sorted(rows).map((row) => (
              <tr key={row.month}>
                <td className="bold">{month(row.month)}</td>
                {withSum && <td className="num">{money(row.inflowCents, true)}</td>}
                <td className="num">{money(row.outflowAllCents, true)}</td>
                {categories.map((c) => <td key={c} className="num">{money(row.outflowByCategory[c] ?? 0, true)}</td>)}
                <td className="num">{money(row.outflowVatCents, true)}</td>
                {withSum && (
                  <td className={`num sum sum-last bold ${row.finalCents === null ? "" : row.finalCents < 0 ? "cell-negative" : "cell-positive"}`}>
                    {row.finalCents === null ? "" : money(row.finalCents)}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </Table>
      </TableBox>
      <BarsChart
        title={`Monthly Outflow (${name})`}
        data={rows.map((r) => ({ month: month(r.month), outflow: r.outflowAllCents }))}
        xKey="month"
        series={[{ key: "outflow", label: "OUTFLOW ALL" }]}
      />
    </>
  );
}
