import { faCalendarPlus, faFileExcel } from "@fortawesome/free-solid-svg-icons";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Fragment, useCallback, useDeferredValue, useMemo, useState, type ComponentType, type ReactNode } from "react";
import { totalLabel } from "./accounts";
import { treasuryApi } from "./api";
import { CashImport } from "./CashImport";
import { listChoices, MovementForm, outsideNote } from "./MovementForm";
import type { MovementRowProps } from "./MovementCells";
import { NewYear } from "./NewYear";
import { inPeriod, monthsOf } from "./period";
import { PeriodChoice, usePeriodChoice } from "./PeriodChoice";
import { registerSort } from "./registerSort";
import { registerRowActions } from "./slots";
import type { CashAccount, CashEntryBody, CashEntryRow, OpeningRow, RegisterAccount } from "./types";
import { Button } from "../../core/Button";
import { Chips } from "../../core/Chips";
import { DraftGuardContext, useAdder } from "../../core/draftGuard";
import { TableBox } from "../../core/ExportBlocks";
import { date, money } from "../../core/format";
import { useNotify } from "../../core/Notice";
import { SearchSelect } from "../../core/SearchSelect";
import { useSlot } from "../../core/slots";
import { useSort, type SortControl } from "../../core/sort";
import { Cards, Field, Loading, Message, MoneyCard, PageHeader, PageScope, RowAction, Stale, Table, Tabs } from "../../core/ui";
import { useAction } from "../../core/useAction";
import { useRemembered } from "../../core/useDraft";
import { useMe } from "../../platform/auth";
import { useLabels } from "../../platform/labels";
import { SeasonSwitcher } from "../../platform/SeasonSwitcher";
import { FullScreenButton, useFullScreen } from "../../core/FullScreen";

// The register of the team's money: every movement of its accounts (Cassa, Banca, Paypal and the ones added in Settings) with the
// balances after it. "New movement" types a new movement; a click on a cell changes it in place, the pencil of a row opens the whole
// movement. Every column sorts, like the other tables. Two pages show it, each with its own table (CashRegisterPage, CashLedgerPage).
// A page shows a period: a calendar year, as the sheet, or the season chosen in the site (September to August); the balances are those
// of the whole register either way. Not designed in Figma: the tables of the site. docs/registro-di-cassa.md

/** How a page lays the movements out. */
export interface RegisterTable {
  className: string;
  /** The cells of a whole row, with that many accounts. */
  span: (accounts: number) => number;
  Head: ComponentType<{ sort: SortControl; accounts: RegisterAccount[] }>;
  /** A row of the sheet with the balances (the start of a year, or of the season). */
  Opening: ComponentType<{ row: OpeningRow; accounts: RegisterAccount[] }>;
  /** A movement: drawn again only when something of it changes (`memo`), because a year has hundreds of them. */
  Row: ComponentType<MovementRowProps>;
}

export function RegisterPage({ title, about, table }: {
  title: string;
  /** What the page is, by calendar year and by season. */
  about: { year: string; season: string };
  table: RegisterTable;
}) {
  const { canManageCash } = useMe().permissions;
  const act = useAction();
  const labels = useLabels();
  const notify = useNotify();
  // a calendar year (its tabs) or the season chosen in the site; the choice stays in this browser
  const [by, setBy] = usePeriodChoice("erp.register-period");
  const season = by === "season";
  const [year, setYear] = useState<number | undefined>();
  // «now» is the calendar year of today, the one HOME shows too
  const register = useQuery({
    queryKey: ["cash-register", season ? "season" : (year ?? "now")],
    queryFn: () => treasuryApi.cashRegister(season ? { by: "season" } : { year }),
    enabled: canManageCash,
    // another year or period: the page stays, with the movements of before faded, until the new ones are there
    placeholderData: keepPreviousData,
  });
  const newYear = useAdder("cash-year:new");
  const categories = useQuery({ queryKey: ["cash-categories"], queryFn: treasuryApi.cashCategories, enabled: canManageCash });
  const methods = useQuery({ queryKey: ["cash-methods"], queryFn: treasuryApi.cashMethods, enabled: canManageCash });
  const [account, setAccount] = useState<CashAccount | "all">("all");
  const [month, setMonth] = useState("");
  const [voce, setVoce] = useState("");
  const [text, setText] = useState("");
  const [toCheck, setToCheck] = useState(false);
  const [importing, setImporting] = useState(false);
  // the actions the others add to a movement (the bridge to the budget: «Link to budget lines»)
  const actions = useSlot(registerRowActions);
  // the movement being changed as a whole, or the one an action of the others is open for: one popup at a time
  // (remembered with its form: coming back to the page the panel is open with what was written)
  const [panel, setPanel] = useRemembered<{ kind: string; id: number } | null>("cash-register:panel", null, (p) =>
    p === null ? null : p.kind === "edit" ? `cash-movement:${p.id}` : (actions.find((a) => a.key === p.kind)?.draftKey?.(p.id) ?? null),
  );
  // the accounts whose columns are in the period (the open ones, and a closed one with something there): the same array until an
  // account changes, as every row is given it (not until the register does: it changes with every movement that is saved)
  const accounts = register.data?.accounts;
  const columns = useMemo(() => (accounts ?? []).filter((a) => a.shown), [accounts]);
  const sort = useSort(registerSort(categories.data ?? [], methods.data ?? [], columns));
  // the rows follow the search a moment after the keys, so that typing never waits for them
  const searched = useDeferredValue(text.toLowerCase());
  // what every row is given: the same until it changes, or every row would be drawn again each time (`MovementRow`)
  const voceChoices = useMemo(() => listChoices(labels, "voce", categories.data), [labels, categories.data]);
  const methodChoices = useMemo(() => listChoices(labels, "cash-method", methods.data), [labels, methods.data]);
  const accountChoices = useMemo(() => columns.filter((a) => !a.closed).map((a) => labels.choice("account", a.key, a.name)), [labels, columns]);
  const period = register.data?.period;
  const [from, to, name] = [period?.from, period?.to, period?.name];
  const update = useCallback(
    async (e: CashEntryRow, body: Partial<CashEntryBody>) => {
      const ok = await act(() => treasuryApi.updateCashEntry(e.id, body));
      if (ok && body.on !== undefined && from && to && name && !inPeriod({ from, to }, body.on)) notify("info", outsideNote(body.on, { by: "year", name, from, to }));
      return ok;
    },
    [act, notify, from, to, name],
  );
  const open = useCallback((kind: string, id: number) => setPanel({ kind, id }), [setPanel]);
  const remove = useCallback((e: CashEntryRow) => {
    if (window.confirm(`Delete "${e.description || "this movement"}" of ${date(e.on)}?`)) void act(() => treasuryApi.deleteCashEntry(e.id));
  }, [act]);

  const fullScreen = useFullScreen();
  if (!canManageCash) return <Message>Only the treasury and the admins can see the register.</Message>;
  if (!register.data || !categories.data || !methods.data) return <Loading />;
  const data = register.data;
  const voci = categories.data;
  const span = table.span(columns.length);

  const shown = data.entries.filter(
    (e) =>
      (account === "all" || e.account === account) &&
      (month === "" || e.on.slice(5, 7) === month) &&
      (voce === "" || String(e.categoryId ?? "") === voce) &&
      (!toCheck || !e.invoiceChecked) &&
      (searched === "" || e.description.toLowerCase().includes(searched)),
  );
  /** The panel of the action that is open for a movement: which row it belongs to is in what it says. */
  const rowAction = (e: CashEntryRow) => {
    const context: [string, string][] = [["Date", date(e.on)], ["Account", data.accounts.find((a) => a.key === e.account)?.name ?? ""], [e.cents < 0 ? "Paid" : "Received", money(Math.abs(e.cents))]];
    const close = () => setPanel(null);
    if (panel?.kind === "edit") {
      return (
        <RowAction colSpan={span} eyebrow="Change movement" title={e.description || "this movement"} context={context} onClose={close}>
          <MovementForm key={e.id} entry={e} period={data.period} categories={voci} methods={methods.data!} onClose={close} />
        </RowAction>
      );
    }
    const action = actions.find((a) => a.key === panel?.kind);
    return (
      action && (
        <RowAction colSpan={span} eyebrow={action.eyebrow} title={action.title?.(e) ?? (e.description || "this movement")} context={action.context?.(e) ?? context} onClose={close}>
          <action.Form row={e} onClose={close} />
        </RowAction>
      )
    );
  };

  const removeYear = () => {
    const shownYear = Number(data.period.name);
    if (window.confirm(`Take ${shownYear} away from the register? It has nothing in it.`)) void act(() => treasuryApi.removeCashYear(shownYear)).then((ok) => ok && setYear(undefined));
  };
  // the row of what the period starts with goes first; a 1 January inside it goes among the movements, by date, unless a column is
  // sorted: then the rows of the balances stay at the top
  const [start, ...januaries] = data.openings;
  const lines: ReactNode[] = start ? [<table.Opening key={start.on} row={start} accounts={columns} />] : [];
  const waiting = [...januaries];
  const takeUntil = (day: string | null) => {
    while (waiting.length > 0 && (day === null || sort.state || waiting[0]!.on <= day)) {
      const row = waiting.shift()!;
      lines.push(<table.Opening key={row.on} row={row} accounts={columns} />);
    }
  };
  for (const e of sort.sorted(shown)) {
    takeUntil(e.on);
    lines.push(
      <Fragment key={e.id}>
        <table.Row entry={e} accounts={columns} voci={voceChoices} methods={methodChoices} accountChoices={accountChoices} actions={actions} selected={panel?.id === e.id} onUpdate={update} onOpen={open} onRemove={remove} />
        {panel?.id === e.id && rowAction(e)}
      </Fragment>,
    );
  }
  takeUntil(null);

  const header = (
    <PageHeader
      title={title}
      description={season ? about.season : about.year}
      add={{ label: "New movement", draftKey: "cash-movement:new", form: (close) => <MovementForm key={data.period.name} period={data.period} categories={voci} methods={methods.data} onClose={close} /> }}
      actions={
        <>
          <PeriodChoice value={by} onChange={setBy} />
          {!season && <Button variant="ghost" icon={faCalendarPlus} onClick={newYear.toggle}>{newYear.adding ? "Close" : "New year"}</Button>}
          <Button variant="ghost" icon={faFileExcel} onClick={() => setImporting(!importing)}>{importing ? "Close import" : "Import from Excel"}</Button>
        </>
      }
      // by calendar year, as the sheet of the treasury, each year is a view of the page; by season, the season is chosen next to the title
      tabs={season ? undefined : <Tabs label="Year" value={String(year ?? data.period.name)} onChange={(y) => setYear(Number(y))} tabs={data.years.map((y) => ({ key: String(y), label: y }))} />}
    />
  );

  return (
    <>
      {season ? <PageScope.Provider value={<SeasonSwitcher />}>{header}</PageScope.Provider> : header}
      <Stale when={register.isPlaceholderData} />
      {newYear.adding && !season && (
        <DraftGuardContext.Provider value={newYear.report}>
          <NewYear
            years={data.years}
            onDone={(added) => {
              newYear.hide();
              setYear(added);
            }}
            onCancel={newYear.hide}
          />
        </DraftGuardContext.Provider>
      )}
      {importing && <CashImport categories={voci} methods={methods.data} onClose={() => setImporting(false)} />}
      <Cards>
        {columns.map((a) => <MoneyCard key={a.key} caption={a.name} cents={data.closing[a.key] ?? 0} />)}
        <MoneyCard caption={totalLabel(data.accounts)} cents={data.total.closing} />
      </Cards>

      {/* the filters and the table can fill the window (core/FullScreen.tsx) */}
      <div className={`stack tight ${fullScreen.className}`.trim()}>
        <div className="inline-form" role="search" aria-label="Find in the register">
          <Field label="Search" htmlFor="register-search" className="grow">
            <input id="register-search" className="input small" placeholder="Descrizione" value={text} onChange={(e) => setText(e.target.value)} />
          </Field>
          <Field label="Conto" className="fit">
            <Chips label="Conto" value={account} onChange={setAccount} options={[{ value: "all", label: "All accounts" }, ...columns.map((a) => ({ value: a.key, label: a.name }))]} />
          </Field>
          <Field label="Month" htmlFor="register-month">
            <SearchSelect id="register-month" className="input small" value={String(month)} onChange={(picked) => setMonth(picked)} choices={[{ value: "", label: "All" }, ...monthsOf(data.period.from).map((m) => ({ value: m.value, label: m.label }))]} />
          </Field>
          <Field label="Voce" htmlFor="register-voce">
            <SearchSelect id="register-voce" value={voce} onChange={setVoce} choices={[{ value: "", label: "All" }, ...voceChoices.slice(1)]} />
          </Field>
          <label className="checkbox">
            <input type="checkbox" checked={toCheck} onChange={(e) => setToCheck(e.target.checked)} />
            Invoice not checked
          </label>
          <span className="toolbar-end"><FullScreenButton on={fullScreen.on} onToggle={fullScreen.toggle} /></span>
        </div>

        {sort.state && <p className="hint">Sorted by a column: the Progressivo columns follow the order of the days, so they add up row by row only in the original order (click the header again to get it back).</p>}

        <TableBox title={`${title.charAt(0)}${title.slice(1).toLowerCase()} ${data.period.name}`}>
          <Table className={`register ${table.className}`}>
            <table.Head sort={sort} accounts={columns} />
            <tbody>
              {lines}
              {shown.length === 0 && (
                <tr>
                  <td colSpan={span} className="empty">
                    {data.entries.length > 0 ? "No movement matches the filters" : season ? "No movements in this season yet" : "No movements in this year yet"}
                    {data.removable && <Button small variant="ghost" onClick={removeYear}>Remove this year</Button>}
                  </td>
                </tr>
              )}
            </tbody>
          </Table>
        </TableBox>
      </div>
    </>
  );
}
