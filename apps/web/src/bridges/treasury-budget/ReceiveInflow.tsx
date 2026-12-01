import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { treasuryBudgetApi } from "./api";
import { registerLists, useAccountChoices, type CashAccount } from "../../modules/treasury/public";
import type { Inflow } from "../../modules/budget/public";
import { SearchSelect } from "../../core/SearchSelect";
import { choicesWithNone, useLabels } from "../../platform/labels";
import { Field, FormPanel } from "../../core/ui";
import { date, moneyFromDecimal } from "../../core/format";
import { todayIso } from "../../core/today";
import { useAction } from "../../core/useAction";
import { fieldSetter, useDraft } from "../../core/useDraft";
import { DraftNote } from "../../core/DraftNote";


/**
 * "Mark as received": an expected inflow has arrived. Either the movement is made now in the register
 * (the day, the account and the amount that really came in), or it is already there (typed by hand,
 * or imported from the sheet of the treasury) and only gets tied to the inflow.
 */
/** `compact` is the short form for the popover: the day, the account and the amount of a new movement (the Voce is the sponsorships' one). */
/** What is written in the form that marks an inflow as received. */
interface ReceiveInflowDraft {
  mode: "new" | "existing";
  on: string;
  /** Empty: the account of the newest money in, if it is open (the register proposes it). */
  account: CashAccount;
  amount: string;
  categoryId: string;
  methodId: string;
  entryId: string;
}

export function ReceiveInflow({ inflow, compact = false, onClose }: { inflow: Inflow; compact?: boolean; onClose: () => void }) {
  const act = useAction();
  const labels = useLabels();
  const categories = useQuery({ queryKey: ["cash-categories"], queryFn: registerLists.voci });
  const methods = useQuery({ queryKey: ["cash-methods"], queryFn: registerLists.methods });
  const receivable = useQuery({ queryKey: ["receivable"], queryFn: treasuryBudgetApi.receivable });
  const [initial] = useState<ReceiveInflowDraft>(() => ({ mode: "new", on: todayIso(), account: "", amount: inflow.amount, categoryId: "", methodId: "", entryId: "" }));
  // what is written is kept while it is typed (the compact form and the full one are the same draft)
  const [form, setForm, saved] = useDraft<ReceiveInflowDraft>(`receive-inflow:${inflow.id}`, initial);
  const { mode, on, amount, categoryId, methodId, entryId } = form;
  const accounts = useAccountChoices("in");
  const account = form.account || accounts.proposed;
  const set = fieldSetter(setForm);
  const setMode = set("mode");
  const setOn = set("on");
  const setAccount = set("account");
  const setAmount = set("amount");
  const setCategoryId = set("categoryId");
  const setMethodId = set("methodId");
  const setEntryId = set("entryId");

  // a sponsorship goes under the Voce of the sponsorships, as the sheet of the treasury does
  const sponsorshipVoce = inflow.sponsorship ? categories.data?.find((c) => c.sponsorship)?.id : undefined;
  useEffect(() => {
    if (sponsorshipVoce !== undefined) setForm((f) => ({ ...f, categoryId: f.categoryId || String(sponsorshipVoce) }));
  }, [sponsorshipVoce]);

  // the movements of the same amount first: most likely the one
  const choices = [...(receivable.data ?? [])]
    .sort((a, b) => Number(Number(b.amount) === Number(inflow.amount)) - Number(Number(a.amount) === Number(inflow.amount)))
    .map((e) => ({ value: String(e.id), label: `${date(e.on)} · ${e.description || "(no description)"} · ${moneyFromDecimal(e.amount)}` }));

  const submit = async () => {
    const body =
      mode === "existing"
        ? { entryId: Number(entryId) }
        : { on, account, amount, categoryId: categoryId === "" ? null : Number(categoryId), methodId: methodId === "" ? null : Number(methodId) };
    if (await act(() => treasuryBudgetApi.receiveInflow(inflow.id, body))) {
      saved.discard();
      onClose();
    }
  };

  return (
    <FormPanel
      title={`Mark as received: ${inflow.sourceName}`}
      description={compact ? undefined : `Expected ${moneyFromDecimal(inflow.amount)}${inflow.inflowDate ? ` on ${date(inflow.inflowDate)}` : ""}. From then on the cash flow counts the day and the amount of the movement, and the money is in the BANK.`}
      submitLabel="Mark as received"
      canSubmit={mode === "existing" ? entryId !== "" : on !== "" && Number(amount) > 0 && account !== ""}
      onSubmit={submit}
      onCancel={() => saved.leave(onClose)}
      layout="stack"
    >
      <DraftNote draft={saved} name={inflow.sourceName} />
      {!compact && (
        <div className="inline-form">
          <label className="checkbox">
            <input type="radio" name="receive-mode" checked={mode === "new"} onChange={() => setMode("new")} />
            Add the movement to the register
          </label>
          <label className="checkbox">
            <input type="radio" name="receive-mode" checked={mode === "existing"} onChange={() => setMode("existing")} />
            It is already in the register
          </label>
        </div>
      )}
      {mode === "new" ? (
        <div className="form-grid">
          <Field label="Data" htmlFor="receive-on">
            <input id="receive-on" className="input small" type="date" min="2000-01-01" max="2100-12-31" value={on} onChange={(e) => setOn(e.target.value)} />
          </Field>
          <Field label="Conto" htmlFor="receive-account">
            <SearchSelect id="receive-account" value={account} onChange={setAccount} choices={accounts.choices} />
          </Field>
          <Field label="Importo (€)" htmlFor="receive-amount">
            <input id="receive-amount" className="input small" type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
          {!compact && (
            <>
              <Field label="Voce" htmlFor="receive-voce">
                <SearchSelect id="receive-voce" value={categoryId} onChange={setCategoryId} choices={choicesWithNone(labels, "voce", (categories.data ?? []).map((c) => ({ value: String(c.id), label: c.name })))} />
              </Field>
              <Field label="Metodo di pagamento" htmlFor="receive-method">
                <SearchSelect id="receive-method" value={methodId} onChange={setMethodId} choices={choicesWithNone(labels, "cash-method", (methods.data ?? []).map((m) => ({ value: String(m.id), label: m.name })))} />
              </Field>
            </>
          )}
        </div>
      ) : (
        <Field label="Movement of the register (money in, not yet tied to an inflow)" htmlFor="receive-entry">
          <SearchSelect id="receive-entry" value={entryId} onChange={setEntryId} choices={[{ value: "", label: "—" }, ...choices]} />
        </Field>
      )}
    </FormPanel>
  );
}
