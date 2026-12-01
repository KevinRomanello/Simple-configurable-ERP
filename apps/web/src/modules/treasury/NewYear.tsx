import { treasuryApi } from "./api";
import { useAccounts } from "./accounts";
import { DraftNote } from "../../core/DraftNote";
import { Field, FormPanel } from "../../core/ui";
import { useAction } from "../../core/useAction";
import { useDraft } from "../../core/useDraft";

// «New year» of CASH REGISTER (docs/registro-di-cassa.md, §4): a year opened before it has anything, with the balances of its
// 1 January that are known; a balance left empty carries over from where the year before ends.

/** The year typed, and the balance typed for each open account, by key. */
interface YearDraft {
  year: string;
  openings: Record<string, string>;
}

export function NewYear({ years, onDone, onCancel }: { years: number[]; onDone: (year: number) => void; onCancel: () => void }) {
  const act = useAction();
  const accounts = useAccounts().filter((a) => !a.closed);
  // by default the year after the newest one of the register
  const [form, setForm, saved] = useDraft<YearDraft>("cash-year:new", { year: String(Math.max(...years) + 1), openings: {} });
  const typed = form.openings ?? {};
  const year = Number(form.year);
  const valid = Number.isInteger(year) && year >= 2000 && year <= 2100;
  const submit = async () => {
    const openings = Object.fromEntries(accounts.filter((a) => (typed[a.key] ?? "").trim() !== "").map((a) => [a.key, typed[a.key]!.trim().replace(",", ".")]));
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
          <Field key={a.key} label={`Saldo al 01/01 · ${a.name} (€)`} htmlFor={`new-year-${a.key}`}>
            <input
              id={`new-year-${a.key}`}
              className="input small"
              inputMode="decimal"
              placeholder="From the year before"
              value={typed[a.key] ?? ""}
              onChange={(e) => setForm((f) => ({ ...f, openings: { ...f.openings, [a.key]: e.target.value } }))}
            />
          </Field>
        ))}
      </div>
    </FormPanel>
  );
}
