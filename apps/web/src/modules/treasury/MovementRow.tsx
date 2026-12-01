import { faPen, faTrash } from "@fortawesome/free-solid-svg-icons";
import { Fragment, memo } from "react";
import type { CashAccount, CashEntryBody, CashEntryRow } from "./types";
import { IconButton } from "../../core/Button";
import { CheckCell } from "../../core/CheckCell";
import { EditCell } from "../../core/EditCell";
import { date, decimalText, money, moneyFromDecimal } from "../../core/format";
import type { Choice } from "../../core/SearchSelect";
import type { RowActionFill } from "../../core/slots";

/**
 * A movement in the register. A year has hundreds of them, so a row is drawn again only when something of it changes: everything it
 * is given is the same object until then (the lists and the functions come from `useMemo` and `useCallback` of the page).
 */
export const MovementRow = memo(function MovementRow({ entry: e, accounts, voci, methods, actions, selected, onUpdate, onOpen, onRemove }: {
  entry: CashEntryRow;
  /** The accounts whose columns the register shows, in their order. */
  accounts: CashAccount[];
  /** The Voci and the payment methods, by id, with "" for none. */
  voci: Choice[];
  methods: Choice[];
  /** The actions the others add to a movement. */
  actions: RowActionFill<CashEntryRow>[];
  /** Its panel is open. */
  selected: boolean;
  onUpdate: (e: CashEntryRow, body: Partial<CashEntryBody>) => Promise<unknown>;
  /** Opens a panel of the movement: «edit», or the key of an action. */
  onOpen: (kind: string, id: number) => void;
  onRemove: (e: CashEntryRow) => void;
}) {
  const update = (body: Partial<CashEntryBody>) => onUpdate(e, body);
  const id = (value: string) => (value === "" ? null : Number(value));
  return (
    <tr className={selected ? "row-selected" : undefined}>
      <td>
        <EditCell kind="date" value={e.on} display={date} label="the date" onCommit={(v) => v !== "" && update({ on: v })} />
      </td>
      <td className="lines">
        <EditCell kind="text" value={e.description} label="the description" onCommit={(v) => update({ description: v })} />
        {e.inflow && <span className="muted">received the inflow {e.inflow.sourceName}</span>}
        {e.lines.length > 0 && <span className="muted">paid {e.lines.map((l) => `${l.item} ${money(l.cents)}`).join(", ")}</span>}
      </td>
      <td className="lines">
        <EditCell kind="choice" value={String(e.categoryId ?? "")} label="the Voce" options={voci} onCommit={(v) => update({ categoryId: id(v) })} />
      </td>
      <td>
        <EditCell kind="choice" value={String(e.methodId ?? "")} label="the payment method" options={methods} onCommit={(v) => update({ methodId: id(v) })} />
      </td>
      <td><CheckCell label="Check fattura" checked={e.invoiceChecked} onCommit={(invoiceChecked) => update({ invoiceChecked })} /></td>
      <td><CheckCell label="Sponsorship" disabled={e.cents < 0} checked={e.sponsorship} onCommit={(sponsorship) => update({ sponsorship })} /></td>
      {accounts.map((a) => {
        const amount = e.account === a && (
          <EditCell kind="amount" value={decimalText(Math.abs(e.cents), 2)} display={moneyFromDecimal} label="the amount" onCommit={(v) => update({ amount: v })} />
        );
        return (
          <Fragment key={a}>
            <td className="num group-start">{e.cents > 0 && amount}</td>
            <td className="num">{e.cents < 0 && amount}</td>
            <td className={`num sum${e.account === a ? "" : " muted"}`}>{money(e.balances[a] ?? 0)}</td>
          </Fragment>
        );
      })}
      <td className="num sum">{money(e.total)}</td>
      <td className="num">
        {actions.map((a) => (
          <a.Buttons key={a.key} row={e} open={() => onOpen(a.key, e.id)} />
        ))}
        <IconButton icon={faPen} label="Change the whole movement" onClick={() => onOpen("edit", e.id)} />
        <IconButton icon={faTrash} label="Delete movement" danger onClick={() => onRemove(e)} />
      </td>
    </tr>
  );
});
