import { faChevronDown, faChevronRight } from "@fortawesome/free-solid-svg-icons";
import { Fragment, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Link, useNavigate } from "react-router";
import type { Area } from "../../platform/types";
import type { ItemRow, ItemType, TypeParam } from "./types";
import { HazardIcons } from "./HazardPills";
import { everyGroup, itemGroups, type ItemGroup } from "./itemGroups";
import { ItemThumb } from "./ItemThumb";
import { ParamValue } from "./ParamValue";
import { sortValue } from "./params";
import { itemsTable } from "./typeSheets";
import { Button, IconButton } from "../../core/Button";
import { Chips } from "../../core/Chips";
import { useExportBlock } from "../../core/ExportBlocks";
import { money, moneyE4, quantity } from "../../core/format";
import { FullScreenButton } from "../../core/FullScreen";
import { rowClick } from "../../core/rowClick";
import { SCREEN, useMaxWidth } from "../../core/screen";
import { useSort, type SortControl } from "../../core/sort";
import { SortTh } from "../../core/SortTh";
import { DataTable, Table, type Column } from "../../core/ui";
import { useBrowserChoice } from "../../core/useBrowserChoice";
import { useBrowserIds } from "../../core/browserIds";
import { Label } from "../../platform/labels";

/** A column of the list: where its width starts from, and the name over it and its neighbours. */
type ItemColumn = Column<ItemRow> & { width: number; group?: string };

// on a phone a card leaves out what is empty (see .none in components.css)
const none = <span className="muted none">—</span>;
/** The name takes what the other columns leave, and never less than this. */
const NAME_WIDTH = 204;
/** The id a group is remembered by: the items without a type have none. */
const groupId = (g: ItemGroup) => g.typeId ?? 0;

interface Shown {
  /** Every column, or only the ones that tell one item from another. */
  full: boolean;
  /** The items in a group for each type. */
  grouped: boolean;
  /** The type the list is narrowed to: its parameters take the place of type and area, which say the same on every row. */
  type: ItemType | undefined;
}

const paramColumn = (param: TypeParam, group: string): ItemColumn => ({
  key: `p${param.id}`,
  header: param.name.toUpperCase(),
  width: 96,
  group,
  num: param.kind === "number",
  sort: (r) => sortValue(param, r.values),
  cell: (r) => (r.values[param.id] === undefined ? none : <ParamValue param={param} value={r.values[param.id]} />),
});

function columnsFor({ full, grouped, type }: Shown, areas: Area[], types: ItemType[], tablet: boolean): ItemColumn[] {
  const typeColumn = !type && !grouped;
  const areaOf = (r: ItemRow) => areas.find((a) => a.id === r.areaId)?.name ?? null;
  const name: ItemColumn = {
    key: "name", header: "ITEM", width: NAME_WIDTH, mobile: "title", sort: (r) => r.name,
    cell: (r) => {
      // one list of a type with others under it: which one it is, when it is not the chosen one
      const kind = type && !grouped && r.typeId !== type.id ? types.find((t) => t.id === r.typeId) : undefined;
      return (
        <div className="item-cell">
          <ItemThumb id={r.id} hasImage={r.hasImage} name={r.name} />
          <div>
            <span className="line-name">
              <Link to={`/inventory/items/${r.id}`} className="item-link">{r.name}</Link>
              <HazardIcons item={r} />
              {r.origin === "made" && <Label kind="origin" value="made" />}
              {kind && <Label kind="item-type" value={kind.id} name={kind.name} title={kind.path} />}
            </span>
            {/* on a tablet the make and the model go under the name, as in the budget: their columns have no room */}
            {tablet && (r.brand || r.model) && <span className="line-make">{[r.brand, r.model].filter(Boolean).join(" ")}</span>}
          </div>
        </div>
      );
    },
  };
  const make: ItemColumn[] = [
    { key: "brand", header: "BRAND", width: full ? 74 : 130, sort: (r) => r.brand, cell: (r) => r.brand ?? none },
    { key: "model", header: "MODEL", width: full ? 78 : 130, sort: (r) => r.model, cell: (r) => r.model ?? none },
  ];
  const what: ItemColumn[] = type
    ? type.params.map((p) => paramColumn(p, type.path.toUpperCase()))
    : [
        ...(typeColumn ? [{ key: "type", header: "TYPE", width: 150, sort: (r: ItemRow) => types.find((t) => t.id === r.typeId)?.path ?? null, cell: (r: ItemRow) => (r.typeId === null ? none : <Label kind="item-type" value={r.typeId} name={types.find((t) => t.id === r.typeId)?.name} />) }] : []),
        { key: "area", header: "AREA", width: 88, sort: areaOf, cell: (r) => areaOf(r) ?? none },
      ];
  const onHand: ItemColumn = { key: "onHand", header: "QTY", width: 84, num: true, className: "bold", sort: (r) => r.onHandMilli, cell: (r) => `${quantity(r.onHandMilli)} ${r.unit}` };
  const start = [name, ...(tablet ? [] : make)];
  if (!full) return [...start, onHand, ...what.map((c) => ({ ...c, group: undefined }))];
  return [
    ...start,
    ...what,
    { ...onHand, group: "STOCK" },
    { key: "bought", header: "BOUGHT", width: 88, group: "STOCK", num: true, sort: (r) => (r.origin === "made" ? null : r.boughtMilli), cell: (r) => (r.origin === "made" ? none : <span className="muted">{quantity(r.boughtMilli)} {r.unit}</span>) },
    {
      key: "where", header: "WHERE", width: 150, group: "STOCK", sort: (r) => r.places.join(", ") || null,
      cell: (r) => (r.places.length === 0 ? none : <span title={r.places.join(", ")}><Label kind="location" value={r.places[0]} name={r.places[0]} />{r.places.length > 1 && <span className="muted"> +{r.places.length - 1}</span>}</span>),
    },
    {
      key: "unit", header: "ONE", width: 80, group: "PRICE", num: true, sort: (r) => r.unitE4,
      cell: (r) => (r.unitE4 === null ? <span className="muted none" title="Never bought">—</span> : <>{moneyE4(r.unitE4)}{!r.complete && <span className="negative" title="Something in its cost has never been bought"> !</span>}</>),
    },
    { key: "value", header: "VALUE", width: 120, group: "PRICE", num: true, className: "bold", sort: (r) => r.valueCents, cell: (r) => (r.valueCents === null ? none : money(r.valueCents)) },
  ];
}

const shelfValue = (items: ItemRow[]) => items.reduce((sum, r) => sum + (r.valueCents ?? 0), 0);
const starts = (columns: ItemColumn[], i: number) => columns[i]!.group !== undefined && columns[i - 1]?.group !== columns[i]!.group;

/** Where a row stands in the groups: one step to the right for each group around its own (`--depth`, theme/components.css). */
const at = (depth: number) => ({ "--depth": depth }) as CSSProperties;

/**
 * The list of INVENTORY, with the look of the compact budget: one heading, a box for each type (or one for all) and in it the types under
 * it, low rows that open the item wherever they are clicked. How much it shows and how it is put together is the person's choice,
 * remembered in this browser; the Download has every column and every item whatever is shown. docs/inventario.md, §11
 */
export function InventoryTable({ items, types, areas, type, fullScreen }: {
  items: ItemRow[] | undefined;
  types: ItemType[];
  areas: Area[];
  type: ItemType | undefined;
  /** The filters and the list over the whole window (the page wraps both). */
  fullScreen: { on: boolean; toggle: () => void };
}) {
  const [view, setView] = useBrowserChoice<"compact" | "all">("erp.inventory-view", ["compact", "all"]);
  const [layout, setLayout] = useBrowserChoice<"type" | "list">("erp.inventory-layout", ["type", "list"]);
  const full = view === "all";
  const grouped = layout === "type";
  const box = useRef<HTMLDivElement>(null);
  const tablet = useMaxWidth(SCREEN.tablet);
  const cards = useMaxWidth(SCREEN.cards);
  const columns = columnsFor({ full, grouped, type }, areas, types, tablet && !cards);
  const sort = useSort<ItemRow>(Object.fromEntries(columns.map((c) => [c.key, c.sort!])));
  const [closed, setClosed] = useBrowserIds("erp.inventory-closed");
  const groups: ItemGroup[] = grouped ? itemGroups(items ?? [], types, type) : [{ typeId: null, name: "", own: items ?? [], groups: [], items: items ?? [] }];
  const ids = everyGroup(groups).map(groupId);
  const isClosed = (g: ItemGroup) => grouped && closed.includes(groupId(g));
  const toggle = (g: ItemGroup) => setClosed(closed.includes(groupId(g)) ? closed.filter((id) => id !== groupId(g)) : [...closed, groupId(g)]);
  useExportBlock({
    title: "Inventory", kind: "table", element: () => box.current,
    collect: () => ({ kind: "table", table: itemsTable(everyGroup(groups).flatMap((g) => sort.sorted(g.own)), type?.params ?? [], types, areas) }),
  });

  const needed = columns.reduce((sum, c) => sum + c.width, 0);
  const [scrolls, setScrolls] = useState(false);
  const drawn = !cards && (items?.length ?? 0) > 0;
  useLayoutEffect(() => {
    const el = box.current;
    const table = el?.querySelector("table");
    if (!drawn || !el || !table) return;
    const measure = () => setScrolls(table.offsetWidth > el.clientWidth);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    watch.observe(table);
    return () => watch.disconnect();
  }, [drawn, needed]);

  /** A group as cards, with the ones in it. */
  const groupCards = (g: ItemGroup, depth: number) => (
    <section key={g.typeId} className="stack tight" style={at(depth)}>
      {grouped && <div className={`panel-head group-head item-group${depth === 0 ? "" : " sub-group"}`} onClick={rowClick(() => toggle(g))}><GroupHead group={g} depth={depth} full={full} closed={isClosed(g)} onToggle={() => toggle(g)} /></div>}
      {!isClosed(g) && (
        <>
          {g.own.length > 0 && <DataTable title={g.name || "Inventory"} listed={false} columns={columns} rows={g.own} rowKey={(r) => r.id} />}
          {g.groups.map((inner) => groupCards(inner, depth + 1))}
        </>
      )}
    </section>
  );
  /** A group as rows: its heading, its items, then the groups in it. */
  const groupRows = (g: ItemGroup, depth: number) => (
    <Fragment key={g.typeId}>
      {grouped && (
        <tr className={`project-row group-head${depth === 0 ? "" : " sub-group"}`} style={at(depth)} onClick={rowClick(() => toggle(g))}>
          <td colSpan={columns.length}><div className="panel-head"><GroupHead group={g} depth={depth} full={full} closed={isClosed(g)} onToggle={() => toggle(g)} /></div></td>
        </tr>
      )}
      {!isClosed(g) && (
        <>
          {sort.sorted(g.own).map((item) => <ItemLine key={item.id} item={item} columns={columns} depth={depth} />)}
          {g.groups.map((inner) => groupRows(inner, depth + 1))}
        </>
      )}
    </Fragment>
  );

  const toolbar = (
    <div className="toolbar">
      <Chips label="Columns" value={view} onChange={setView} options={[{ value: "compact", label: "Compact" }, { value: "all", label: "All columns" }]} />
      <div className="toolbar-end">
        {grouped && ids.length > 1 && (
          <>
            <Button small variant="ghost" onClick={() => setClosed([...new Set([...closed, ...ids])])} disabled={ids.every((id) => closed.includes(id))}>Close all</Button>
            <Button small variant="ghost" onClick={() => setClosed(closed.filter((id) => !ids.includes(id)))} disabled={!ids.some((id) => closed.includes(id))}>Open all</Button>
          </>
        )}
        <Chips label="Items" value={layout} onChange={setLayout} options={[{ value: "type", label: "By type" }, { value: "list", label: "One list" }]} />
        {!cards && <FullScreenButton on={fullScreen.on} onToggle={fullScreen.toggle} />}
      </div>
    </div>
  );
  if (!items?.length) return <>{toolbar}<DataTable title="Inventory" listed={false} columns={columns} rows={items} rowKey={(r) => r.id} empty="Nothing here" /></>;
  if (cards) return <>{toolbar}<div ref={box} className="stack tight">{groups.map((g) => groupCards(g, 0))}</div></>;
  return (
    <>
      {toolbar}
      <div ref={box} className={scrolls ? "items-box scrolls" : "items-box"}>
        <Table className="compact items" style={{ minWidth: needed }} cols={columns.map((c) => (c.key === "name" ? "" : `${c.width}px`))}>
          <Heading columns={columns} sort={sort} />
          {groups.map((g) => (
            <tbody key={g.typeId}>
              <tr className="gap" aria-hidden="true"><td colSpan={columns.length} /></tr>
              {groupRows(g, 0)}
            </tbody>
          ))}
          {full && (
            <tbody>
              <tr className="gap" aria-hidden="true"><td colSpan={columns.length} /></tr>
              <tr className="total"><td colSpan={columns.length - 1}>Total</td><td className="num">{money(shelfValue(items))}</td></tr>
            </tbody>
          )}
        </Table>
      </div>
    </>
  );
}

/** The heading: the names over the groups of columns, when there are any, and the columns, which all sort. */
function Heading({ columns, sort }: { columns: ItemColumn[]; sort: SortControl }) {
  const banded = columns.some((c) => c.group !== undefined);
  const heading = (c: ItemColumn, i: number, rowSpan?: number) => (
    <SortTh key={c.key} sort={sort} by={c.key} rowSpan={rowSpan} className={[c.num && "num", starts(columns, i) && "group-start"].filter(Boolean).join(" ") || undefined}>{c.header}</SortTh>
  );
  if (!banded) return <thead><tr>{columns.map((c, i) => heading(c, i))}</tr></thead>;
  return (
    <thead>
      <tr>
        {columns.map((c, i) => {
          if (c.group === undefined) return heading(c, i, 2);
          return starts(columns, i) ? <th key={c.key} className="group-start" colSpan={columns.filter((other) => other.group === c.group).length}>{c.group}</th> : null;
        })}
      </tr>
      <tr>{columns.map((c, i) => (c.group === undefined ? null : heading(c, i)))}</tr>
    </thead>
  );
}

/** The heading of a group: the name of its type, as its label for one under another. */
function GroupHead({ group, depth, full, closed, onToggle }: { group: ItemGroup; depth: number; full: boolean; closed: boolean; onToggle: () => void }) {
  return (
    <>
      <IconButton icon={closed ? faChevronRight : faChevronDown} label={`${closed ? "Open" : "Close"} ${group.name}`} aria-expanded={!closed} onClick={onToggle} />
      {depth === 0 ? <h2>{group.name}</h2> : <h3><Label kind="item-type" value={group.typeId} name={group.name} /></h3>}
      <span className="owner">{group.items.length} {group.items.length === 1 ? "item" : "items"}</span>
      {full && <span className="project-end"><span className="project-sums">VALUE <strong>{money(shelfValue(group.items))}</strong></span></span>}
    </>
  );
}

function ItemLine({ item, columns, depth }: { item: ItemRow; columns: ItemColumn[]; depth: number }) {
  const navigate = useNavigate();
  return (
    <tr className="line-row" style={at(depth)} onClick={rowClick(() => void navigate(`/inventory/items/${item.id}`))}>
      {columns.map((c, i) => <td key={c.key} className={[c.num && "num", c.className, starts(columns, i) && "group-start"].filter(Boolean).join(" ") || undefined}>{c.cell(item)}</td>)}
    </tr>
  );
}
