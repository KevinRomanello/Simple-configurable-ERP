import { Fragment, memo } from "react";
import { MovementAmount, MovementButtons, MovementStart, type MovementRowProps } from "./MovementCells";
import type { CashEntryBody } from "./types";
import { CheckCell } from "../../core/CheckCell";
import { money } from "../../core/format";

/** A movement in CASH REGISTER: every account has its money in, its money out and its balance. */
export const MovementRow = memo(function MovementRow({ entry: e, accounts, voci, methods, actions, selected, onUpdate, onOpen, onRemove }: MovementRowProps) {
  const update = (body: Partial<CashEntryBody>) => onUpdate(e, body);
  return (
    <tr className={selected ? "row-selected" : undefined}>
      <MovementStart entry={e} voci={voci} methods={methods} update={update} />
      <td><CheckCell label="Sponsorship" disabled={e.cents < 0} checked={e.sponsorship} onCommit={(sponsorship) => update({ sponsorship })} /></td>
      {accounts.map(({ key }) => {
        const amount = e.account === key && <MovementAmount entry={e} update={update} />;
        return (
          <Fragment key={key}>
            <td className="num group-start">{e.cents > 0 && amount}</td>
            <td className="num">{e.cents < 0 && amount}</td>
            <td className={`num sum${e.account === key ? "" : " muted"}`}>{money(e.balances[key] ?? 0)}</td>
          </Fragment>
        );
      })}
      <td className="num sum">{money(e.total)}</td>
      <MovementButtons entry={e} actions={actions} onOpen={onOpen} onRemove={onRemove} />
    </tr>
  );
});
