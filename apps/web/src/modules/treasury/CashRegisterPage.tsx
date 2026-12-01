import { faCalendarPlus, faFileExcel } from "@fortawesome/free-solid-svg-icons";
import { useQuery } from "@tanstack/react-query";
import { Fragment, useCallback, useDeferredValue, useMemo, useState, type ReactNode } from "react";
import { totalLabel, useAccountChoices } from "./accounts";
import { treasuryApi } from "./api";
import { NewYear } from "./NewYear";
import { inPeriod, monthsOf, startDayOf } from "./period";
import { PeriodChoice, usePeriodChoice } from "./PeriodChoice";
import type { CashAccount, CashEntryBody, CashEntryRow, CashListItem, OpeningRow, Period, RegisterAccount } from "./types";
import { Button } from "../../core/Button";
import { CashImport } from "./CashImport";
import { MovementRow } from "./MovementRow";
import { Chips } from "../../core/Chips";
import { useSlot } from "../../core/slots";
import { registerRowActions } from "./slots";
import { CommitInput } from "../../core/CommitInput";
import { TableBox } from "../../core/ExportBlocks";
import { SearchSelect } from "../../core/SearchSelect";
import { Cards, Field, FormPanel, Loading, Message, MoneyCard, PageHeader, PageScope, RowAction, Table, Tabs } from "../../core/ui";
import { DraftGuardContext, useAdder } from "../../core/draftGuard";
import { useNotify } from "../../core/Notice";
import { SeasonSwitcher } from "../../platform/SeasonSwitcher";
import { SortTh } from "../../core/SortTh";
import { useMe } from "../../platform/auth";
import { choicesWithNone, Label, useLabels, type Labels } from "../../platform/labels";
import { date, decimalText, money } from "../../core/format";
import { registerSort } from "./registerSort";
import { useSort } from "../../core/sort";
import { todayIso } from "../../core/today";
import { useAction } from "../../core/useAction";
import { useDraft, useRemembered } from "../../core/useDraft";
import { DraftNote } from "../../core/DraftNote";

// The register of the team's money, as the treasury's sheet: every movement of its accounts (Cassa, Banca, Paypal and the ones added
// in Settings) with the balances after it. "New movement" types a new movement; a click on a cell changes it
// in place, the pencil of a row opens the whole movement. Every column sorts, like the other tables.
// The page shows a period: a calendar year, as the sheet, or the season chosen in the site (September to August); the balances are those
// of the whole register either way. Not designed in Figma: the tables of the site. docs/registro-di-cassa.md

/** What a movement saved outside the period shown says (it is not in the list any more). */
const outsideNote = (on: string, period: Period) => `Saved on ${date(on)}: it is not in the period shown (${period.name})`;

/** A day as the sheet writes it in the row of the balances: 01/09/2026. */
const longDate = (iso: string) => iso.split("-").reverse().join("/");

/** What the boxes of a movement hold, as typed: the ids are texts, the amount is positive. */
interface Draft {
  on: string;
  description: string;
  categoryId: string;
  methodId: string;
  /** The key of the account; empty: the one proposed for its kind (the account of the newest movement of the same kind). */
  account: CashAccount;
  direction: "in" | "out";
  amount: string;
  invoiceChecked: boolean;
  sponsorship: boolean;
}

const newDraft = (on: string, account: CashAccount): Draft => ({
  on, description: "", categoryId: "", methodId: "", account, direction: "out", amount: "", invoiceChecked: false, sponsorship: false,
});

const draftOf = (e: CashEntryRow): Draft => ({
  on: e.on,
  description: e.description,
  categoryId: e.categoryId === null ? "" : String(e.categoryId),
  methodId: e.methodId === null ? "" : String(e.methodId),
  account: e.account,
  direction: e.cents > 0 ? "in" : "out",
  amount: decimalText(Math.abs(e.cents), 2),
  invoiceChecked: e.invoiceChecked,
  sponsorship: e.sponsorship,
});

const bodyOf = (d: Draft): CashEntryBody => ({
  on: d.on,
  description: d.description.trim(),
  categoryId: d.categoryId === "" ? null : Number(d.categoryId),
  methodId: d.methodId === "" ? null : Number(d.methodId),
  account: d.account,
  direction: d.direction,
  amount: d.amount,
  invoiceChecked: d.invoiceChecked,
  sponsorship: d.direction === "in" && d.sponsorship,
});

const complete = (d: Draft) => d.on !== "" && Number(d.amount) > 0;

/**
 * The form of a movement. Without `entry` it is the form of a new one, opened by the yellow button of the
 * header: it stays open so that a batch can be typed, keeping the day and the account. With `entry` it
 * changes that movement (the pencil of a row), also its account and whether it is money in or out, which
 * the cells of the table cannot do, and closes when saved.
 */
function MovementForm({ entry, period, categories, methods, onClose }: { entry?: CashEntryRow; period: Period; categories: CashListItem[]; methods: CashListItem[]; onClose: () => void }) {
  const act = useAction();
  const notify = useNotify();
  const labels = useLabels();
  // what an empty form is: after a movement is added the form stays open with the same day and account, and that is the new empty form;
  // the first day is today, when today is in the period shown (else its last day, or its first); the account is the one proposed
  const [empty, setEmpty] = useState<Draft>(() => newDraft(startDayOf(period, todayIso()), ""));
  // a movement's boxes as it is now: an untouched form follows it when it changes (Ctrl+Z, another person)
  const initial = useMemo(() => (entry ? draftOf(entry) : empty), [entry, empty]);
  // what is written is kept while it is typed (docs/stile-interfaccia.md); an edit started from the values read, and if they change meanwhile it says so
  const [draft, setDraft, saved] = useDraft<Draft>(entry ? `cash-movement:${entry.id}` : "cash-movement:new", initial, { base: entry ? JSON.stringify(draftOf(entry)) : null });
  const { choices: accountChoices, proposed } = useAccountChoices(draft.direction, entry?.account);
  const account = draft.account || proposed;
  const [last, setLast] = useState("");
  const form = entry ? "edit-move" : "new-move";
  const change = (part: Partial<Draft>) => setDraft((d) => ({ ...d, ...part }));
  const choose = (categoryId: string) => {
    const voce = categories.find((c) => String(c.id) === categoryId);
    // the Voce can say that money in on it is sponsorship; the box stays the person's to change
    change({ categoryId, ...(draft.direction === "in" && voce ? { sponsorship: voce.sponsorship === true } : {}) });
  };
  // a movement saved on a day outside the period goes out of the list: the person is told where it went
  const tellIfOutside = () => !inPeriod(period, draft.on) && notify("info", outsideNote(draft.on, period));
  const add = async () => {
    if (entry) {
      if (await act(() => treasuryApi.updateCashEntry(entry.id, bodyOf({ ...draft, account })))) {
        tellIfOutside();
        saved.discard();
        onClose();
      }
      return;
    }
    if (await act(() => treasuryApi.createCashEntry(bodyOf({ ...draft, account })))) {
      tellIfOutside();
      setLast(`Added: ${draft.description.trim() || "movement"}, ${draft.direction === "in" ? "Entrate" : "Uscite"} ${draft.amount} (${accountChoices.find((a) => a.value === account)?.label})`);
      const next = newDraft(draft.on, account);
      saved.discard();
      setEmpty(next);
      setDraft(next);
    }
  };
  return (
    <FormPanel
      title={entry ? "Change movement" : "New movement"}
      description={entry ? "Everything about this movement, also the account and whether it is money in or out. The other boxes can also be changed with a click in the table." : "One movement of money on one account, like a row of the sheet. After Add the form stays open with the same day and account, to type the next one."}
      submitLabel={entry ? "Save movement" : "Add movement"}
      canSubmit={complete(draft) && account !== ""}
      onSubmit={add}
      onCancel={() => saved.leave(onClose)}
      layout="stack"
    >
      <DraftNote draft={saved} name={entry?.description} />
      <div className="form-grid">
        <Field label="Data" htmlFor={`${form}-on`}>
          <input id={`${form}-on`} className="input small" type="date" min="2000-01-01" max="2100-12-31" value={draft.on} onChange={(e) => change({ on: e.target.value })} />
        </Field>
        <Field label="Conto" htmlFor={`${form}-account`}>
          <SearchSelect id={`${form}-account`} value={account} onChange={(key) => change({ account: key })} choices={accountChoices} />
        </Field>
        <Field label="Entrate o uscite" htmlFor={`${form}-direction`}>
          <select id={`${form}-direction`} className="input small" value={draft.direction} onChange={(e) => change({ direction: e.target.value as "in" | "out", ...(e.target.value === "out" ? { sponsorship: false } : {}) })}>
            <option value="out">Uscite (money out)</option>
            <option value="in">Entrate (money in)</option>
          </select>
        </Field>
        <Field label="Importo (€)" htmlFor={`${form}-amount`}>
          <input id={`${form}-amount`} className="input small" type="number" min="0" step="0.01" placeholder="0,00" value={draft.amount} onChange={(e) => change({ amount: e.target.value })} />
        </Field>
        <Field label="Descrizione" htmlFor={`${form}-description`} className="wide">
          <input id={`${form}-description`} className="input small" maxLength={500} autoFocus value={draft.description} onChange={(e) => change({ description: e.target.value })} />
        </Field>
        <Field label="Voce" htmlFor={`${form}-voce`}>
          <SearchSelect id={`${form}-voce`} value={draft.categoryId} onChange={choose} choices={listChoices(labels, "voce", categories)} />
        </Field>
        <Field label="Metodo di pagamento" htmlFor={`${form}-method`}>
          <SearchSelect id={`${form}-method`} value={draft.methodId} onChange={(methodId) => change({ methodId })} choices={listChoices(labels, "cash-method", methods)} />
        </Field>
      </div>
      <label className="checkbox">
        <input type="checkbox" checked={draft.invoiceChecked} onChange={(e) => change({ invoiceChecked: e.target.checked })} />
        Check fattura
      </label>
      <label className="checkbox">
        <input type="checkbox" disabled={draft.direction === "out"} checked={draft.direction === "in" && draft.sponsorship} onChange={(e) => change({ sponsorship: e.target.checked })} />
        Sponsorship (money in only: it owes 11% VAT)
      </label>
      {last && <p className="muted" role="status">{last}</p>}
    </FormPanel>
  );
}

/**
 * A row of the sheet with the balances: on 1 January, typed or carried over from the year before (an empty box carries over), and the
 * difference with where the year before ended for a typed account that does not match; at the start of a season, worked out only.
 */
function OpeningLine({ row, accounts }: { row: OpeningRow; accounts: RegisterAccount[] }) {
  const act = useAction();
  const year = Number(row.on.slice(0, 4));
  const gap = row.gap ?? {};
  return (
    <tr className="opening">
      <td colSpan={6}>
        Saldo al {longDate(row.on)}
        {accounts
          .filter((a) => gap[a.key] !== undefined)
          .map((a) => (
            <div key={a.key} className="hint warning">
              {a.name}: {year - 1} ends with {money((row.balances[a.key] ?? 0) - gap[a.key]!)}: {money(Math.abs(gap[a.key]!))} of difference
            </div>
          ))}
      </td>
      {accounts.map((a) => {
        const held = row.balances[a.key] ?? 0;
        return (
          <Fragment key={a.key}>
            <td colSpan={2} className="group-start" />
            <td className="num sum">
              {row.typed === null ? (
                money(held)
              ) : (
                <CommitInput
                  value={row.typed[a.key] ? decimalText(held, 2) : ""}
                  placeholder={decimalText(held, 2)}
                  label={`Saldo iniziale ${a.name}`}
                  onCommit={(text) => act(() => treasuryApi.setCashOpening({ year, account: a.key, amount: text === "" ? null : text.replace(",", ".") }))}
                />
              )}
            </td>
          </Fragment>
        );
      })}
      <td className="num sum">{money(row.total)}</td>
      <td />
    </tr>
  );
}

/** The entries of a list of the register to choose from, with their labels. */
const listChoices = (labels: Labels, kind: string, list: CashListItem[] = []) => choicesWithNone(labels, kind, list.map((i) => ({ value: String(i.id), label: i.name })));

export function CashRegisterPage() {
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
  // the accounts whose columns are in the period (the open ones, and a closed one with something there): the same array until the
  // register changes, as every row is given it
  const columns = useMemo(() => (register.data?.accounts ?? []).filter((a) => a.shown), [register.data]);
  const columnKeys = useMemo(() => columns.map((a) => a.key), [columns]);
  const sort = useSort(registerSort(categories.data ?? [], methods.data ?? [], columnKeys));
  // the rows follow the search a moment after the keys, so that typing never waits for them
  const searched = useDeferredValue(text.toLowerCase());
  // what every row is given: the same until it changes, or every row would be drawn again each time (`MovementRow`)
  const voceChoices = useMemo(() => listChoices(labels, "voce", categories.data), [labels, categories.data]);
  const methodChoices = useMemo(() => listChoices(labels, "cash-method", methods.data), [labels, methods.data]);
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

  if (!canManageCash) return <Message>Only the treasury and the admins can see the register.</Message>;
  if (!register.data || !categories.data || !methods.data) return <Loading />;
  const data = register.data;
  const voci = categories.data;
  // the cells of a whole row: the six of the movement, three for each account, the total and the buttons
  const span = 6 + 3 * columns.length + 2;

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
  const lines: ReactNode[] = start ? [<OpeningLine key={start.on} row={start} accounts={columns} />] : [];
  const waiting = [...januaries];
  const takeUntil = (day: string | null) => {
    while (waiting.length > 0 && (day === null || sort.state || waiting[0]!.on <= day)) {
      const row = waiting.shift()!;
      lines.push(<OpeningLine key={row.on} row={row} accounts={columns} />);
    }
  };
  for (const e of sort.sorted(shown)) {
    takeUntil(e.on);
    lines.push(
      <Fragment key={e.id}>
        <MovementRow entry={e} accounts={columnKeys} voci={voceChoices} methods={methodChoices} actions={actions} selected={panel?.id === e.id} onUpdate={update} onOpen={open} onRemove={remove} />
        {panel?.id === e.id && rowAction(e)}
      </Fragment>,
    );
  }
  takeUntil(null);

  const header = (
    <PageHeader
      title="CASH REGISTER"
      description={
        season
          ? "The movements of the team's money (Cassa, Banca, Paypal and the accounts added in Settings) in the season chosen next to the title, September to August. The balances are those of the whole register: a row has the same Progressivo as in its calendar year, and the season starts from the balance of 31 August, worked out. An opening typed for 1 January is a row among the movements, where it falls. The seasons are made in Settings; the sheet of the treasury is by calendar year."
          : "The movements of the team's money (Cassa, Banca, Paypal and the accounts added in Settings), as in the sheet of the treasury, a calendar year at a time; Sep–Aug shows the season chosen in the site instead. New movement adds one; click a box of a row to change it, the pencil changes the whole movement. The balances are worked out from the movements and are those of the whole register, even when a filter hides rows. New year opens a year before it has anything. The funds of the sponsors are not here."
      }
      add={{ label: "New movement", draftKey: "cash-movement:new", form: (close) => <MovementForm key={data.period.name} period={data.period} categories={voci} methods={methods.data} onClose={close} /> }}
      actions={
        <>
          <PeriodChoice value={by} onChange={setBy} />
          {!season && <Button variant="ghost" icon={faCalendarPlus} onClick={newYear.toggle}>{newYear.adding ? "Close" : "New year"}</Button>}
          <Button variant="ghost" icon={faFileExcel} onClick={() => setImporting(!importing)}>{importing ? "Close import" : "Import from Excel"}</Button>
        </>
      }
      // by calendar year, as the sheet of the treasury, each year is a view of the page; by season, the season is chosen next to the title
      tabs={season ? undefined : <Tabs label="Year" value={data.period.name} onChange={(y) => setYear(Number(y))} tabs={data.years.map((y) => ({ key: String(y), label: String(y) }))} />}
    />
  );

  return (
    <>
      {season ? <PageScope.Provider value={<SeasonSwitcher />}>{header}</PageScope.Provider> : header}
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

      <div className="stack tight">
        <div className="inline-form" role="search" aria-label="Find in the register">
          <Field label="Search" htmlFor="register-search" className="grow">
            <input id="register-search" className="input small" placeholder="Descrizione" value={text} onChange={(e) => setText(e.target.value)} />
          </Field>
          <Field label="Conto" className="fit">
            <Chips label="Conto" value={account} onChange={setAccount} options={[{ value: "all", label: "All accounts" }, ...columns.map((a) => ({ value: a.key, label: a.name }))]} />
          </Field>
          <Field label="Month" htmlFor="register-month">
            <select id="register-month" className="input small" value={month} onChange={(e) => setMonth(e.target.value)}>
              <option value="">All</option>
              {monthsOf(data.period.from).map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
          </Field>
          <Field label="Voce" htmlFor="register-voce">
            <SearchSelect id="register-voce" value={voce} onChange={setVoce} choices={[{ value: "", label: "All" }, ...voceChoices.slice(1)]} />
          </Field>
          <label className="checkbox">
            <input type="checkbox" checked={toCheck} onChange={(e) => setToCheck(e.target.checked)} />
            Invoice not checked
          </label>
        </div>

        {sort.state && <p className="hint">Sorted by a column: the Progressivo columns follow the order of the days, so they add up row by row only in the original order (click the header again to get it back).</p>}

        <TableBox title={`Cash register ${data.period.name}`}>
          <Table className="register">
            <thead>
              <tr>
                <th colSpan={6} />
                {columns.map((a) => <th key={a.key} colSpan={3} className="group-start"><Label kind="account" value={a.key} name={a.name} /></th>)}
                <th>TOTALE</th>
                <th />
              </tr>
              <tr>
                <SortTh sort={sort} by="on">DATA</SortTh>
                <SortTh sort={sort} by="description">DESCRIZIONE</SortTh>
                <SortTh sort={sort} by="voce">VOCE</SortTh>
                <SortTh sort={sort} by="method">METODO DI PAGAMENTO</SortTh>
                <SortTh sort={sort} by="invoice">CHECK FATTURA</SortTh>
                <SortTh sort={sort} by="sponsorship">SPONSORSHIP</SortTh>
                {columns.map((a) => (
                  <Fragment key={a.key}>
                    <SortTh sort={sort} by={`${a.key}.in`} className="num group-start">ENTRATE</SortTh>
                    <SortTh sort={sort} by={`${a.key}.out`} className="num">USCITE</SortTh>
                    <SortTh sort={sort} by={`${a.key}.balance`} className="num sum">PROGRESSIVO</SortTh>
                  </Fragment>
                ))}
                <SortTh sort={sort} by="total" className="num sum">PROGRESSIVO CUMULATO</SortTh>
                <th />
              </tr>
            </thead>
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
