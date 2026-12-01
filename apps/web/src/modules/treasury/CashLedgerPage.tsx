import { memo } from "react";
import { MovementAmount, MovementButtons, MovementStart, OpeningBalance, OpeningText, type MovementRowProps } from "./MovementCells";
import { RegisterPage, type RegisterTable } from "./RegisterPage";
import type { CashEntryBody } from "./types";
import { EditCell } from "../../core/EditCell";
import { money } from "../../core/format";
import { SortTh } from "../../core/SortTh";
import { Label } from "../../platform/labels";

// CASH LEDGER: the same movements as CASH REGISTER, laid out like the new sheet the treasury is trying out: one column says
// the account of a movement (FORMA), and after the movement there is what each account holds. Being compared with CASH REGISTER, to keep
// one of the two. docs/registro-di-cassa.md

/** A movement in CASH LEDGER. What its account holds after it is in the colour of the account, like its FORMA: the two go together. */
const LedgerRow = memo(function LedgerRow({ entry: e, accounts, voci, methods, accountChoices, actions, selected, onUpdate, onOpen, onRemove }: MovementRowProps) {
  const update = (body: Partial<CashEntryBody>) => onUpdate(e, body);
  // a closed account is not offered, except to the movements that are on it
  const own = accounts.find((a) => a.key === e.account);
  const choices = own?.closed ? [...accountChoices, { value: own.key, label: own.name }] : accountChoices;
  return (
    <tr className={selected ? "row-selected" : undefined}>
      <MovementStart entry={e} voci={voci} methods={methods} update={update} />
      <td className="choice"><EditCell kind="choice" value={e.account} label="the account" options={choices} onCommit={(account) => update({ account })} /></td>
      <td className="num">{e.cents > 0 && <MovementAmount entry={e} update={update} />}</td>
      <td className="num">{e.cents < 0 && <MovementAmount entry={e} update={update} />}</td>
      <td className="num sum">{money(e.total)}</td>
      {accounts.map(({ key }, i) => {
        const held = money(e.balances[key] ?? 0);
        return (
          <td key={key} className={`num${i === 0 ? " group-start" : ""}${e.account === key ? "" : " muted"}`}>
            {e.account === key ? <Label kind="account" value={key} name={held} /> : held}
          </td>
        );
      })}
      <MovementButtons entry={e} actions={actions} onOpen={onOpen} onRemove={onRemove} />
    </tr>
  );
});

const oneColumn: RegisterTable = {
  className: "ledger",
  // the six of the movement, the money in, the money out and the total, one for each account and the buttons
  span: (accounts) => 9 + accounts + 1,
  Head: ({ sort, accounts }) => (
    <thead>
      <tr>
        <th colSpan={9} />
        <th colSpan={accounts.length} className="group-start">PROGRESSIVI</th>
        <th />
      </tr>
      <tr>
        <SortTh sort={sort} by="on">DATA</SortTh>
        <SortTh sort={sort} by="description">DESCRIZIONE</SortTh>
        <SortTh sort={sort} by="voce">VOCE</SortTh>
        <SortTh sort={sort} by="method">METODO DI PAGAMENTO</SortTh>
        <SortTh sort={sort} by="invoice">CHECK FATTURA</SortTh>
        <SortTh sort={sort} by="account">FORMA</SortTh>
        <SortTh sort={sort} by="in" className="num">ENTRATE</SortTh>
        <SortTh sort={sort} by="out" className="num">USCITE</SortTh>
        <SortTh sort={sort} by="total" className="num sum" help={`What the accounts that count in the total hold after the movement: ${accounts.filter((a) => a.inTotal).map((a) => a.name).join(" + ")}`}>PROGRESSIVO</SortTh>
        {accounts.map((a, i) => <SortTh key={a.key} sort={sort} by={`${a.key}.balance`} className={`num${i === 0 ? " group-start" : ""}`}>{a.name}</SortTh>)}
        <th />
      </tr>
    </thead>
  ),
  Opening: ({ row, accounts }) => (
    <tr className="opening">
      <td colSpan={8}><OpeningText row={row} accounts={accounts} /></td>
      <td className="num sum">{money(row.total)}</td>
      {accounts.map((a, i) => <td key={a.key} className={`num${i === 0 ? " group-start" : ""}`}><OpeningBalance row={row} account={a} /></td>)}
      <td />
    </tr>
  ),
  Row: LedgerRow,
};

const SAME = "The same movements as CASH REGISTER, laid out like the new sheet of the treasury: FORMA is the account of a movement (click it to move the movement to another one), PROGRESSIVO is what the accounts that count in the total hold after it, and PROGRESSIVI what each account holds, the one of the movement in its colour. A change made here is made there too. Whether money in is sponsorship is in the pencil of the movement.";

export function CashLedgerPage() {
  return (
    <RegisterPage
      title="CASH LEDGER"
      about={{ year: `${SAME} A calendar year at a time, or Sep–Aug for the season chosen in the site.`, season: `${SAME} The season is the one chosen next to the title, September to August, and starts from the balance of 31 August.` }}
      table={oneColumn}
    />
  );
}
