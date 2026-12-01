import { faPen, faTrash } from "@fortawesome/free-solid-svg-icons";
import { treasuryApi } from "./api";
import type { CashEntryBody, CashEntryRow, OpeningRow, RegisterAccount } from "./types";
import { IconButton } from "../../core/Button";
import { CheckCell } from "../../core/CheckCell";
import { CommitInput } from "../../core/CommitInput";
import { EditCell } from "../../core/EditCell";
import { date, decimalText, money, moneyFromDecimal } from "../../core/format";
import type { Choice } from "../../core/SearchSelect";
import type { RowActionFill } from "../../core/slots";
import { useAction } from "../../core/useAction";

// The cells the two tables of the register have in common (CASH REGISTER and CASH LEDGER). docs/registro-di-cassa.md

/**
 * What a row of a movement is given. A year has hundreds of rows, so a row is drawn again only when something of it changes: all this is
 * the same object until then (the lists and the functions come from `useMemo` and `useCallback` of the page).
 */
export interface MovementRowProps {
  entry: CashEntryRow;
  /** The accounts whose columns the page shows, in their order. */
  accounts: RegisterAccount[];
  /** The Voci and the payment methods, by id, with "" for none. */
  voci: Choice[];
  methods: Choice[];
  /** The accounts a movement can go on. */
  accountChoices: Choice[];
  /** The actions the others add to a movement. */
  actions: RowActionFill<CashEntryRow>[];
  /** Its panel is open. */
  selected: boolean;
  onUpdate: (e: CashEntryRow, body: Partial<CashEntryBody>) => Promise<unknown>;
  /** Opens a panel of the movement: «edit», or the key of an action. */
  onOpen: (kind: string, id: number) => void;
  onRemove: (e: CashEntryRow) => void;
}

const idOf = (value: string) => (value === "" ? null : Number(value));

/** The cells a movement starts with: the day, the text, the Voce, the method and whether its invoice was checked. */
export function MovementStart({ entry: e, voci, methods, update }: { entry: CashEntryRow; voci: Choice[]; methods: Choice[]; update: (body: Partial<CashEntryBody>) => unknown }) {
  return (
    <>
      <td>
        <EditCell kind="date" value={e.on} display={date} label="the date" onCommit={(v) => v !== "" && update({ on: v })} />
      </td>
      <td className="lines">
        <EditCell kind="text" value={e.description} label="the description" onCommit={(v) => update({ description: v })} />
        {e.inflow && <span className="muted">received the inflow {e.inflow.sourceName}</span>}
        {e.lines.length > 0 && <span className="muted">paid {e.lines.map((l) => `${l.item} ${money(l.cents)}`).join(", ")}</span>}
      </td>
      <td className="choice lines">
        <EditCell kind="choice" value={String(e.categoryId ?? "")} label="the Voce" options={voci} onCommit={(v) => update({ categoryId: idOf(v) })} />
      </td>
      <td className="choice wide">
        <EditCell kind="choice" value={String(e.methodId ?? "")} label="the payment method" options={methods} onCommit={(v) => update({ methodId: idOf(v) })} />
      </td>
      <td><CheckCell label="Check fattura" checked={e.invoiceChecked} onCommit={(invoiceChecked) => update({ invoiceChecked })} /></td>
    </>
  );
}

/** The amount of a movement, without its sign. */
export function MovementAmount({ entry: e, update }: { entry: CashEntryRow; update: (body: Partial<CashEntryBody>) => unknown }) {
  return <EditCell kind="amount" value={decimalText(Math.abs(e.cents), 2)} display={moneyFromDecimal} label="the amount" onCommit={(v) => update({ amount: v })} />;
}

/** The buttons a movement ends with. */
export function MovementButtons({ entry: e, actions, onOpen, onRemove }: Pick<MovementRowProps, "entry" | "actions" | "onOpen" | "onRemove">) {
  return (
    <td className="num">
      {actions.map((a) => (
        <a.Buttons key={a.key} row={e} open={() => onOpen(a.key, e.id)} />
      ))}
      <IconButton icon={faPen} label="Change the whole movement" onClick={() => onOpen("edit", e.id)} />
      <IconButton icon={faTrash} label="Delete movement" danger onClick={() => onRemove(e)} />
    </td>
  );
}

// --- the rows with the balances -------------------------------------------------------------------

/** A day as the sheet writes it in the row of the balances: 01/09/2026. */
const longDate = (iso: string) => iso.split("-").reverse().join("/");

/** What a row of balances is, and the difference with where the year before ended for a typed account that does not match. */
export function OpeningText({ row, accounts }: { row: OpeningRow; accounts: RegisterAccount[] }) {
  const year = Number(row.on.slice(0, 4));
  const gap = row.gap ?? {};
  return (
    <>
      Saldo al {longDate(row.on)}
      {accounts
        .filter((a) => gap[a.key] !== undefined)
        .map((a) => (
          <div key={a.key} className="hint warning">
            {a.name}: {year - 1} ends with {money((row.balances[a.key] ?? 0) - gap[a.key]!)}: {money(Math.abs(gap[a.key]!))} of difference
          </div>
        ))}
    </>
  );
}

/** What an account holds in a row of balances: on 1 January typed, or carried over from the year before (an empty box carries over); at the start of a season worked out only. */
export function OpeningBalance({ row, account: a }: { row: OpeningRow; account: RegisterAccount }) {
  const act = useAction();
  const held = row.balances[a.key] ?? 0;
  if (row.typed === null) return money(held);
  return (
    <CommitInput
      value={row.typed[a.key] ? decimalText(held, 2) : ""}
      placeholder={decimalText(held, 2)}
      label={`Saldo iniziale ${a.name}`}
      onCommit={(text) => act(() => treasuryApi.setCashOpening({ year: Number(row.on.slice(0, 4)), account: a.key, amount: text === "" ? null : text.replace(",", ".") }))}
    />
  );
}
