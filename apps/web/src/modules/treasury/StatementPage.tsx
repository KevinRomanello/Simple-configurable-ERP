import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { treasuryApi } from "./api";
import type { StatementRow } from "../../core/calcTypes";
import { TableBox } from "../../core/ExportBlocks";
import { Loading, Message, PageHeader, PageScope, Panel, Stale, Table, Tabs } from "../../core/ui";
import { useMe } from "../../platform/auth";
import { SeasonSwitcher } from "../../platform/SeasonSwitcher";
import { money } from "../../core/format";
import { PeriodChoice, usePeriodChoice } from "./PeriodChoice";

/**
 * FINANCIAL STATEMENT: the table of income and costs the team must show, the same as the sheet "voci di ricavocosto"
 * (same rows, same order, same way of adding up, defects included). It is worked out from the register, for a calendar
 * year or for the season chosen in the site (September to August): the choice is the page's own, apart from the register's.
 * docs/registro-di-cassa.md
 */
export function StatementPage() {
  const { canManageCash } = useMe().permissions;
  const [by, setBy] = usePeriodChoice("erp.statement-period");
  const season = by === "season";
  const [year, setYear] = useState<number | undefined>();
  const statement = useQuery({
    queryKey: ["cash-statement", season ? "season" : (year ?? "now")],
    queryFn: () => treasuryApi.cashStatement(season ? { by: "season" } : { year }),
    enabled: canManageCash,
    placeholderData: keepPreviousData,
  });

  if (!canManageCash) return <Message>Only the treasury and the admins can see the financial statement.</Message>;
  if (!statement.data) return <Loading />;
  const { rows, years, period } = statement.data;

  const header = (
    <PageHeader
      title="FINANCIAL STATEMENT"
      description={`The income and the costs of a ${season ? "season, September to August (the one chosen next to the title)" : "calendar year"}, in the same rows and with the same way of adding up as the sheet of the treasury, worked out from the register. The sheet of the treasury is by calendar year: only that view can be compared with it.`}
      actions={<PeriodChoice value={by} onChange={setBy} />}
      tabs={season ? undefined : <Tabs label="Year" value={String(year ?? period.name)} onChange={(y) => setYear(Number(y))} tabs={years.map((y) => ({ key: String(y), label: String(y) }))} />}
    />
  );

  return (
    <>
      {season ? <PageScope.Provider value={<SeasonSwitcher />}>{header}</PageScope.Provider> : header}
      <Stale when={statement.isPlaceholderData} />

      <Panel>
        <TableBox title={`Financial statement ${period.name}`}>
          <Table className="statement">
            <tbody>
              {rows.map((row) => <StatementLine key={row.row} row={row} name={period.name} />)}
            </tbody>
          </Table>
        </TableBox>
      </Panel>
    </>
  );
}

/** A row of the table: the sheet's three columns, the label, the amount and the amount without sign. */
function StatementLine({ row, name }: { row: StatementRow; name: string }) {
  if (row.kind === "blank") return <tr className="st-blank"><td colSpan={3} /></tr>;
  const kind = row.kind === "sum" && row.total ? "total" : row.kind;
  return (
    <tr className={`st-${kind}${row.bold ? " bold" : ""}`}>
      <td>{row.label}</td>
      <td className="num">{row.kind === "title" ? name : row.cents === null ? "" : money(row.cents)}</td>
      <td className="num">{row.kind === "title" ? `importi parziali ${name}` : row.partialCents === null ? "" : money(row.partialCents)}</td>
    </tr>
  );
}
