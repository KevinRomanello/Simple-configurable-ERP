import { faTrash } from "@fortawesome/free-solid-svg-icons";
import { useId, useMemo, type ReactNode } from "react";
import { budgetApi } from "./api";
import type { CalcLine, Phase } from "../../core/calcTypes";
import { Button, IconButton } from "../../core/Button";
import { DraftNote } from "../../core/DraftNote";
import { SearchSelect } from "../../core/SearchSelect";
import { Field, FormActions, Panel, SaveButton, SaveForm } from "../../core/ui";
import { date, money, moneyE4, quantity } from "../../core/format";
import { editDraft, linePatch, PHASES, severalFunds, type EditDraft } from "./lineEdit";
import type { PhaseDraft } from "./lineDraft";
import { useAction } from "../../core/useAction";
import { useDraft } from "../../core/useDraft";
import { useSlot } from "../../core/slots";
import { doneOn } from "./slots";
import { choicesWithNone, Label } from "../../platform/labels";
import { carLabel } from "../../platform/season";
import { carSeasonOf, fundTip, namesOf, type GridLookups } from "./areaColumns";
import { BrandModelFields, CarField, PhaseFields } from "./NewLine";

// Everything about one line of the budget, with EXPECTED beside ACTUAL: what a click on its row opens in the compact view, and on its
// card on a phone. Who may change the area gets the form, who may only look the same things to read. docs/stile-interfaccia.md

const PHASE_NAME: Record<Phase, string> = { estimate: "EXPECTED", actual: "ACTUAL" };

/** What is worked out from a phase of the line as it is saved: the amounts, who pays what, and where the goods are. */
function phaseNumbers(line: CalcLine, phase: Phase, lookups: GridLookups): string[] {
  const { amounts, shares, figures, arrivalDate } = line[phase];
  if (!figures) return [];
  return [
    `Net ${money(amounts.netCents)} · VAT ${money(amounts.vatCents)} · outflow ${money(amounts.outflowCents)}`,
    ...(amounts.sponsorCents > 0 ? [`${money(amounts.sponsorCents)} given for free by the sponsor`] : []),
    // one fund that pays everything is already in CASH FROM
    ...(shares.length > 1 || line[phase].shortCents > 0 || line[phase].paidCents > 0 ? (fundTip(line, phase, lookups)?.split("\n") ?? []) : []),
    ...(phase === "actual" && lookups.arrivals && line.arrival.status !== "planned"
      ? [`Arrived ${quantity(line.arrival.receivedMilli)} of ${quantity(line.arrival.boughtMilli)}${arrivalDate ? `, the last on ${date(arrivalDate)}` : ""}`]
      : []),
  ];
}

function PhaseNumbers({ line, phase, lookups }: { line: CalcLine; phase: Phase; lookups: GridLookups }) {
  const numbers = phaseNumbers(line, phase, lookups);
  if (numbers.length === 0) return null;
  return (
    <ul className="line-numbers">
      {numbers.map((text) => <li key={text}>{text}</li>)}
    </ul>
  );
}

/** Every box of a line, as it is now; Save sends only what was changed (with the version read, like a cell of the grid). */
export function EditLine({ line, lookups, onDone, onRemove }: { line: CalcLine; lookups: GridLookups; onDone: () => void; onRemove: () => void }) {
  const act = useAction();
  const idPrefix = useId();
  // the boxes as the line is now: an untouched form follows the line when it changes (Ctrl+Z, another person)
  const initial = useMemo(() => editDraft(line), [line]);
  // what is written is kept while it is typed; if the line changed meanwhile (its version) the draft says so
  const [draft, setDraft, saved] = useDraft<EditDraft>(`line-edit:${line.id}`, initial, { base: line.version });
  const patch = linePatch(draft, line, lookups);
  const off = lookups.offShelf.includes(draft.category);
  const [work] = useSlot(doneOn);
  const tie = off && work && draft.doneOn !== undefined ? draft.doneOn : null;
  const patched = Object.keys(patch).length > 1;
  const changed = patched || tie !== null;
  const change = (part: Partial<EditDraft>) => setDraft((d) => ({ ...d, ...part }));
  const changePhase = (phase: Phase) => (part: Partial<PhaseDraft>) => setDraft((d) => ({ ...d, [phase]: { ...d[phase], ...part } }));

  const save = async () => {
    if (
      await act(async () => {
        // the tie first: it has no version, so doing it again after a refusal of the line changes nothing
        if (tie !== null) await work!.save(line.id, tie);
        if (patched) await budgetApi.updateLine(line.id, patch);
      })
    ) {
      saved.discard();
      onDone();
    }
  };

  return (
    <Panel title={`Change ${line.item}`}>
      <SaveForm className="stack tight" onSave={save}>
        <DraftNote draft={saved} name={line.item} />
        <div className="form-grid">
          <Field label="Item" htmlFor={`${idPrefix}-item`}>
            <input id={`${idPrefix}-item`} className="input small" maxLength={500} value={draft.item} onChange={(e) => change({ item: e.target.value })} />
          </Field>
          {!off && <BrandModelFields idPrefix={idPrefix} brand={draft.brand} model={draft.model} onChange={change} />}
          <Field label="Category" htmlFor={`${idPrefix}-category`}>
            <SearchSelect id={`${idPrefix}-category`} value={draft.category} onChange={(category) => change({ category })} choices={choicesWithNone(lookups.labels, "category", namesOf(lookups.categories))} />
          </Field>
          <Field label="Priority" htmlFor={`${idPrefix}-priority`}>
            <SearchSelect id={`${idPrefix}-priority`} value={draft.priority} onChange={(priority) => change({ priority })} choices={choicesWithNone(lookups.labels, "priority", namesOf(lookups.priorities))} />
          </Field>
          {off && work && <work.Field id={`${idPrefix}-done-on`} lineId={line.id} value={draft.doneOn} onChange={(itemId) => change({ doneOn: itemId })} />}
          <CarField id={`${idPrefix}-car`} value={draft.car} lookups={lookups} onChange={(car) => change({ car })} />
          <Field label="Note" htmlFor={`${idPrefix}-note`} className="wide">
            <input id={`${idPrefix}-note`} className="input small" maxLength={5000} value={draft.note} onChange={(e) => change({ note: e.target.value })} />
          </Field>
        </div>
        <div className="two-columns">
          {PHASES.map((phase) => (
            <div key={phase} className="stack tight">
              <PhaseFields idPrefix={idPrefix} phase={phase} draft={draft[phase]} lookups={lookups} onChange={changePhase(phase)}
                fixedFunds={severalFunds(line, phase) ? (line[phase].fundName ?? "") : undefined} />
              <PhaseNumbers line={line} phase={phase} lookups={lookups} />
            </div>
          ))}
        </div>
        <FormActions>
          <SaveButton small disabled={!changed || draft.item.trim() === ""}>Save</SaveButton>
          <Button small variant="ghost" onClick={() => saved.leave(onDone)}>Cancel</Button>
          <span className="spacer" />
          <IconButton icon={faTrash} label={`Delete ${line.item}`} danger onClick={onRemove} />
        </FormActions>
      </SaveForm>
    </Panel>
  );
}

/** The same things of a line for someone who may only look. */
export function LineFacts({ line, lookups }: { line: CalcLine; lookups: GridLookups }) {
  const season = carSeasonOf(lookups, line);
  return (
    <div className="stack tight">
      <Facts rows={[["Category", line.category && <Label kind="category" value={line.category} name={line.category} />], ["Priority", line.priority && <Label kind="priority" value={line.priority} name={line.priority} />], ["Car", season && carLabel(season)], ["Note", line.note]]} />
      <div className="two-columns">
        {PHASES.map((phase) => {
          const calc = line[phase];
          return (
            <div key={phase} className="subsection">
              <h3>{PHASE_NAME[phase]}</h3>
              {calc.figures ? (
                <Facts
                  rows={[
                    ["Quantity", quantity(calc.figures.quantityMilli)],
                    ["Net unit cost", moneyE4(calc.unitPriceE4.net)],
                    ["Unit cost with VAT", moneyE4(calc.unitPriceE4.gross)],
                    ["Cash from", calc.fundName],
                    ["Bought from", calc.supplierName],
                    ["Purchase date", date(calc.figures.purchaseDate)],
                    ["Arrival date", date(calc.arrivalDate)],
                  ]}
                />
              ) : (
                <p className="muted">Nothing written yet.</p>
              )}
              <PhaseNumbers line={line} phase={phase} lookups={lookups} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="line-facts">
      {rows.map(([name, value]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{value || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
