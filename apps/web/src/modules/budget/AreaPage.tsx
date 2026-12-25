import { useQuery } from "@tanstack/react-query";
import type { ColDef } from "ag-grid-community";
import { AgGridReact } from "ag-grid-react";
import { useEffect, useMemo, useRef, type HTMLAttributes } from "react";
import { useParams, useSearchParams } from "react-router";
import { budgetApi } from "./api";
import { platformApi } from "../../platform/api";
import { useLabels } from "../../platform/labels";
import type { AreaSheet, CalcLine, Phase } from "../../core/calcTypes";
import { Button } from "../../core/Button";
import { Chips } from "../../core/Chips";
import { DraftNote } from "../../core/DraftNote";
import { DraftGuardContext, useAdder } from "../../core/draftGuard";
import { useMe } from "../../platform/auth";
import { money } from "../../core/format";
import { canEditArea } from "../../platform/permissions";
import { orderProjects } from "./projectView";
import { useSeason, useSeasonOpen, useSeasons } from "../../platform/season";
import { SCREEN, useMaxWidth } from "../../core/screen";
import { useAction } from "../../core/useAction";
import { useDragOrder } from "../../core/useDragOrder";
import { fieldSetter, useDraft } from "../../core/useDraft";
import { useBudgetView, usePhaseView, useProjectView, type BudgetView, type PhaseView } from "./useProjectView";
import { gridTheme } from "../../theme/grid";
import { areaColumns, mostStatusIcons, needsMoreFunds, withCopy, withPhases, type Commit, type GridLookups, type MoreFunds, type Row, type SubtotalRow } from "./areaColumns";
import { VatReportTable } from "./VatReportTable";
import { useExportBlock } from "../../core/ExportBlocks";
import { tableFromGrid } from "../../core/export/table";
import { GridSortHeader } from "./GridSortHeader";
import { isRefused } from "../../core/api";
import { Card, Cards, DataTable, Field, FormPanel, Loading, Message, PageHeader, Panel, TIP_DELAY, type Column } from "../../core/ui";
import { CompactBudget } from "./CompactBudget";
import { canCopyToActual, useCopyToActual } from "./copyToActual";
import { LineCards } from "./LineCards";
import { lineTable } from "./lineTable";
import { NewLine } from "./NewLine";
import { ProjectHead, type SheetProject } from "./ProjectHead";
import { gridCompare } from "../../core/sort";
import { useSlot } from "../../core/slots";
import { arrivals } from "./slots";
import { FullScreenButton, useFullScreen } from "../../core/FullScreen";

/** One of the six area sheets: projects with their lines, subtotals and the VAT report. */
export function AreaPage() {
  const { code = "" } = useParams();
  const act = useAction();
  const me = useMe();
  const sheet = useQuery({ queryKey: ["sheet", code], queryFn: () => budgetApi.sheet(code) });
  const categories = useQuery({ queryKey: ["categories"], queryFn: platformApi.categories });
  const offShelf = useQuery({ queryKey: ["categories", "off-shelf"], queryFn: platformApi.offShelfCategories });
  const priorities = useQuery({ queryKey: ["priorities"], queryFn: budgetApi.priorities });
  const vatRates = useQuery({ queryKey: ["vat-rates"], queryFn: platformApi.vatRates });
  const fundsEstimate = useQuery({ queryKey: ["funds", "estimate"], queryFn: () => budgetApi.funds("estimate") });
  const fundsActual = useQuery({ queryKey: ["funds", "actual"], queryFn: () => budgetApi.funds("actual") });
  const allFunds = useQuery({ queryKey: ["funds"], queryFn: () => budgetApi.funds() });
  const suppliers = useQuery({ queryKey: ["suppliers"], queryFn: budgetApi.suppliers });
  const seasons = useSeasons();
  const season = useSeason();
  const seasonOpen = useSeasonOpen();
  // where the goods are is known only while the inventory is on (its bridge fills the slot)
  const knowsArrivals = useSlot(arrivals).length > 0;
  const labels = useLabels();
  // on a phone the grid does not fit: each project is a list of cards, of one phase at a time
  const phone = useMaxWidth(SCREEN.phone);
  // on a computer: a few columns and the rest of a line on a click, or the whole sheet
  // (a line asked for with the address, by the quick search, is shown in the compact view, without changing the choice)
  const [chosenView, chooseView] = useBudgetView();
  const [params, setParams] = useSearchParams();
  const budgetView: BudgetView = params.has("line") ? "compact" : chosenView;
  const setBudgetView = (next: BudgetView) => {
    setParams({}, { replace: true });
    chooseView(next);
  };
  const compact = !phone && budgetView === "compact";
  const fullScreen = useFullScreen();
  // the phases the grids show (EXPECTED, ACTUAL or both), remembered in this browser; the cards of a phone show one at a time
  const [phases, setPhases] = usePhaseView();
  const phase: Phase = phases === "actual" ? "actual" : "estimate";
  // which projects this person closed and the order they put them in: kept in this browser
  const view = useProjectView(code);
  const shown = orderProjects(sheet.data?.projects ?? [], view.order);
  const shownIds = shown.map((p) => p.id);
  const drag = useDragOrder(shownIds, view.setOrder, { folds: true });

  const lookups = useMemo<GridLookups | null>(() => {
    if (!categories.data || !offShelf.data || !priorities.data || !vatRates.data || !fundsEstimate.data || !fundsActual.data || !allFunds.data || !suppliers.data || !seasons.data || !season) {
      return null;
    }
    return {
      categories: categories.data,
      offShelf: offShelf.data,
      priorities: priorities.data,
      vatRates: vatRates.data,
      funds: { estimate: fundsEstimate.data, actual: fundsActual.data },
      fundById: new Map(allFunds.data.map((f) => [f.id, f])),
      fundByName: new Map(allFunds.data.map((f) => [f.name.toLowerCase(), f])),
      supplierNames: suppliers.data.map((s) => s.name),
      supplierIdByName: new Map(suppliers.data.map((s) => [s.name.toLowerCase(), s.id])),
      cars: seasons.data,
      seasonId: season.id,
      labels,
      arrivals: knowsArrivals,
    };
  }, [categories.data, offShelf.data, priorities.data, vatRates.data, fundsEstimate.data, fundsActual.data, allFunds.data, suppliers.data, seasons.data, season, labels, knowsArrivals]);

  const commit: Commit = (line, patch) => {
    void act(() => budgetApi.updateLine(line.id, { version: line.version, ...patch }));
  };
  const copyToActual = useCopyToActual();
  const removeLine = (line: CalcLine) => {
    if (window.confirm(`Delete "${line.item}"?`)) void act(() => budgetApi.deleteLine(line.id));
  };
  // nobody changes the budget of a read-only season
  const canEdit = sheet.data ? canEditArea(me, sheet.data.area.id) && seasonOpen : false;
  // the columns of a project depend on whether a line of it needs another fund (ALSO FROM), so each panel builds its own
  const allColumns = useMemo(
    () => (lookups ? (moreFunds: MoreFunds, iconsInStatus: number) => areaColumns(lookups, commit, removeLine, (line) => void copyToActual([line]), canEdit, moreFunds, iconsInStatus) : null),
    [lookups, canEdit], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const buildColumns = useMemo(
    () => allColumns && ((moreFunds: MoreFunds, iconsInStatus: number) => withPhases(allColumns(moreFunds, iconsInStatus), phases)),
    [allColumns, phases],
  );

  // the derived area (what is outside the budget) has no page of its own: it is in TOTAL, the Gantt and the analyses
  if (isRefused(sheet.error) || sheet.data?.area.derived) return <Message>Area not found.</Message>;
  if (!sheet.data || !lookups || !allColumns || !buildColumns) return <Loading />;
  const data = sheet.data;

  return (
    <>
      <PageHeader
        title={data.area.name}
        description={
          phone
            ? "Budget lines by project, a card per line. Touch a line to change it; amounts are calculated. The figures at the top are the whole area: what the team pays out of its own money (OUTFLOW)."
            : "Budget lines by project. Compact shows the name, the quantities and the totals of each line: click a line to see and change everything else. All columns is the whole sheet: click a cell to edit it. Amounts are calculated. The figures at the top are the whole area: what the team pays out of its own money (OUTFLOW)."
        }
        notice={
          canEdit ? undefined
          : !seasonOpen ? "This season is read-only: nothing in its budget can be changed."
          : me.readOnly ? "Editing is turned off on phones: use a computer to change the budget."
          : "You can look but not change this area."
        }
        add={canEdit ? { label: "New project", draftKey: `new-project:${code}`, form: (close) => <NewProject areaCode={code} onDone={close} /> } : undefined}
      />

      <AreaFigures total={data.total} />

      <div className={`projects ${fullScreen.className}`.trim()}>
        <div className="toolbar">
          {!phone && (
            <Chips label="View" value={budgetView} onChange={setBudgetView} options={[{ value: "compact", label: "Compact" }, { value: "all", label: "All columns" }]} />
          )}
          {!compact && (
            <Chips
              label="Phases shown"
              value={phone && phases === "both" ? "estimate" : phases}
              onChange={setPhases}
              options={[
                ...(phone ? [] : [{ value: "both" as PhaseView, label: "EXPECTED and ACTUAL" }]),
                { value: "estimate" as PhaseView, label: "EXPECTED" },
                { value: "actual" as PhaseView, label: "ACTUAL" },
              ]}
            />
          )}
          <div className="toolbar-end">
            {shown.length > 1 && (
              <>
                <Button small variant="ghost" onClick={() => view.setAll(shownIds, true)} disabled={shownIds.every((id) => view.closed.includes(id))}>Close all</Button>
                <Button small variant="ghost" onClick={() => view.setAll(shownIds, false)} disabled={shownIds.every((id) => !view.closed.includes(id))}>Open all</Button>
                {view.order.length > 0 && <Button small variant="ghost" onClick={view.resetOrder}>Original order</Button>}
              </>
            )}
            {!phone && <FullScreenButton on={fullScreen.on} onToggle={fullScreen.toggle} />}
          </div>
        </div>
        {data.projects.length === 0 && <Message>{canEdit ? "No projects yet: add the first one with New project." : "No projects yet."}</Message>}
        {compact && shown.length > 0 && (
          <CompactBudget
            areaCode={code} projects={shown} lookups={lookups} canEdit={canEdit} closed={(id) => view.closed.includes(id)} onToggle={view.toggle}
            dragging={drag.draggedId !== null} boxProps={drag.boxProps} boxClass={drag.classOf}
            handle={(id) => (shown.length > 1 ? drag.handle(id) : null)} onRemove={removeLine}
            fullTable={(project, lines) => lineTable(allColumns(needsMoreFunds(project.lines), mostStatusIcons(project.lines, lookups.arrivals)), lines, subtotalRow(project))}
          />
        )}
        {!compact && shown.map((project) => (
          <div key={project.id} {...drag.boxProps(project.id)} className={`project-box ${drag.classOf(project.id)}`.trim()}>
            <ProjectPanel project={project} buildColumns={buildColumns} canEdit={canEdit} lookups={lookups}
              cards={phone ? { phase, onRemove: removeLine } : null}
              closed={view.closed.includes(project.id)} onToggle={() => view.toggle(project.id)}
              // while one project is in hand every project folds to its heading, so that they all fit on the screen
              folded={drag.draggedId !== null}
              // the handle only when there is something to move
              handle={shown.length > 1 ? drag.handle(project.id) : null} />
          </div>
        ))}
      </div>

      <VatReportTable areaCode={code} />

      <AreaTotal total={data.total} />
    </>
  );
}

/** The whole area at a glance, before its projects: what the team pays out of its own money, expected and actual. */
function AreaFigures({ total }: { total: AreaSheet["total"] }) {
  const figure = (caption: string, amounts: Amounts) => (
    <Card caption={caption} negative={amounts.outflowCents < 0} hint={<span className="hint">net {money(amounts.netCents)} · VAT {money(amounts.teamVatCents)}</span>}>
      {money(amounts.outflowCents)}
    </Card>
  );
  return (
    <Cards>
      {figure("EXPECTED OUTFLOW", total.estimate)}
      {figure("ACTUAL OUTFLOW", total.actual)}
    </Cards>
  );
}

// A constant, like the subtotal row of each project (memoised): objects made again on every render make
// every grid of the page apply its columns again, which froze the browser for 0.4 s after each edit.
const DEFAULT_COL_DEF: ColDef<Row> = {
  resizable: true,
  sortable: true,
  comparator: (a, b, _x, _y, isDescending) => gridCompare(a, b, isDescending),
  headerComponent: GridSortHeader,
  suppressMovable: true,
  wrapHeaderText: true,
  autoHeaderHeight: true,
  // the lists to choose from open right under their cell
  cellEditorPopupPosition: "under",
};

function subtotalRow(project: SheetProject): SubtotalRow {
  // the VAT of a subtotal is the one the team pays: what a fund covers is not counted
  const phase = (which: Phase) => ({
    amounts: { ...project.subtotal[which], vatCents: project.subtotal[which].teamVatCents, complete: true },
    teamVatCents: project.subtotal[which].teamVatCents,
    figures: null,
  });
  return { isSubtotal: true, item: "Subtotal", estimate: phase("estimate"), actual: phase("actual") };
}

function ProjectPanel({ project, buildColumns, canEdit, lookups, cards, closed, onToggle, folded, handle }: {
  project: SheetProject;
  buildColumns: (moreFunds: MoreFunds, iconsInStatus: number) => ReturnType<typeof areaColumns>;
  canEdit: boolean;
  lookups: GridLookups;
  /** On a phone: the lines as cards, of this phase, instead of the grid. */
  cards: { phase: Phase; onRemove: (line: CalcLine) => void } | null;
  /** Closed: only the subtotal shows (the lines stay in the grid, so a download still has them all). */
  closed: boolean;
  onToggle: () => void;
  /** Only the heading shows, because a project is being moved. */
  folded: boolean;
  /** The events of the handle that moves this project in the list this person sees (none when it is the only one). */
  handle: HTMLAttributes<HTMLButtonElement> | null;
}) {
  const gridRef = useRef<AgGridReact<Row>>(null);
  const panel = useRef<HTMLElement>(null);
  useExportBlock({
    title: project.name,
    kind: "table",
    element: () => panel.current,
    collect: () => (gridRef.current?.api ? { kind: "table", table: tableFromGrid(gridRef.current.api) } : null),
  });
  const subtotal = useMemo(() => [subtotalRow(project)], [project]);
  const more = needsMoreFunds(project.lines);
  const iconsInStatus = mostStatusIcons(project.lines, lookups.arrivals);
  const anyToCopy = project.lines.some(canCopyToActual);
  const columns = useMemo(() => withCopy(buildColumns(more, iconsInStatus), anyToCopy), [buildColumns, more.estimate, more.actual, iconsInStatus, anyToCopy]); // eslint-disable-line react-hooks/exhaustive-deps
  // a column that appears (or goes away) changes what the others can share, and a closed project was not measured: fit them again
  useEffect(() => {
    if (!closed) gridRef.current?.api?.autoSizeAllColumns(true);
  }, [columns, closed]);
  // «Add item» is in the heading of the project, its form under the lines
  const adder = useAdder(`new-line:${project.id}`);
  const empty = project.lines.length === 0;

  return (
    <Panel
      ref={panel}
      className={["project", closed ? "project-closed" : "", folded ? "project-folded" : ""].filter(Boolean).join(" ")}
      onHead={onToggle}
      head={
        <ProjectHead project={project} canEdit={canEdit} closed={closed} onToggle={onToggle} handle={handle} adding={adder.adding && !closed}
          onAdd={() => {
            if (closed) onToggle();
            // on a closed project the form that was left open just shows again
            if (!closed || !adder.adding) adder.toggle();
          }} />
      }
    >
      {cards ? (
        <LineCards project={project} phase={cards.phase} lookups={lookups} canEdit={canEdit} onRemove={cards.onRemove} closed={closed} />
      ) : empty ? (
        <p className="project-empty">No lines yet{canEdit ? ": Add item writes the first one." : "."}</p>
      ) : (
        <AgGridReact<Row>
          ref={gridRef}
          theme={gridTheme}
          domLayout="autoHeight"
          rowData={project.lines}
          pinnedBottomRowData={subtotal}
          columnDefs={columns}
          defaultColDef={DEFAULT_COL_DEF}
          // The lists of the cells open in the page, under their cell. Not in the grid (it is only as tall as its
          // rows, so a list would be pushed up over the header) and not in <body>: that is only as tall as the
          // window while the page scrolls, so the grid believes there is no room under the cell and opens the list
          // above it as soon as the page has been scrolled. .main is as tall as the page.
          popupParent={document.querySelector<HTMLElement>("main.main")}
          // each column takes the room its content needs, no more; fitted again whenever the rows change
          // (the grid can only measure columns it draws, so all of them are drawn)
          suppressColumnVirtualisation
          autoSizeStrategy={{ type: "fitCellContents", skipHeader: true }}
          onRowDataUpdated={(event) => event.api.autoSizeAllColumns(true)}
          getRowId={(p) => ("isSubtotal" in p.data ? "subtotal" : String(p.data.id))}
          suppressCellFocus={false}
          suppressNoRowsOverlay
          // a popup waits 1 s, also when the pointer comes from another cell that has one (the library's own wait for that is 200 ms)
          tooltipShowDelay={TIP_DELAY}
          tooltipSwitchShowDelay={TIP_DELAY}
          stopEditingWhenCellsLoseFocus
          singleClickEdit
        />
      )}

      {canEdit && adder.adding && !closed && (
        <div className="project-add">
          <DraftGuardContext.Provider value={adder.report}>
            <NewLine project={project} lookups={lookups} onDone={adder.hide} />
          </DraftGuardContext.Provider>
        </div>
      )}
    </Panel>
  );
}

/** The form to add a project to the area, opened from the header. */
function NewProject({ areaCode, onDone }: { areaCode: string; onDone: () => void }) {
  const act = useAction();
  const [form, setForm, saved] = useDraft(`new-project:${areaCode}`, { name: "", owner: "" });
  const { name, owner } = form;
  const set = fieldSetter(setForm);

  const submit = async () => {
    if (await act(() => budgetApi.createProject({ areaCode, name: name.trim(), ownerName: owner.trim() || null }))) {
      saved.discard();
      onDone();
    }
  };

  return (
    <FormPanel title="New project" submitLabel="Add project" canSubmit={name.trim() !== ""} onSubmit={submit} onCancel={() => saved.leave(onDone)}>
      <DraftNote draft={saved} />
      <Field label="Name" htmlFor="project-name">
        <input id="project-name" className="input small" value={name} autoFocus onChange={(e) => set("name")(e.target.value)} />
      </Field>
      <Field label="Owner" htmlFor="project-owner">
        <input id="project-owner" className="input small" value={owner} placeholder="Optional" onChange={(e) => set("owner")(e.target.value)} />
      </Field>
    </FormPanel>
  );
}

type Amounts = AreaSheet["total"]["estimate"];

const TOTAL_COLUMNS: Column<{ label: string; amounts: Amounts }>[] = [
  { key: "label", header: "TOTAL", cellClass: () => "bold", cell: (r) => r.label },
  { key: "net", header: "NET COST", num: true, cell: (r) => money(r.amounts.netCents) },
  { key: "vat", header: "VAT (TEAM)", num: true, cell: (r) => money(r.amounts.teamVatCents) },
  { key: "outflow", header: "OUTFLOW", num: true, cellClass: () => "bold", cell: (r) => money(r.amounts.outflowCents) },
];

/** The two lines of the whole area, EXPECTED and ACTUAL. */
function AreaTotal({ total }: { total: AreaSheet["total"] }) {
  return (
    <Panel
      title="Area total"
      help="The VAT here is only what the team pays out of its own money (its fund, the counter-invoice of goods from a sponsor): the VAT that a fund covers is not counted."
    >
      <DataTable
        title="Area total"
        columns={TOTAL_COLUMNS}
        rows={[
          { label: "EXPECTED", amounts: total.estimate },
          { label: "ACTUAL", amounts: total.actual },
        ]}
        rowKey={(r) => r.label}
        rowClass={() => "total"}
      />
    </Panel>
  );
}
