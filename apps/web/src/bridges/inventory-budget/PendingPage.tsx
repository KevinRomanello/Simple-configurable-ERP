import { faBoxOpen } from "@fortawesome/free-solid-svg-icons";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { inventoryBudgetApi } from "./api";
import type { PendingRow } from "./types";
import { Label } from "../../platform/labels";
import { ArrivalPill } from "../../modules/budget/public";
import { Button } from "../../core/Button";
import { inventoryItems, ReceiveForm, useInventoryLookups, usePrice } from "../../modules/inventory/public";
import { useMe } from "../../platform/auth";
import { matches } from "../../platform/findMatches";
import { date, moneyE4, quantity, waitingText } from "../../core/format";
import { Chips } from "../../core/Chips";
import { useBrowserChoice } from "../../core/useBrowserChoice";
import { Card, Cards, DataTable, Field, PageHeader, Panel, RowAction, type Column } from "../../core/ui";
import { useRemembered } from "../../core/useDraft";

const none = <span className="muted none">—</span>;
const ITEM: Column<PendingRow> = { key: "item", header: "ITEM", className: "wraps", mobile: "title", sort: (r) => r.item, cell: (r) => <span className="bold">{r.item}</span> };
const ITEM_FULL: Column<PendingRow> = { ...ITEM, cell: (r) => <><span className="bold">{r.item}</span>{r.category && <div><Label kind="category" value={r.category} name={r.category} /></div>}</> };
const BRAND: Column<PendingRow> = { key: "brand", header: "BRAND", className: "wraps short", sort: (r) => r.brand, cell: (r) => r.brand ?? none };
const MODEL: Column<PendingRow> = { key: "model", header: "MODEL", className: "wraps short", sort: (r) => r.model, cell: (r) => r.model ?? none };
const PROJECT: Column<PendingRow> = { key: "project", header: "PROJECT", className: "wraps short", sort: (r) => r.projectName, cell: (r) => <>{r.projectName}<div className="muted">{r.areaName}</div></> };
const SUPPLIER: Column<PendingRow> = { key: "supplier", header: "BOUGHT FROM", className: "wraps short", sort: (r) => r.supplierName, cell: (r) => r.supplierName ?? none };
const WAITING: Column<PendingRow> = { key: "waiting", header: "WAITING", num: true, sort: (r) => r.daysWaiting, cell: (r) => (r.daysWaiting === null ? none : waitingText(r.daysWaiting)) };
const TO_ARRIVE: Column<PendingRow> = { key: "toArrive", header: "TO ARRIVE", num: true, sort: (r) => r.remainingMilli, cell: (r) => <span className="bold">{quantity(r.remainingMilli)}</span> };

/** What is needed to recognise a parcel and take it in: how many are to come says by itself whether a part is here already («3 of 8»). */
const COMPACT: Column<PendingRow>[] = [
  ITEM, BRAND, MODEL,
  { ...PROJECT, cell: (r) => <span title={r.areaName}>{r.projectName}</span> },
  SUPPLIER,
  { ...TO_ARRIVE, cell: (r) => <><span className="bold">{quantity(r.remainingMilli)}</span>{r.receivedMilli > 0 && <span className="muted"> of {quantity(r.boughtMilli)}</span>}</> },
  WAITING,
];
const ALL: Column<PendingRow>[] = [
  ITEM_FULL, BRAND, MODEL, PROJECT, SUPPLIER,
  { key: "bought", header: "BOUGHT", num: true, sort: (r) => r.boughtMilli, cell: (r) => quantity(r.boughtMilli) },
  { key: "arrived", header: "ARRIVED", num: true, sort: (r) => r.receivedMilli, cell: (r) => quantity(r.receivedMilli) },
  TO_ARRIVE,
  { key: "boughtOn", header: "BOUGHT ON", sort: (r) => r.purchaseDate, cell: (r) => date(r.purchaseDate) || <span className="muted">no date</span> },
  WAITING,
  { key: "expected", header: "EXPECTED", sort: (r) => r.expectedArrival, cell: (r) => date(r.expectedArrival) || none },
  { key: "state", header: "STATE", sort: (r) => r.status, cell: (r) => <ArrivalPill status={r.status} /> },
];

/** PENDING: what the budget says was bought and has not arrived yet. When it does, it goes on the shelf from here. */
export function PendingPage() {
  const canEdit = useMe().permissions.canManageInventory;
  const lookups = useInventoryLookups();
  const [price] = usePrice();
  const pending = useQuery({ queryKey: ["inventory-pending"], queryFn: inventoryBudgetApi.pending });
  const items = useQuery({ queryKey: ["inventory-items", price, {}], queryFn: () => inventoryItems(price) });
  // the purchase whose panel is open, remembered with its form: coming back to the page the panel is open with what was written
  const [open, setOpen] = useRemembered<number | null>("pending:open", null, (id) => (id === null ? null : `receive:line:${id}`));
  const [view, setView] = useBrowserChoice<"compact" | "all">("erp.pending-view", ["compact", "all"]);
  const receive: Column<PendingRow> = { key: "receive", header: "", num: true, cell: (r) => <Button small icon={faBoxOpen} onClick={() => setOpen(r.lineId)}>Receive</Button> };
  const columns = [...(view === "all" ? ALL : COMPACT), ...(canEdit && lookups ? [receive] : [])];
  const [text, setText] = useState("");
  const all = pending.data ?? [];
  const rows = all.filter((r) => text.trim() === "" || matches(text, [r.item, r.brand, r.model, r.projectName, r.areaName, r.supplierName]));
  const oldest = Math.max(0, ...all.map((r) => r.daysWaiting ?? 0));

  return (
    <>
      <PageHeader
        title="PENDING"
        description="Purchases of the budget (the ACTUAL columns) that have not fully arrived. Receive what came, even in parts: the budget then shows it as arrived. Prices per unit are the ones of the budget, frozen on the shelf at the moment the goods arrive."
      />

      <Cards>
        <Card caption="TO RECEIVE">{all.length}</Card>
        <Card caption="THE OLDEST WAITS">{oldest > 0 ? `${oldest} ${oldest === 1 ? "day" : "days"}` : "—"}</Card>
      </Cards>

      <Panel>
        <div className="inline-form" role="search">
          <Field label="Search" htmlFor="pending-search" className="grow">
            <input id="pending-search" className="input small" placeholder="Item, brand, project, supplier" value={text} onChange={(e) => setText(e.target.value)} />
          </Field>
        </div>
        <div className="toolbar">
          <Chips label="Columns" value={view} onChange={setView} options={[{ value: "compact", label: "Compact" }, { value: "all", label: "All columns" }]} />
        </div>
        <DataTable
          title="Pending" columns={columns} rows={pending.data && rows} rowKey={(r) => r.lineId}
          rowClass={(r) => (open === r.lineId ? "row-selected" : undefined)}
          empty={all.length === 0 ? "Everything that was bought has arrived" : "Nothing matches the search"}
          expand={(row, colSpan) => open === row.lineId && lookups && items.data && (
            <RowAction
              colSpan={colSpan}
              eyebrow="Receive"
              title={row.item}
              context={[["Project", row.projectName], ["Bought from", row.supplierName ?? "—"], ["Bought", `${quantity(row.boughtMilli)} · arrived ${quantity(row.receivedMilli)}`], ["Per unit", `${moneyE4(row.prices.net)} net`]]}
              onClose={() => setOpen(null)}
            >
              <ReceiveForm line={row} send={(body) => inventoryBudgetApi.receiveLine(row.lineId, body)} items={items.data} lookups={lookups} onDone={() => setOpen(null)} onCancel={() => setOpen(null)} />
            </RowAction>
          )}
        />
      </Panel>
    </>
  );
}
