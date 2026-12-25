import { faImage, faPen, faPlus, faRotateLeft, faTrash, faTriangleExclamation } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Fragment, useMemo, useRef, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { inventoryApi, type MovementBody } from "./api";
import type { BomLine } from "../../core/calcTypes";
import type { InventoryItem, ItemField, ItemWork, MovementRow, ParamValues, StockPlace } from "./types";
import { Button, IconButton } from "../../core/Button";
import { Datasheets } from "./Datasheets";
import { DraftNote } from "../../core/DraftNote";
import { HazardPills } from "./HazardPills";
import { ItemEditor } from "./ItemEditor";
import { MakeDefaultsFields } from "./MakeDefaultsFields";
import { ItemThumb } from "./ItemThumb";
import { LineChart } from "../../core/LineChart";
import { MovementForm } from "./MovementForm";
import { useNotify } from "../../core/Notice";
import { PriceSelector } from "./PriceSelector";
import { ReceiveForm } from "./ReceiveForm";
import { useMe } from "../../platform/auth";
import { date, money, moneyE4, quantity } from "../../core/format";
import { prepareImage } from "../../core/image";
import { draftBody, draftOf, FIELD_LABELS, makeDefaultsBody, makeDefaultsOf, MOVEMENT_KINDS, movementQuantity, paramErrors, useInventoryLookups, type InventoryLookups } from "./inventory";
import { ParamValue } from "./ParamValue";
import { usePrice } from "./price";
import { SCREEN, useMaxWidth } from "../../core/screen";
import { useAction } from "../../core/useAction";
import { Label } from "../../platform/labels";
import { DraftGuardContext, useAdder } from "../../core/draftGuard";
import { useDraft, useRemembered } from "../../core/useDraft";
import { TableBox } from "../../core/ExportBlocks";
import { SortTh } from "../../core/SortTh";
import { isRefused } from "../../core/api";
import { Card, Cards, DataTable, DetailHeader, EmptyRow, Loading, Message, Panel, RowAction, Stale, Table, type Column } from "../../core/ui";
import { useSort, type SortAccessors } from "../../core/sort";

const PART_COLUMNS: Column<BomLine>[] = [
  { key: "part", header: "PART", sort: (l) => l.name, cell: (l) => <Link to={`/inventory/items/${l.partId}`} className="item-link">{l.name}</Link> },
  { key: "quantity", header: "QUANTITY", num: true, sort: (l) => l.quantityMilli, cell: (l) => `${quantity(l.quantityMilli)} ${l.unit}` },
  { key: "unit", header: "UNIT PRICE", num: true, sort: (l) => l.unitE4, cell: (l) => (l.unitE4 === null ? <span className="muted">never bought</span> : moneyE4(l.unitE4)) },
  { key: "cost", header: "COST", num: true, sort: (l) => l.totalCents, cell: (l) => (l.totalCents === null ? <span className="muted">—</span> : money(l.totalCents)) },
];
const PLACES_SORT: SortAccessors<StockPlace> = {
  place: (p) => p.label,
  exactly: (p) => p.spot || null,
  quantity: (p) => p.quantityMilli,
};
const FIELD_ORDER: ItemField[] = ["purpose", "storageNotes", "maintenanceNotes", "disposal"];

/** The history of an item: what moved it, and what the budget had done on it (a machining), which moves nothing. */
type HistoryRow = MovementRow | ItemWork;
const isWork = (row: HistoryRow): row is ItemWork => "lineId" in row;
/** The net price of one unit, in ten-thousandths of a euro. */
const netE4 = (row: HistoryRow) => (isWork(row) ? row.unitNetE4 : row.unitNet === null ? null : Math.round(Number(row.unitNet) * 10_000));

/** The parts taken for a build have no button of their own: they go back with the build. */
const historyColumns = (canEdit: boolean, undo: (m: MovementRow) => void): Column<HistoryRow>[] => [
  { key: "date", header: "DATE", sort: (r) => r.on, cell: (r) => date(r.on) },
  {
    key: "kind",
    header: "WHAT",
    sort: (r) => (isWork(r) ? r.category : r.kind),
    cell: (r) =>
      isWork(r) ? (
        <>{r.category && <Label kind="category" value={r.category} name={r.category} />} {r.item}{r.supplierName && <span className="muted"> · {r.supplierName}</span>}</>
      ) : (
        <>{MOVEMENT_KINDS[r.kind]}{r.budgetLineId !== null && <span className="muted"> · from the budget</span>}</>
      ),
  },
  { key: "quantity", header: "QUANTITY", num: true, sort: (r) => (isWork(r) ? r.quantityMilli / 1000 : Number(r.quantity)), cell: (r) => (isWork(r) ? quantity(r.quantityMilli) : movementQuantity(r)) },
  { key: "place", header: "PLACE", sort: (r) => (isWork(r) ? null : `${r.location} ${r.spot}`), cell: (r) => !isWork(r) && <><Label kind="location" value={r.location} name={r.location} />{r.spot ? ` (${r.spot})` : ""}</> },
  { key: "project", header: "PROJECT", sort: (r) => r.projectName, cell: (r) => r.projectName ?? <span className="muted">—</span> },
  { key: "price", header: "NET PRICE", num: true, sort: netE4, cell: (r) => (netE4(r) === null ? "" : moneyE4(netE4(r)!)) },
  { key: "note", header: "NOTE", cell: (r) => !isWork(r) && r.note },
  {
    key: "undo",
    header: "",
    num: true,
    cell: (r) => !isWork(r) && canEdit && r.builtBy === null && <IconButton icon={faRotateLeft} label={`Undo (${MOVEMENT_KINDS[r.kind]}, ${date(r.on)})`} onClick={() => undo(r)} />,
  },
];

/** The form that changes an item (and, for a thing the team makes, what «Make new» starts from). What is written is kept; it starts from the values read. */
function ItemEditPanel({ item, values, lookups, onDone }: { item: InventoryItem; values: ParamValues; lookups: InventoryLookups; onDone: () => void }) {
  const act = useAction();
  // the boxes as the item is now: an untouched form follows the item when it changes (Ctrl+Z, another person)
  const initial = useMemo(() => ({ draft: draftOf(item, values, lookups.types), make: makeDefaultsOf(item) }), [item, values, lookups.types]);
  const [form, setForm, saved] = useDraft(`item-edit:${item.id}`, initial, { base: JSON.stringify(initial) });
  const { draft, make } = form;
  const save = async () => {
    if (await act(() => inventoryApi.updateItem(item.id, { ...draftBody(draft, lookups), ...(item.origin === "made" ? makeDefaultsBody(make) : {}) }))) {
      saved.discard();
      onDone();
    }
  };
  return (
    <Panel>
      <DraftNote draft={saved} name={item.name} />
      <ItemEditor draft={draft} onChange={(change) => setForm((f) => ({ ...f, draft: { ...f.draft, ...change } }))} lookups={lookups} idPrefix="edit" />
      {item.origin === "made" && <MakeDefaultsFields value={make} onChange={(change) => setForm((f) => ({ ...f, make: { ...f.make, ...change } }))} lookups={lookups} idPrefix="edit-make" />}
      <div className="inline-form">
        <Button small onClick={save} disabled={draft.name.trim() === "" || Object.keys(paramErrors(draft, lookups.types)).length > 0}>Save</Button>
        <Button small variant="ghost" onClick={() => saved.leave(onDone)}>Cancel</Button>
      </div>
    </Panel>
  );
}

/** One thing that is known about the item, under its name. */
function Fact({ name, danger, children }: { name: ReactNode; danger?: boolean; children: ReactNode }) {
  return (
    <div className={danger ? "fact danger" : "fact"}>
      <dt className="label-s">{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** One item: its picture and everything that is known about it, then where it is, what happened to it and what it cost over time. */
export function ItemPage() {
  const itemId = Number(useParams().id);
  const navigate = useNavigate();
  const act = useAction();
  const notify = useNotify();
  const canEdit = useMe().permissions.canManageInventory;
  const [price, setPrice] = usePrice();
  const lookups = useInventoryLookups();
  const detail = useQuery({ queryKey: ["inventory-item", itemId, price], queryFn: () => inventoryApi.inventoryItem(itemId, price), placeholderData: keepPreviousData });
  const items = useQuery({ queryKey: ["inventory-items", price, {}], queryFn: () => inventoryApi.inventoryItems(price) });
  // the form that changes the item: it starts open when it has a draft, and closing it with the button asks first when something is written
  const editor = useAdder(`item-edit:${itemId}`);
  /** The place whose form is open, and what the form starts on. */
  // (remembered with its form: coming back to the page the form is open with what was written)
  const [placeOpen, setPlaceOpen] = useRemembered<{ key: string; kind: MovementBody["kind"] } | null>(`item:${itemId}:place`, null, (p) => (p === null ? null : `stock:${itemId}:${p.key.replace("\u0000", ":")}`));
  // on a phone, where the shelf is, each thing to do has its own big button
  const phone = useMaxWidth(SCREEN.phone);
  const [receiving, setReceiving] = useRemembered(`item:${itemId}:receiving`, false, (open) => (open ? `receive:item:${itemId}` : null));
  const picker = useRef<HTMLInputElement>(null);
  const byPlace = useSort(PLACES_SORT);

  if (isRefused(detail.error)) return <Message>Item not found.</Message>;
  if (!detail.data || !lookups) return <Loading />;
  const { item, values, datasheets, stock, history, movements, works, bom } = detail.data;
  // both come latest first: one list, by day
  const happened: HistoryRow[] = [...movements, ...works].sort((a, b) => (b.on ?? "").localeCompare(a.on ?? ""));
  const placeKey = (p: StockPlace) => `${p.location}\u0000${p.spot}`;

  const remove = async () => {
    if (window.confirm(`Delete "${item.name}"?`) && (await act(() => inventoryApi.deleteItem(itemId)))) void navigate("/inventory");
  };
  const pick = async (file: File | undefined) => {
    if (!file) return;
    try {
      const picture = await prepareImage(file);
      await act(() => inventoryApi.setImage(itemId, picture));
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "The picture could not be read");
    }
  };

  const undo = (m: MovementRow) => {
    const what = m.kind === "build" ? "this build? The pieces leave the shelf and the parts go back to it" : `this ${MOVEMENT_KINDS[m.kind].toLowerCase()}? The shelf goes back as it was before`;
    if (window.confirm(`Undo ${what}. The history keeps both the entry and its undoing.`)) void act(() => inventoryApi.undoMovement(m.id));
  };

  const written = FIELD_ORDER.filter((f) => item[f]);
  const type = lookups.types.find((t) => t.id === item.typeId);
  const area = lookups.areas.find((a) => a.id === item.areaId);
  const params = (type?.params ?? []).filter((p) => values[p.id] !== undefined);

  return (
    <>
      <DetailHeader
        picture={<ItemThumb id={item.id} hasImage={detail.data.hasImage} size="full" name={item.name} />}
        title={item.name}
        subtitle={
          <>
            {type && <Label kind="item-type" value={type.id} name={type.path} />}
            {item.origin === "made" && <Label kind="origin" value="made" />}
            <HazardPills item={item} />
          </>
        }
      >
        {canEdit && (
          <div className="inline-form">
            <Button small variant="ghost" icon={faPen} onClick={editor.toggle}>{editor.adding ? "Close" : "Edit"}</Button>
            <Button small variant="ghost" icon={faImage} onClick={() => picker.current?.click()}>{detail.data.hasImage ? "Change picture" : "Add picture"}</Button>
            {detail.data.hasImage && <Button small variant="ghost" onClick={() => act(() => inventoryApi.removeImage(itemId))}>Remove picture</Button>}
            <IconButton icon={faTrash} label="Delete item" danger onClick={remove} />
            <input ref={picker} type="file" accept="image/*" hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
          </div>
        )}
      </DetailHeader>
      <Stale when={detail.isPlaceholderData} />

      {editor.adding && (
        <DraftGuardContext.Provider value={editor.report}>
          <ItemEditPanel item={item} values={values} lookups={lookups} onDone={editor.hide} />
        </DraftGuardContext.Provider>
      )}

      <Cards>
        <Card caption="On the shelf">{quantity(detail.data.onHandMilli)} {item.unit}</Card>
        {item.origin === "bought" && <Card caption="Bought">{quantity(detail.data.boughtMilli)} {item.unit}</Card>}
        <Card
          caption={item.origin === "made" ? "Cost of one" : "Price of one"}
          hint={!detail.data.complete && detail.data.unitE4 !== null && <span className="hint error">Something in its cost has never been bought</span>}
        >
          {detail.data.unitE4 === null ? "—" : moneyE4(detail.data.unitE4)}
        </Card>
        <Card caption="Value on the shelf">
          {detail.data.unitE4 === null ? "—" : money(Math.round((detail.data.onHandMilli * detail.data.unitE4) / 100_000))}
        </Card>
      </Cards>

      {!editor.adding && (
        <Panel title="What it is">
          <section className="facts-group">
            <h3>Identity</h3>
            <dl className="facts">
              <Fact name="Brand">{item.brand ?? "—"}</Fact>
              <Fact name="Model">{item.model ?? "—"}</Fact>
              <Fact name="Area">{area?.name ?? "Every area"}</Fact>
              {item.code && <Fact name="Code">{item.code}</Fact>}
            </dl>
          </section>
          {params.length > 0 && (
            <section className="facts-group">
              <h3>Specifications</h3>
              <dl className="facts">
                {params.map((param) => <Fact key={param.id} name={param.name}><ParamValue param={param} value={values[param.id]} /></Fact>)}
              </dl>
            </section>
          )}
          {(item.safetyCodes || written.length > 0 || detail.data.usedIn.length > 0) && (
            <section className="facts-group">
              <h3>Use and care</h3>
              <dl className="facts">
                {item.safetyCodes && <Fact name={<><FontAwesomeIcon icon={faTriangleExclamation} /> {FIELD_LABELS.safetyCodes}</>} danger>{item.safetyCodes}</Fact>}
                {written.map((field) => <Fact key={field} name={FIELD_LABELS[field]}>{item[field]}</Fact>)}
                {detail.data.usedIn.length > 0 && (
                  <Fact name="Goes into">
                    {detail.data.usedIn.map((u, i) => <span key={u.id}>{i > 0 && ", "}<Link to={`/inventory/components/${u.id}`} className="item-link">{u.name}</Link></span>)}
                  </Fact>
                )}
              </dl>
            </section>
          )}
        </Panel>
      )}

      {/* rows that open a form under them: built from the common pieces rather than DataTable */}
      <Panel
        title="Where it is"
        actions={canEdit && <Button small icon={faPlus} onClick={() => setReceiving(!receiving)}>{receiving ? "Close" : "More arrived"}</Button>}
      >
        {receiving && items.data && (
          <ReceiveForm items={items.data} presetItemId={itemId} lookups={lookups} onDone={() => setReceiving(false)} onCancel={() => setReceiving(false)} />
        )}
        <TableBox title="Where it is" cards>
          <Table className="phone-cards">
            <thead>
              <tr>
                <SortTh sort={byPlace} by="place">PLACE</SortTh>
                <SortTh sort={byPlace} by="exactly">EXACTLY</SortTh>
                <SortTh sort={byPlace} by="quantity" className="num">QUANTITY</SortTh>
                <th />
              </tr>
            </thead>
            <tbody>
              {byPlace.sorted(stock).map((place) => {
                const key = placeKey(place);
                const open = (kind: MovementBody["kind"]) => setPlaceOpen({ key, kind });
                return (
                  <Fragment key={key}>
                    <tr className={placeOpen?.key === key ? "row-selected" : undefined}>
                      <td className="cell-title"><Label kind="location" value={place.label} name={place.label} /></td>
                      <td>{place.spot || <span className="muted">—</span>}</td>
                      <td className={`num${place.quantityMilli < 0 ? " cell-negative" : ""}`}>{quantity(place.quantityMilli)} {item.unit}</td>
                      <td className="num">
                        {canEdit && (phone ? (
                          <span className="place-actions">
                            <Button small variant="ghost" onClick={() => open("use")}>Use</Button>
                            <Button small variant="ghost" onClick={() => open("transfer")}>Move</Button>
                            <Button small variant="ghost" onClick={() => open("adjustment")}>Count</Button>
                          </span>
                        ) : (
                          <Button small variant="ghost" onClick={() => open("use")}>Use, move, count…</Button>
                        ))}
                      </td>
                    </tr>
                    {placeOpen?.key === key && (
                      <RowAction
                        colSpan={4}
                        eyebrow="Use, move, count"
                        title={place.label}
                        context={[["Place", place.label], ["Exactly", place.spot || "—"], ["On hand", `${quantity(place.quantityMilli)} ${item.unit}`]]}
                        onClose={() => setPlaceOpen(null)}
                      >
                        <MovementForm key={placeOpen.kind} item={item} place={place} lookups={lookups} kind={placeOpen.kind} onDone={() => setPlaceOpen(null)} onCancel={() => setPlaceOpen(null)} />
                      </RowAction>
                    )}
                  </Fragment>
                );
              })}
              {stock.length === 0 && <EmptyRow colSpan={4}>None on the shelf</EmptyRow>}
            </tbody>
          </Table>
        </TableBox>
      </Panel>

      {bom && (
        <Panel title="Made of" actions={<Link to={`/inventory/components/${item.id}`} className="item-link">Open the bill of materials</Link>}>
          <DataTable title="Made of" columns={PART_COLUMNS} rows={bom.lines} rowKey={(l) => l.partId} empty="No parts yet" />
        </Panel>
      )}

      <Panel title="What happened">
        {works.length > 0 && <p className="muted">Work done on it: {money(works.reduce((sum, w) => sum + w.netCents, 0))} net, not counted in its price.</p>}
        <DataTable title="What happened" columns={historyColumns(canEdit, undo)} rows={happened} rowKey={(r) => (isWork(r) ? `line-${r.lineId}` : r.id)} empty="Nothing yet" />
      </Panel>

      <Panel title={item.origin === "made" ? "Cost" : "Price"} help="Which price the figures at the top and this chart use: without VAT, with VAT or what the team pays; of the latest purchase or the average; on a day.">
        <PriceSelector value={price} onChange={setPrice} date />
        {/* one price is the figure at the top, not a line */}
        {history.length > 1 && (
          <LineChart
            title={item.origin === "made" ? "Cost of each build" : "Price paid per purchase"}
            data={history.map((p) => ({ label: date(p.on), e4: p.unitE4 }))}
            height={200}
          />
        )}
      </Panel>

      <Datasheets itemId={itemId} sheets={datasheets} canEdit={canEdit} />
    </>
  );
}
