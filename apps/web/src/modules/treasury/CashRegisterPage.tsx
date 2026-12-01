import { Fragment } from "react";
import { OpeningBalance, OpeningText } from "./MovementCells";
import { MovementRow } from "./MovementRow";
import { RegisterPage, type RegisterTable } from "./RegisterPage";
import { money } from "../../core/format";
import { SortTh } from "../../core/SortTh";
import { Label } from "../../platform/labels";

// CASH REGISTER: the register as the sheet of the treasury always was, with the money in, the money out and the balance of each account
// side by side. docs/registro-di-cassa.md

const byAccount: RegisterTable = {
  className: "by-account",
  // the six of the movement, three for each account, the total and the buttons
  span: (accounts) => 6 + 3 * accounts + 2,
  Head: ({ sort, accounts }) => (
    <thead>
      <tr>
        <th colSpan={6} />
        {accounts.map((a) => <th key={a.key} colSpan={3} className="group-start"><Label kind="account" value={a.key} name={a.name} /></th>)}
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
        {accounts.map((a) => (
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
  ),
  Opening: ({ row, accounts }) => (
    <tr className="opening">
      <td colSpan={6}><OpeningText row={row} accounts={accounts} /></td>
      {accounts.map((a) => (
        <Fragment key={a.key}>
          <td colSpan={2} className="group-start" />
          <td className="num sum"><OpeningBalance row={row} account={a} /></td>
        </Fragment>
      ))}
      <td className="num sum">{money(row.total)}</td>
      <td />
    </tr>
  ),
  Row: MovementRow,
};

export function CashRegisterPage() {
  return (
    <RegisterPage
      title="CASH REGISTER"
      about={{
        season: "The movements of the team's money (Cassa, Banca, Paypal and the accounts added in Settings) in the season chosen next to the title, September to August. The balances are those of the whole register: a row has the same Progressivo as in its calendar year, and the season starts from the balance of 31 August, worked out. An opening typed for 1 January is a row among the movements, where it falls. The seasons are made in Settings; the sheet of the treasury is by calendar year.",
        year: "The movements of the team's money (Cassa, Banca, Paypal and the accounts added in Settings), as in the sheet of the treasury, a calendar year at a time; Sep–Aug shows the season chosen in the site instead. New movement adds one; click a box of a row to change it, the pencil changes the whole movement. The balances are worked out from the movements and are those of the whole register, even when a filter hides rows. New year opens a year before it has anything. The funds of the sponsors are not here.",
      }}
      table={byAccount}
    />
  );
}
