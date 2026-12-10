import { useQuery } from "@tanstack/react-query";
import { treasuryApi } from "./api";
import type { CashAccountItem, CashListItem } from "./types";
import type { CashScope } from "../../core/calcTypes";
import { CommitInput } from "../../core/CommitInput";
import { DeleteButton } from "../../core/ListButtons";
import { QuickAdd, usedBy } from "../../core/QuickAdd";
import { DataTable, Panel, type Column } from "../../core/ui";
import { useAction } from "../../core/useAction";
import { colorColumn } from "../../platform/LabelSettings";
import { Slot } from "../../core/slots";
import { registerSettings } from "./slots";
import { SearchSelect } from "../../core/SearchSelect";

// Settings: the three lists of the register of the team's money, kept by the treasury and the admins: the Voci, the payment methods and
// the accounts.
// Not designed in Figma: the lists of Settings. docs/registro-di-cassa.md

const CASH_SCOPES: { value: CashScope; label: string }[] = [
  { value: "project", label: "On a project" },
  { value: "outside", label: "Outside the budget" },
  { value: "ignore", label: "Ignored" },
];

function Voci() {
  const act = useAction();
  const voci = useQuery({ queryKey: ["cash-categories"], queryFn: treasuryApi.cashCategories });
  const columns: Column<CashListItem>[] = [
    { key: "name", header: "VOCE", cell: (v) => <CommitInput wide value={v.name} label={`Name of ${v.name}`} onCommit={(name) => name !== "" && act(() => treasuryApi.updateCashCategory(v.id, { name }))} /> },
    colorColumn<CashListItem>("voce", (v) => v.name),
    {
      key: "sponsorship",
      header: "SPONSORSHIP BY DEFAULT",
      cell: (v) => (
        <input type="checkbox" aria-label={`${v.name}: sponsorship by default`} checked={v.sponsorship === true} onChange={(e) => act(() => treasuryApi.updateCashCategory(v.id, { sponsorship: e.target.checked }))} />
      ),
    },
    {
      key: "scope",
      header: "COUNTS",
      cell: (v) => (
        <SearchSelect className="input small" label={`${v.name}: where it counts`} value={String(v.scope ?? "project")} onChange={(picked) => act(() => treasuryApi.updateCashCategory(v.id, { scope: picked as CashScope }))} choices={[...CASH_SCOPES.map((s) => ({ value: s.value, label: s.label }))]} />
      ),
    },
    usedBy<CashListItem>(),
    { key: "delete", header: "", num: true, cell: (v) => <DeleteButton label={v.name} usedBy={v.usedBy} onDelete={() => act(() => treasuryApi.deleteCashCategory(v.id))} /> },
  ];
  return (
    <Panel title="Register: Voci" help={<>
        <p>
          The Voce of a movement, as in the sheet of the treasury. Money in on a Voce with the box ticked starts as sponsorship (it owes 11% VAT,
          like an inflow of CASH FLOW): the box of the movement itself stays the one to decide. Renaming a Voce renames it on every movement.
        </p>
        <p>
          <strong>Counts</strong> says where the money of a Voce goes in the budget. <em>On a project</em>: it is spent on a budget line, so it counts through the
          line it is tied to (TO PAY lists the payments still to tie). <em>Outside the budget</em>: a stamp duty, a membership fee, an insurance: it counts in the
          area ADMINISTRATION, in TOTAL, the Gantt and the analyses, as if it were a project. <em>Ignored</em>: the budget already counts it (sponsorship, VAT).
        </p>
      </>}>
      <DataTable title="Voci" columns={columns} rows={voci.data} rowKey={(v) => v.id} empty="No Voci" reorder={{ label: (v) => v.name, onOrder: (order) => act(() => treasuryApi.orderCashCategories(order)) }} />
      <QuickAdd id="new-voce" noun="Voce" label="Name" onAdd={(name) => act(() => treasuryApi.createCashCategory({ name }))} />
    </Panel>
  );
}

function Methods() {
  const act = useAction();
  const methods = useQuery({ queryKey: ["cash-methods"], queryFn: treasuryApi.cashMethods });
  const columns: Column<CashListItem>[] = [
    { key: "name", header: "PAYMENT METHOD", cell: (m) => <CommitInput value={m.name} label={`Name of ${m.name}`} onCommit={(name) => name !== "" && act(() => treasuryApi.renameCashMethod(m.id, name))} /> },
    colorColumn<CashListItem>("cash-method", (m) => m.name),
    usedBy<CashListItem>(),
    { key: "delete", header: "", num: true, cell: (m) => <DeleteButton label={m.name} usedBy={m.usedBy} onDelete={() => act(() => treasuryApi.deleteCashMethod(m.id))} /> },
  ];
  return (
    <Panel title="Register: payment methods" help={<>How a payment was made (bonifico, visa, Paypal…). It is not the account: a payment with Paypal can leave the bank account.</>}>
      <DataTable title="Payment methods" columns={columns} rows={methods.data} rowKey={(m) => m.id} empty="No methods" reorder={{ label: (m) => m.name, onOrder: (order) => act(() => treasuryApi.orderCashMethods(order)) }} />
      <QuickAdd id="new-method" noun="method" label="Name" onAdd={(name) => act(() => treasuryApi.createCashMethod(name))} />
    </Panel>
  );
}

/** The accounts the team's money is kept in (docs/registro-di-cassa.md, §4.1): a movement holds the key of its account, so nothing here touches one. */
function Accounts() {
  const act = useAction();
  const accounts = useQuery({ queryKey: ["cash-accounts"], queryFn: treasuryApi.cashAccounts });
  const countInTotal = (a: CashAccountItem, inTotal: boolean) => {
    const what = inTotal ? "counts in the total" : "stops counting in the total";
    if (window.confirm(`${a.name} ${what}: the Totale of the register and the BANK of CASH FLOW change with it. Go on?`)) void act(() => treasuryApi.updateCashAccount(a.id, { inTotal }));
  };
  const columns: Column<CashAccountItem>[] = [
    { key: "name", header: "ACCOUNT", cell: (a) => <CommitInput value={a.name} label={`Name of ${a.name}`} onCommit={(name) => name !== "" && act(() => treasuryApi.updateCashAccount(a.id, { name }))} /> },
    colorColumn<CashAccountItem>("account", (a) => a.name),
    {
      key: "inTotal",
      header: "COUNTS IN THE TOTAL",
      cell: (a) => <input type="checkbox" aria-label={`${a.name}: counts in the total`} checked={a.inTotal} onChange={(e) => countInTotal(a, e.target.checked)} />,
    },
    {
      key: "closed",
      header: "CLOSED",
      cell: (a) => <input type="checkbox" aria-label={`${a.name}: closed`} checked={a.closed} onChange={(e) => act(() => treasuryApi.updateCashAccount(a.id, { closed: e.target.checked }))} />,
    },
    usedBy<CashAccountItem>(),
    { key: "delete", header: "", num: true, cell: (a) => <DeleteButton label={a.name} usedBy={a.usedBy} onDelete={() => act(() => treasuryApi.deleteCashAccount(a.id))} /> },
  ];
  return (
    <Panel title="Register: accounts" help={<>
        <p>
          Where the team's money is kept: the cash box, the bank account, Paypal… Each account has its columns in CASH REGISTER, in the order of
          this list, and is offered in New movement, Pay and Mark as received. Renaming an account does not touch its movements.
        </p>
        <p>
          <strong>Counts in the total</strong>: the account is part of the Totale of the register and of the BANK of CASH FLOW (in the sheet, Cassa
          and Banca are, Paypal is not). <strong>Closed</strong>: no new movement can go on it, and its columns show only where it has a movement or
          money; its movements stay. An account with movements cannot be deleted: close it.
        </p>
      </>}>
      <DataTable title="Accounts" columns={columns} rows={accounts.data} rowKey={(a) => a.id} empty="No accounts" reorder={{ label: (a) => a.name, onOrder: (order) => act(() => treasuryApi.orderCashAccounts(order)) }} />
      <QuickAdd id="new-account" noun="account" label="Name" onAdd={(name) => act(() => treasuryApi.createCashAccount(name))} />
    </Panel>
  );
}

export function CashListsPanel() {
  return (
    <>
      <Accounts />
      <Voci />
      <Methods />
      {/* what the others keep about the register here: the Voce of a payment by budget category (the bridge to the budget) */}
      <Slot slot={registerSettings} props={{}} />
    </>
  );
}
