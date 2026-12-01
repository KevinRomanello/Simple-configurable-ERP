import { useMemo, useState } from "react";
import { useAccountChoices } from "./accounts";
import { treasuryApi } from "./api";
import { inPeriod, startDayOf } from "./period";
import type { CashAccount, CashEntryBody, CashEntryRow, CashListItem, Period } from "./types";
import { DraftNote } from "../../core/DraftNote";
import { date, decimalText } from "../../core/format";
import { useNotify } from "../../core/Notice";
import { SearchSelect } from "../../core/SearchSelect";
import { todayIso } from "../../core/today";
import { Field, FormPanel } from "../../core/ui";
import { useAction } from "../../core/useAction";
import { useDraft } from "../../core/useDraft";
import { choicesWithNone, useLabels, type Labels } from "../../platform/labels";

// The form of a movement of the register: a new one, or a whole one to change. docs/registro-di-cassa.md

/** The entries of a list of the register to choose from, with their labels. */
export const listChoices = (labels: Labels, kind: string, list: CashListItem[] = []) => choicesWithNone(labels, kind, list.map((i) => ({ value: String(i.id), label: i.name })));

/** What a movement saved outside the period shown says (it is not in the list any more). */
export const outsideNote = (on: string, period: Period) => `Saved on ${date(on)}: it is not in the period shown (${period.name})`;

/** What the boxes of a movement hold, as typed: the ids are texts, the amount is positive. */
interface Draft {
  on: string;
  description: string;
  categoryId: string;
  methodId: string;
  /** The key of the account; empty: the one proposed for its kind (the account of the newest movement of the same kind). */
  account: CashAccount;
  direction: "in" | "out";
  amount: string;
  invoiceChecked: boolean;
  sponsorship: boolean;
}

const newDraft = (on: string, account: CashAccount): Draft => ({
  on, description: "", categoryId: "", methodId: "", account, direction: "out", amount: "", invoiceChecked: false, sponsorship: false,
});

const draftOf = (e: CashEntryRow): Draft => ({
  on: e.on,
  description: e.description,
  categoryId: e.categoryId === null ? "" : String(e.categoryId),
  methodId: e.methodId === null ? "" : String(e.methodId),
  account: e.account,
  direction: e.cents > 0 ? "in" : "out",
  amount: decimalText(Math.abs(e.cents), 2),
  invoiceChecked: e.invoiceChecked,
  sponsorship: e.sponsorship,
});

const bodyOf = (d: Draft): CashEntryBody => ({
  on: d.on,
  description: d.description.trim(),
  categoryId: d.categoryId === "" ? null : Number(d.categoryId),
  methodId: d.methodId === "" ? null : Number(d.methodId),
  account: d.account,
  direction: d.direction,
  amount: d.amount,
  invoiceChecked: d.invoiceChecked,
  sponsorship: d.direction === "in" && d.sponsorship,
});

const complete = (d: Draft) => d.on !== "" && Number(d.amount) > 0;

/**
 * The form of a movement. Without `entry` it is the form of a new one, opened by the yellow button of the
 * header: it stays open so that a batch can be typed, keeping the day and the account. With `entry` it
 * changes that movement (the pencil of a row), also its account and whether it is money in or out, which
 * the cells of the table cannot do, and closes when saved.
 */
export function MovementForm({ entry, period, categories, methods, onClose }: { entry?: CashEntryRow; period: Period; categories: CashListItem[]; methods: CashListItem[]; onClose: () => void }) {
  const act = useAction();
  const notify = useNotify();
  const labels = useLabels();
  // what an empty form is: after a movement is added the form stays open with the same day and account, and that is the new empty form;
  // the first day is today, when today is in the period shown (else its last day, or its first); the account is the one proposed
  const [empty, setEmpty] = useState<Draft>(() => newDraft(startDayOf(period, todayIso()), ""));
  // a movement's boxes as it is now: an untouched form follows it when it changes (Ctrl+Z, another person)
  const initial = useMemo(() => (entry ? draftOf(entry) : empty), [entry, empty]);
  // what is written is kept while it is typed (docs/stile-interfaccia.md); an edit started from the values read, and if they change meanwhile it says so
  const [draft, setDraft, saved] = useDraft<Draft>(entry ? `cash-movement:${entry.id}` : "cash-movement:new", initial, { base: entry ? JSON.stringify(draftOf(entry)) : null });
  const { choices: accountChoices, proposed } = useAccountChoices(draft.direction, entry?.account);
  const account = draft.account || proposed;
  const [last, setLast] = useState("");
  const form = entry ? "edit-move" : "new-move";
  const change = (part: Partial<Draft>) => setDraft((d) => ({ ...d, ...part }));
  const choose = (categoryId: string) => {
    const voce = categories.find((c) => String(c.id) === categoryId);
    // the Voce can say that money in on it is sponsorship; the box stays the person's to change
    change({ categoryId, ...(draft.direction === "in" && voce ? { sponsorship: voce.sponsorship === true } : {}) });
  };
  // a movement saved on a day outside the period goes out of the list: the person is told where it went
  const tellIfOutside = () => !inPeriod(period, draft.on) && notify("info", outsideNote(draft.on, period));
  const add = async () => {
    if (entry) {
      if (await act(() => treasuryApi.updateCashEntry(entry.id, bodyOf({ ...draft, account })))) {
        tellIfOutside();
        saved.discard();
        onClose();
      }
      return;
    }
    if (await act(() => treasuryApi.createCashEntry(bodyOf({ ...draft, account })))) {
      tellIfOutside();
      setLast(`Added: ${draft.description.trim() || "movement"}, ${draft.direction === "in" ? "Entrate" : "Uscite"} ${draft.amount} (${accountChoices.find((a) => a.value === account)?.label})`);
      const next = newDraft(draft.on, account);
      saved.discard();
      setEmpty(next);
      setDraft(next);
    }
  };
  return (
    <FormPanel
      title={entry ? "Change movement" : "New movement"}
      description={entry ? "Everything about this movement, also the account and whether it is money in or out. The other boxes can also be changed with a click in the table." : "One movement of money on one account, like a row of the sheet. After Add the form stays open with the same day and account, to type the next one."}
      submitLabel={entry ? "Save movement" : "Add movement"}
      canSubmit={complete(draft) && account !== ""}
      onSubmit={add}
      onCancel={() => saved.leave(onClose)}
      layout="stack"
    >
      <DraftNote draft={saved} name={entry?.description} />
      <div className="form-grid">
        <Field label="Data" htmlFor={`${form}-on`}>
          <input id={`${form}-on`} className="input small" type="date" min="2000-01-01" max="2100-12-31" value={draft.on} onChange={(e) => change({ on: e.target.value })} />
        </Field>
        <Field label="Conto" htmlFor={`${form}-account`}>
          <SearchSelect id={`${form}-account`} value={account} onChange={(key) => change({ account: key })} choices={accountChoices} />
        </Field>
        <Field label="Entrate o uscite" htmlFor={`${form}-direction`}>
          <select id={`${form}-direction`} className="input small" value={draft.direction} onChange={(e) => change({ direction: e.target.value as "in" | "out", ...(e.target.value === "out" ? { sponsorship: false } : {}) })}>
            <option value="out">Uscite (money out)</option>
            <option value="in">Entrate (money in)</option>
          </select>
        </Field>
        <Field label="Importo (€)" htmlFor={`${form}-amount`}>
          <input id={`${form}-amount`} className="input small" type="number" min="0" step="0.01" placeholder="0,00" value={draft.amount} onChange={(e) => change({ amount: e.target.value })} />
        </Field>
        <Field label="Descrizione" htmlFor={`${form}-description`} className="wide">
          <input id={`${form}-description`} className="input small" maxLength={500} autoFocus value={draft.description} onChange={(e) => change({ description: e.target.value })} />
        </Field>
        <Field label="Voce" htmlFor={`${form}-voce`}>
          <SearchSelect id={`${form}-voce`} value={draft.categoryId} onChange={choose} choices={listChoices(labels, "voce", categories)} />
        </Field>
        <Field label="Metodo di pagamento" htmlFor={`${form}-method`}>
          <SearchSelect id={`${form}-method`} value={draft.methodId} onChange={(methodId) => change({ methodId })} choices={listChoices(labels, "cash-method", methods)} />
        </Field>
      </div>
      <label className="checkbox">
        <input type="checkbox" checked={draft.invoiceChecked} onChange={(e) => change({ invoiceChecked: e.target.checked })} />
        Check fattura
      </label>
      <label className="checkbox">
        <input type="checkbox" disabled={draft.direction === "out"} checked={draft.direction === "in" && draft.sponsorship} onChange={(e) => change({ sponsorship: e.target.checked })} />
        Sponsorship (money in only: it owes 11% VAT)
      </label>
      {last && <p className="muted" role="status">{last}</p>}
    </FormPanel>
  );
}
