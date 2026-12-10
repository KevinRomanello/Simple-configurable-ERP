import { faArrowUpRightFromSquare, faArrowsUpDown, faBook, faCalendar, faEye, faFilter, faGear, faImages, faLayerGroup, faLock, faMap, faPen, faPlus, faCalculator, faTableCells, faTableColumns, faTimeline, faTrash, type IconDefinition } from "@fortawesome/free-solid-svg-icons";
import type { Filter, Sort } from "@erp/registry";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { CellValueChangedEvent, ColDef, ICellRendererParams } from "ag-grid-community";
import { AgGridReact } from "ag-grid-react";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { registry, type RegField, type RegRecord, type RegTable, type RegView } from "./api";
import { Button, IconButton } from "../../core/Button";
import { useExportBlock, useProvideExportFormats } from "../../core/ExportBlocks";
import { paletteColor } from "../../core/palette";
import { keysForSearch, SearchSelectEditor, SearchSelect } from "../../core/SearchSelect";
import { fieldChoices, ValueInput, ValueView } from "./Values";
import { Loading, Message, PageHeader, Panel, Tabs } from "../../core/ui";
import { COMPUTED, fitWidth, GRID_EDITABLE, groupLevels, recordsQuery, showValue, SUMMARIES } from "./registry";
import { useLabels } from "../../platform/labels";
import type { Recolor } from "../../core/SearchSelect";
import { downloadFromUrl, fileBase, saveFile } from "../../core/export/files";
import { makeCell } from "../../core/export/table";
import { recordsAsXlsx } from "./registrySheet";
import { todayIso } from "../../core/today";
import { useAction } from "../../core/useAction";
import { useRemembered } from "../../core/useDraft";
import { gridTheme } from "../../theme/grid";
import { CalendarView, Gallery, Kanban, MapView, Timeline } from "./Boards";
import { RecordPanel } from "./RecordPanel";
import { FieldsChooser, FilterEditor, sortParam, SortEditor } from "./ViewTools";
import { FullScreenButton, useFullScreen } from "../../core/FullScreen";

/**
 * A table of the registry, as simple as NocoDB: the views as tabs, a search, a filter, sorts, the fields to show and
 * a group; the grid changes the simple values in place, a row opens the whole record at the side. Who manages the
 * table also gets its fields, views, forms, rules and webhooks (docs/anagrafiche.md, §11). Not designed in Figma:
 * built from the models of the interface.
 */
export function TablePage() {
  const tableId = Number(useParams().table);
  const table = useQuery({ queryKey: ["registry-table", tableId], queryFn: () => registry.table(tableId) });
  if (table.error) return <Message>{table.error.message}</Message>;
  if (!table.data) return <Loading />;
  return <TableView key={tableId} table={table.data} />;
}

type Tool = "filter" | "sort" | "fields" | "group" | "summary" | null;

/** The tools of a view, in the bar over the grid. */
const TOOLS: { key: Exclude<Tool, null>; label: string; icon: IconDefinition }[] = [
  { key: "filter", label: "Filter", icon: faFilter },
  { key: "sort", label: "Sort", icon: faArrowsUpDown },
  { key: "fields", label: "Fields", icon: faEye },
  { key: "group", label: "Group", icon: faLayerGroup },
  { key: "summary", label: "Summary", icon: faCalculator },
];

/** The icon of a view by its kind, in its tab. */
const VIEW_ICONS: Record<RegView["type"], IconDefinition> = { grid: faTableCells, form: faTableCells, gallery: faImages, kanban: faTableColumns, calendar: faCalendar, timeline: faTimeline, map: faMap };

/** How tall a row of the grid is (NocoDB's Short, Medium, Tall, Extra). */
const ROW_HEIGHTS = { short: 36, medium: 56, tall: 88, extra: 128 } as const;
/** A colour of the registry used in a style: only a hex code, never anything else written in the view. */
const safeColor = (color: string | null | undefined) => {
  if (color && /^#[0-9a-f]{3,8}$/i.test(color)) return color;
  const name = paletteColor(color);
  return name && `var(--label-${name})`;
};

function TableView({ table }: { table: RegTable }) {
  const act = useAction();
  const [params, setParams] = useSearchParams();
  const grids = table.views.filter((v) => v.type !== "form");
  const view: RegView | undefined = grids.find((v) => String(v.id) === params.get("view")) ?? grids[0];
  const manages = table.level === "manage";

  // what the person adds to the view, here only (who manages the table may keep it in the view)
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter | undefined>(undefined);
  const [sorts, setSorts] = useState<Sort[] | null>(null);
  const [hidden, setHidden] = useState<number[] | null>(null);
  const [groupBy, setGroupBy] = useState<number[] | undefined>(undefined);
  const [pinned, setPinned] = useState<number[] | null>(null);
  const fullScreen = useFullScreen();
  const [tool, setTool] = useState<Tool>(null);
  // a record may be opened from its link (…?record=12)
  // (and the open record is remembered with its form: coming back to the page it is open with what was written)
  const [open, setOpen] = useRemembered<number | null | "new">(
    `registry:${table.id}:open`,
    Number(params.get("record")) > 0 ? Number(params.get("record")) : null,
    (id) => (id === null ? null : `registry:record:${table.id}:${id === "new" ? "new" : id}`),
  );
  // a link to a record opens it also when the page is already open (a person linked to another of the same table)
  const linked = Number(params.get("record")) || null;
  useEffect(() => {
    if (linked === null) return;
    setOpen(linked);
    setParams((p) => { p.delete("record"); return p; }, { replace: true });
  }, [linked]);
  const [summaries, setSummaries] = useState<{ field: number; fn: string }[]>([]);
  // the rows ticked, grid by grid (each group is a grid of its own)
  const [ticked, setTicked] = useState<Record<string, number[]>>({});
  const selected = Object.values(ticked).flat();
  const [bulk, setBulk] = useState<{ field: number; value: unknown } | null>(null);
  const locked = view?.config.locked === true;

  const effective = {
    sorts: sorts ?? view?.config.sorts ?? [],
    hidden: hidden ?? view?.config.hidden ?? [],
    groupBy: groupBy ?? groupLevels(view?.config.groupBy),
  };
  const query = recordsQuery(view?.id, { filter, q, sort: sorts ? sortParam(sorts) || undefined : undefined, groupBy, aggregate: summaries.map((x) => `${x.fn}:${x.field}`).join(",") || undefined });
  // a kanban makes its columns itself: the records come in one list
  if (view?.type === "kanban") query.delete("groupBy");
  const records = useQuery({ queryKey: ["registry-records", table.id, query.toString()], queryFn: () => registry.records(table.id, query), placeholderData: keepPreviousData });

  const fieldsById = new Map(table.fields.map((f) => [f.id, f]));
  const shownFields = (records.data?.fields ?? []).map((f) => fieldsById.get(f.id)).filter((f): f is RegField => f !== undefined && !effective.hidden.includes(f.id));
  const writable = new Set(table.writable);

  // the columns that stay still: chosen one by one, or (the older way) the first ones of the view
  const stillIds = pinned ?? view?.config.pinned ?? shownFields.slice(0, view?.config.frozen ?? 0).map((f) => f.id);
  const still = new Set(stillIds);
  // the colour of a choice, changed from the menu of the cell by who manages the table
  const palette = useLabels().colors;
  const recolor = (f: RegField) =>
    manages && !locked
      ? (name: string): Recolor => ({
          colors: palette,
          none: "Default",
          save: (color) => void act(() => registry.updateField(f.id, { options: { ...f.options, choices: f.options.choices?.map((c) => (c.name === name ? { name: c.name, ...(color ? { color } : {}) } : c)) } })),
        })
      : undefined;
  // every column as wide as its values need, worked out once the records are there (a width set by hand wins)
  const loaded = records.data !== undefined;
  const fitted = useMemo(
    () => new Map(shownFields.map((f) => [f.id, fitWidth(f, (records.data?.records ?? []).map((r) => r.fields[f.name]))])),
    [shownFields.map((f) => f.id).join(","), table.id, view?.id, loaded],
  );
  const columns = useMemo<ColDef<RegRecord>[]>(
    () => [
      {
        headerName: "",
        colId: "open",
        width: 44,
        pinned: "left",
        sortable: false,
        cellRenderer: (p: ICellRendererParams<RegRecord>) => p.data && <IconButton icon={faArrowUpRightFromSquare} label="Open the record" onClick={() => setOpen(p.data!.id)} />,
      },
      ...shownFields.map((f, index): ColDef<RegRecord> => {
        const editable = !locked && writable.has(f.id) && GRID_EDITABLE.includes(f.type);
        return {
          colId: String(f.id),
          // the first columns stay still when the grid scrolls sideways ("freeze")
          ...(still.has(f.id) ? { pinned: "left" as const } : {}),
          lockPinned: true,
          headerName: f.name,
          headerTooltip: f.description ? `${f.name}: ${f.description}` : f.name,
          width: view?.config.widths?.[String(f.id)] ?? fitted.get(f.id) ?? 120,
          sortable: false,
          valueGetter: (p) => p.data?.fields[f.name],
          valueFormatter: (p) => showValue(f, p.value),
          cellRenderer: ["select", "link", "attachment", "multiselect", "url", "user", "color", "geodata", "button"].includes(f.type) ? (p: ICellRendererParams<RegRecord>) => <ValueView field={f} value={p.value} /> : undefined,
          editable,
          ...(f.type === "select" ? { cellEditor: SearchSelectEditor, cellEditorPopup: true, cellEditorPopupPosition: "under" as const, suppressKeyboardEvent: keysForSearch, cellEditorParams: { choices: [{ value: "", label: "—" }, ...fieldChoices(f, recolor(f))] } } : {}),
          ...(f.type === "checkbox" ? { cellEditor: "agCheckboxCellEditor", cellRenderer: "agCheckboxCellRenderer" } : {}),
          ...(f.type === "number" || f.type === "rating" ? { cellEditor: "agNumberCellEditor" } : {}),
          ...(f.type === "date" ? { cellEditor: "agDateStringCellEditor" } : {}),
          valueSetter: (p) => {
            if (!p.data) return false;
            p.data.fields = { ...p.data.fields, [f.name]: p.newValue };
            return true;
          },
        };
      }),
    ],
    [shownFields.map((f) => f.id).join(","), table, view?.id, stillIds.join(","), locked, fitted, palette],
  );

  const changeCell = (event: CellValueChangedEvent<RegRecord>) => {
    const field = fieldsById.get(Number(event.colDef.colId));
    if (!field || !event.data) return;
    void act(() => registry.updateRecord(table.id, event.data!.id, { [field.name]: event.newValue === "" ? null : event.newValue }, event.data!.version));
  };

  // a group is a grid of its own, like the projects of an area; the server sends the records group by group
  // (with more levels, each group says the value of every level: "SW › In trial")
  const groups = records.data?.groups;
  const parts: { key: string; rows: RegRecord[]; summary?: string }[] = [];
  if (groups && records.data) {
    let at = 0;
    for (const g of groups) {
      // the summaries asked for, of this group only (NocoDB's group aggregations)
      const summary = g.aggregates?.map((a) => `${SUMMARIES.find((x) => x.fn === a.fn)?.label ?? a.fn} of ${a.field}: ${a.value ?? "—"}`).join(" · ");
      parts.push({ key: (g.keys ?? [g.key]).map((k) => k || "(empty)").join(" › "), rows: records.data.records.slice(at, at + g.count), summary });
      at += g.count;
    }
  } else parts.push({ key: "", rows: records.data?.records ?? [] });

  const levels = effective.groupBy;
  const saveToView = () =>
    view &&
    act(() =>
      registry.updateView(view.id, {
        config: { ...view.config, filter: combined(view.config.filter, filter), sorts: effective.sorts, hidden: effective.hidden, pinned: stillIds, frozen: undefined, groupBy: levels.length === 0 ? undefined : levels.length === 1 ? levels[0] : levels },
      }),
    );

  // The Download button of the page (the same as in every page): the records on the screen as a PDF or an Excel file, like any
  // table; and, as formats of the same panel, what only the registry gives: all the records of the view as CSV or JSON, a calendar
  // for a view of dates, and an Excel file made to be imported again (headers in the first row, nothing else).
  const exportable = shownFields.filter((f) => f.type !== "button");
  useExportBlock({
    title: table.name,
    kind: "table",
    element: () => document.querySelector(".registry-grid"),
    collect: () =>
      records.data && records.data.records.length > 0
        ? {
            kind: "table",
            table: {
              head: [exportable.map((f) => makeCell(f.name, { bold: true, fill: "head" }))],
              body: records.data.records.map((r) =>
                exportable.map((f) => {
                  const numeric = ["number", "rating", "rollup", "autonumber"].includes(f.type);
                  return makeCell(showValue(f, r.fields[f.name]), { numeric, align: numeric ? "right" : undefined });
                }),
              ),
            },
          }
        : null,
  });
  const downloadXlsx = async () => {
    const rows = await registry.exportJson(table.id, query);
    const columns = shownFields.map((f) => ({ name: f.name, numeric: ["number", "rating", "rollup", "autonumber"].includes(f.type) }));
    const blob = await recordsAsXlsx(table.name, columns, rows.map((r) => shownFields.map((f) => showValue(f, r.fields[f.name]))));
    saveFile(blob, `${fileBase(table.name, todayIso())}.xlsx`);
  };
  useProvideExportFormats([
    { id: "csv", label: "CSV", run: () => downloadFromUrl(registry.exportUrl(table.id, query)) },
    { id: "json", label: "JSON", run: () => downloadFromUrl(registry.exportUrl(table.id, query, "json")) },
    ...(view?.config.dateField !== undefined ? [{ id: "ics", label: "Calendar (.ics)", run: () => downloadFromUrl(registry.exportUrl(table.id, query, "ics")) }] : []),
    { id: "xlsx-import", label: "Excel, to import again", run: async () => void (await act(downloadXlsx)) },
  ]);
  const removeSelected = async () => {
    if (window.confirm(`Delete the ${selected.length} records chosen? Their links and files go with them.`) && (await act(() => registry.bulkDelete(table.id, selected)))) setTicked({});
  };
  const changeSelected = async () => {
    const field = bulk && fieldsById.get(bulk.field);
    if (field && (await act(() => registry.bulkUpdate(table.id, selected, { [field.name]: bulk.value })))) {
      setBulk(null);
      setTicked({});
    }
  };
  const bulkFields = table.fields.filter((f) => writable.has(f.id) && !COMPUTED.includes(f.type) && !["attachment", "link"].includes(f.type));

  const grid = (rows: RegRecord[], key: string) => (
    <AgGridReact<RegRecord>
      theme={gridTheme}
      domLayout={rows.length > 30 ? "normal" : "autoHeight"}
      className={rows.length > 30 ? "registry-grid tall" : "registry-grid"}
      rowData={rows}
      columnDefs={columns}
      getRowId={(p) => String(p.data.id)}
      rowHeight={ROW_HEIGHTS[view?.config.rowHeight ?? "short"]}
      getRowStyle={(p) => {
        const color = safeColor(p.data?.color);
        return color ? ({ background: `color-mix(in srgb, ${color} 28%, transparent)` } as CSSProperties as never) : undefined;
      }}
      rowSelection={records.data?.canCreate ? { mode: "multiRow", checkboxes: true, headerCheckbox: true } : undefined}
      selectionColumnDef={{ pinned: "left", width: 44, sortable: false, suppressHeaderMenuButton: true }}
      onSelectionChanged={(e) => {
        const ids = e.api.getSelectedRows().map((r) => r.id);
        setTicked((now) => (JSON.stringify(now[key] ?? []) === JSON.stringify(ids) ? now : { ...now, [key]: ids }));
      }}
      onCellValueChanged={changeCell}
      // dragging a header changes the order of the view, for who manages the table (like the widths)
      suppressMovableColumns={!manages || locked}
      onDragStopped={(e) => {
        if (!manages || !view || locked) return;
        const moved = e.api.getAllGridColumns().map((c) => Number(c.getColId())).filter((id) => fieldsById.has(id));
        const before = view.config.order ?? table.fields.map((f) => f.id);
        const order = [...moved, ...before.filter((id) => !moved.includes(id))];
        if (JSON.stringify(order) !== JSON.stringify(before)) void act(() => registry.updateView(view.id, { config: { ...view.config, order } }));
      }}
      onColumnResized={(e) => {
        if (!manages || !view || locked || !e.finished || !e.column) return;
        const widths = { ...(view.config.widths ?? {}), [e.column.getColId()]: Math.round(e.column.getActualWidth()) };
        void registry.updateView(view.id, { config: { ...view.config, widths } });
      }}
      singleClickEdit
      stopEditingWhenCellsLoseFocus
      popupParent={document.querySelector<HTMLElement>("main.main")}
      suppressNoRowsOverlay
    />
  );

  return (
    // the blocks of the page one under the other with the space of every page (a plain div would take it away)
    <div className="stack">
      <PageHeader
        // the other tables of its section, to go from one to the other without going back to REGISTRY
        // the views of the table are where you are in it: tabs, like the years of CASH REGISTER (a folder goes before its name)
        tabs={(grids.length > 1 || manages) && (
          <Tabs
            label="Views"
            value={view ? String(view.id) : undefined}
            onChange={(id) => { setParams({ view: id }); setFilter(undefined); setSorts(null); setHidden(null); setGroupBy(undefined); setPinned(null); setTool(null); }}
            tabs={[
              ...[...grids].sort((a, b) => (a.config.folder ?? "").localeCompare(b.config.folder ?? "")).map((v) => ({
                key: String(v.id),
                label: (
                  <span title={v.config.description}>
                    <FontAwesomeIcon icon={v.config.menu ? faBook : VIEW_ICONS[v.type]} className="faint" />
                    {v.config.folder && <span className="muted"> {v.config.folder} ›</span>} {v.name}
                    {v.config.locked && <> <FontAwesomeIcon icon={faLock} className="faint" aria-label="locked" /></>}
                  </span>
                ),
                count: v.id === view?.id ? records.data?.total : undefined,
              })),
              ...(manages ? [{ key: "new", label: <span className="muted"><FontAwesomeIcon icon={faPlus} /> View</span>, to: `/registry/${table.id}/settings/views` }] : []),
            ]}
          />
        )}
        // a view in the menu is a page of its own, with its name (MEMBERS)
        title={view?.config.menu ? view.name.toUpperCase() : `${table.icon ? `${table.icon} ` : ""}${table.name}`}
        description={table.description || (table.section ? `Registry › ${table.section}` : "Registry")}
        actions={
          <>
            {table.fixed && (
              <span className="muted" title="Its records are changed in the pages of the site: here they are looked at">
                <FontAwesomeIcon icon={faLock} /> {table.page ? <Link to={table.page} className="item-link">Changed in its page</Link> : "Changed in its pages"}
              </span>
            )}
            {records.data?.canCreate && <Button icon={faPlus} onClick={() => setOpen("new")}>New record</Button>}
            {manages && <Link className="btn ghost" to={`/registry/${table.id}/settings/fields${view ? `?view=${view.id}` : ""}`}><FontAwesomeIcon icon={faGear} /> Settings</Link>}
          </>
        }
      />
      {/* the tools and the records can fill the window (core/FullScreen.tsx) */}
      <div className={`stack ${fullScreen.className}`.trim()}>
      <Panel>
        {/* one bar of tools over the grid, like the filters of CASH REGISTER: a tool opens its panel right under it */}
        <div className="table-toolbar">
          <input className="input small" type="search" placeholder="Search" aria-label="Search the records" value={q} onChange={(e) => setQ(e.target.value)} />
          {TOOLS.map(({ key, label, icon }) => {
            const count = { filter: filter?.items.length ?? 0, sort: effective.sorts.length, fields: effective.hidden.length, group: levels.length, summary: summaries.length }[key];
            return (
              <button key={key} type="button" className={`btn small ghost${tool === key ? " on" : ""}`} aria-pressed={tool === key} onClick={() => setTool(tool === key ? null : key)}>
                <FontAwesomeIcon icon={icon} /> {key === "fields" && count ? `${count} hidden` : label}
                {count > 0 && key !== "fields" && <span className="tab-count">{count}</span>}
              </button>
            );
          })}
          <span className="table-toolbar-end">
            {manages && !locked && (filter || sorts || hidden || pinned || groupBy !== undefined) && <Button small variant="ghost" onClick={saveToView}>Keep in the view</Button>}
            {locked && <span className="label-s muted" title="Somebody who manages the table can unlock it in the settings of the view"><FontAwesomeIcon icon={faLock} /> Locked view</span>}
            <span className="muted">{records.data?.total ?? "…"} records</span>
            <FullScreenButton on={fullScreen.on} onToggle={fullScreen.toggle} />
          </span>
        </div>
        {tool === "filter" && <FilterEditor idPrefix="table-filter" fields={table.fields} filter={filter} onChange={setFilter} />}
        {tool === "sort" && <SortEditor fields={table.fields} sorts={effective.sorts} onChange={setSorts} />}
        {tool === "fields" && <FieldsChooser fields={(records.data?.fields ?? []).map((f) => fieldsById.get(f.id)).filter((f): f is RegField => f !== undefined)} hidden={effective.hidden} onChange={setHidden} pinned={stillIds} onPin={setPinned} />}
        {tool === "group" && (
          // up to five levels, the outer one first, as NocoDB
          <div className="inline-form">
            {[...levels, null].slice(0, 5).map((level, i) => (
              <SearchSelect key={i} className="input small" label={`Group by, level ${i + 1}`} value={String(level ?? "")} onChange={(picked) => setGroupBy(picked === "" ? levels.slice(0, i) : [...levels.slice(0, i), Number(picked)])} choices={[{ value: "", label: String(i === 0 ? "No groups" : "Then by…") }, ...table.fields.filter((f) => ["select", "multiselect", "checkbox", "link", "user", "text", "lookup", "formula", "rating", "date", "number"].includes(f.type) && !levels.slice(0, i).includes(f.id)).map((f) => ({ value: String(f.id), label: f.name }))]} />
            ))}
          </div>
        )}
        {selected.length > 0 && (
          <div className="inline-form">
            <strong>{selected.length} chosen</strong>
            {bulk ? (
              <>
                <SearchSelect className="input small" label="Field to change" value={String(bulk.field)} onChange={(picked) => setBulk({ field: Number(picked), value: null })} choices={[...bulkFields.map((f) => ({ value: String(f.id), label: f.name }))]} />
                {fieldsById.get(bulk.field) && <ValueInput id="bulk-value" field={fieldsById.get(bulk.field)!} value={bulk.value} onChange={(value) => setBulk({ ...bulk, value })} />}
                <Button small onClick={changeSelected}>Change them</Button>
                <Button small variant="ghost" onClick={() => setBulk(null)}>Cancel</Button>
              </>
            ) : (
              bulkFields.length > 0 && <Button small variant="ghost" icon={faPen} onClick={() => setBulk({ field: bulkFields[0]!.id, value: null })}>Change a field of all</Button>
            )}
            <Button small variant="ghost" icon={faTrash} onClick={removeSelected}>Delete them</Button>
          </div>
        )}
        {tool === "summary" && (
          <div className="stack tight">
            {summaries.map((x, i) => (
              <div key={i} className="inline-form">
                <SearchSelect className="input small" label="Summary" value={String(x.fn)} onChange={(picked) => setSummaries(summaries.map((y, k) => (k === i ? { ...y, fn: picked } : y)))} choices={[...SUMMARIES.map((s) => ({ value: s.fn, label: s.label }))]} />
                of
                <SearchSelect className="input small" label="Field" value={String(x.field)} onChange={(picked) => setSummaries(summaries.map((y, k) => (k === i ? { ...y, field: Number(picked) } : y)))} choices={[...shownFields.filter((f) => !["button"].includes(f.type)).map((f) => ({ value: String(f.id), label: f.name }))]} />
                <strong>= {String(records.data?.aggregates?.[i]?.value ?? "…")}</strong>
                <IconButton icon={faTrash} label="Remove the summary" onClick={() => setSummaries(summaries.filter((_, k) => k !== i))} />
              </div>
            ))}
            {shownFields.length > 0 && <div><Button small variant="ghost" icon={faPlus} onClick={() => setSummaries([...summaries, { fn: "count", field: shownFields[0]!.id }])}>Add a summary</Button></div>}
          </div>
        )}
        {tool !== "summary" && summaries.length > 0 && records.data?.aggregates && (
          <p className="hint">{records.data.aggregates.map((a) => `${SUMMARIES.find((s) => s.fn === a.fn)?.label ?? a.fn} of ${a.field}: ${a.value ?? "—"}`).join(" · ")}</p>
        )}
        {records.error && records.data && <Message>{records.error.message}</Message>}
        {!records.data && <Loading />}
        {records.data && records.data.total === 0 && <p className="empty">No records{filter || q ? " match" : " yet"}.</p>}
      </Panel>

      {records.data && records.data.total > 0 && view && view.type === "gallery" && (
        <Panel><Gallery table={table} view={view} records={records.data.records} fields={shownFields} onOpen={setOpen} /></Panel>
      )}
      {records.data && records.data.total > 0 && view && view.type === "kanban" && (
        <Panel><Kanban table={table} view={view} records={records.data.records} fields={shownFields} onOpen={setOpen} /></Panel>
      )}
      {records.data && records.data.total > 0 && view && view.type === "calendar" && (
        <Panel><CalendarView table={table} view={view} records={records.data.records} onOpen={setOpen} /></Panel>
      )}
      {records.data && records.data.total > 0 && view && view.type === "timeline" && (
        <Panel><Timeline table={table} view={view} records={records.data.records} onOpen={setOpen} /></Panel>
      )}
      {records.data && records.data.total > 0 && view && view.type === "map" && (
        <Panel><MapView table={table} view={view} records={records.data.records} onOpen={setOpen} /></Panel>
      )}
      {records.data && records.data.total > 0 && (!view || view.type === "grid") &&
        parts.map((part) =>
          groups ? (
            <Panel key={part.key} title={`${part.key || "(empty)"} · ${part.rows.length}`}>
              {part.summary && <p className="hint">{part.summary}</p>}
              {grid(part.rows, part.key || "all")}
            </Panel>
          ) : (
            <Panel key="all">{grid(part.rows, part.key || "all")}</Panel>
          ),
        )}
      </div>

      {open !== null && (
        <RecordPanel table={table} recordId={open === "new" ? null : open} ids={(records.data?.records ?? []).map((r) => r.id)} onNavigate={setOpen} onClose={() => setOpen(null)} onCreated={(id) => setOpen(id)} />
      )}
    </div>
  );
}

/** The filter of the view with the conditions the person added, kept together. */
function combined(own: Filter | undefined, extra: Filter | undefined): Filter | undefined {
  if (!extra || extra.items.length === 0) return own;
  if (!own || own.items.length === 0) return extra;
  return { join: "and", items: [own, extra] };
}
