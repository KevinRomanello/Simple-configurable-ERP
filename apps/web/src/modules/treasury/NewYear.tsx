import { treasuryApi } from "./api";
import { useAccounts } from "./accounts";
import type { CashAccount } from "./types";
import { DraftNote } from "../../core/DraftNote";
import { Field, FormPanel } from "../../core/ui";
import { useAction } from "../../core/useAction";
import { useDraft } from "../../core/useDraft";

// «New year» of CASH REGISTER (docs/registro-di-cassa.md, §4): a year opened before it has anything, with the balances of its
// 1 January that are known; a balance left empty carries over from where the year before ends.

type YearDraft = { year: string } & Record<CashAccount, string>;

export function NewYear({ years, onDone, onCancel }: { years: number[]; onDone: (year: number) => void; onCancel: () => void }) {
  const act = useAction();
  const accounts = useAccounts();
  // by default the year after the newest one of the register
  const [form, setForm, saved] = useDraft<YearDraft>("cash-year:new", { year: String(Math.max(...years) + 1), cash: "", bank: "", paypal: "" });
  const year = Number(form.year);
  const valid = Number.isInteger(year) && year >= 2000 && year <= 2100;
  const submit = async () => {
    const openings = Object.fromEntries(accounts.filter((a) => form[a.value].trim() !== "").map((a) => [a.value, form[a.value].trim().replace(",", ".")]));
    if (await act(() => treasuryApi.addCashYear({ year, openings }))) {
      saved.discard();
      onDone(year);
    }
  };
  return (
    <FormPanel
      title="New year"
      description="A year of the register that can be opened before it has any movement, also one gone by, to type the movements of the sheet of that year. The balance of an account on 1 January is optional: left empty, the account carries over what it holds at the end of the year before. Movements of a year gone by also count in the seasons they fall in: from September to December they are part of the season that starts that year, in CASH FLOW, ADMINISTRATION and TO PAY."
      submitLabel={valid ? `Add ${year}` : "Add the year"}
      canSubmit={valid}
      onSubmit={submit}
      onCancel={() => saved.leave(onCancel)}
      layout="stack"
    >
      <DraftNote draft={saved} />
      <div className="form-grid">
        <Field label="Year" htmlFor="new-year">
          <input id="new-year" className="input small" type="number" min="2000" max="2100" step="1" value={form.year} onChange={(e) => setForm((f) => ({ ...f, year: e.target.value }))} />
        </Field>
        {accounts.map((a) => (
          <Field key={a.value} label={`Saldo al 01/01 · ${a.label} (€)`} htmlFor={`new-year-${a.value}`}>
            <input
              id={`new-year-${a.value}`}
              className="input small"
              inputMode="decimal"
              placeholder="From the year before"
              value={form[a.value]}
              onChange={(e) => setForm((f) => ({ ...f, [a.value]: e.target.value }))}
            />
          </Field>
        ))}
      </div>
    </FormPanel>
  );
}
