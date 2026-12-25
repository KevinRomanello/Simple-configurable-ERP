import type { AreaSheet, CalcLine, Phase, PhaseCalc } from "../../core/calcTypes";
import { ArrivalPill } from "./ArrivalPill";
import { RowAction } from "../../core/ui";
import { money, moneyE4, quantity } from "../../core/format";
import { useRemembered } from "../../core/useDraft";
import { carSeasonOf, type GridLookups } from "./areaColumns";
import { EditLine } from "./LineDetail";
import { missingMake, missingMakeText } from "./missingMake";

// A project of the budget on a phone, where the grid does not fit: one card per line with what
// matters for the phase chosen (EXPECTED or ACTUAL), the yellow subtotal last. Touching a line opens
// the popup that changes it, with every box of the grid. docs/stile-interfaccia.md

type SheetProject = AreaSheet["projects"][number];

/** What the card says under the name: quantity × unit cost, category, who pays, who sells. */
function summary(line: CalcLine, phase: Phase): string {
  const calc = line[phase];
  if (!calc.figures) return "Nothing written yet";
  return [
    `${quantity(calc.figures.quantityMilli)} × ${moneyE4(calc.figures.unitGrossE4 != null ? calc.unitPriceE4.gross : calc.unitPriceE4.net)}${calc.figures.unitGrossE4 != null ? " with VAT" : ""}`,
    line.category,
    calc.fundName,
    calc.supplierName && `from ${calc.supplierName}`,
  ].filter(Boolean).join(" · ");
}

export function LineCards({ project, phase, lookups, canEdit, onRemove, closed }: {
  project: SheetProject;
  phase: Phase;
  lookups: GridLookups;
  canEdit: boolean;
  onRemove: (line: CalcLine) => void;
  /** The project is closed: only the card of the subtotal. */
  closed: boolean;
}) {
  // the line whose panel is open, remembered with its form: coming back to the page the panel is open with what was written
  const [open, setOpen] = useRemembered<number | null>(`line-cards:${project.id}`, null, (id) => (id === null ? null : `line-edit:${id}`));
  const subtotal = project.subtotal[phase];
  return (
    <ul className="line-cards">
      {(closed ? [] : project.lines).map((line) => {
        const calc = line[phase];
        const otherCar = line.carSeasonId === null ? undefined : carSeasonOf(lookups, line);
        const body = (
          <>
            <span className="line-main">
              <strong>{line.item}</strong>
              {!line.offShelf && (line.brand || line.model) && <span className="muted">{[line.brand, line.model].filter(Boolean).join(" ")}</span>}
              <span className="muted">{summary(line, phase)}</span>
              {otherCar && <span className="pill car">for {otherCar.car}</span>}
              {lookups.arrivals && line.arrival.status !== "planned" && <ArrivalPill status={line.arrival.status} />}
              {calc.shortCents > 0 && <span className="hint error">The funds miss {money(calc.shortCents)}</span>}
              {missingMake(line).length > 0 && <span className="hint warning">{missingMakeText(missingMake(line))}</span>}
              {calc.paidCents > 0 && <span className="hint">{calc.paidCents >= calc.teamFundCents + calc.teamVatCents ? "Paid" : `Paid ${money(calc.paidCents)} of ${money(calc.teamFundCents + calc.teamVatCents)}`}</span>}
            </span>
            <Amount amounts={calc.amounts} />
          </>
        );
        return (
          <li key={line.id}>
            {canEdit ? (
              <button type="button" className="line-card" aria-expanded={open === line.id} onClick={() => setOpen(line.id)}>
                {body}
              </button>
            ) : (
              <div className="line-card">{body}</div>
            )}
            {open === line.id && (
              <RowAction eyebrow="Change line" title={line.item} context={[["Category", line.category ?? "—"], [phase === "estimate" ? "Expected" : "Actual", money(calc.amounts.outflowCents)]]} onClose={() => setOpen(null)}>
                <EditLine line={line} lookups={lookups} onDone={() => setOpen(null)} onRemove={() => onRemove(line)} />
              </RowAction>
            )}
          </li>
        );
      })}
      <li className="line-card total">
        <span className="line-main"><strong>Subtotal</strong></span>
        <Amount amounts={subtotal} />
      </li>
    </ul>
  );
}

/** The money of a card: what leaves the fund register (OUTFLOW), and what a sponsor gives for free when there is something. */
function Amount({ amounts }: { amounts: Pick<PhaseCalc["amounts"], "outflowCents" | "sponsorCents"> }) {
  return (
    <span className="line-amount">
      <strong>{money(amounts.outflowCents)}</strong>
      <span className="muted">outflow</span>
      {amounts.sponsorCents > 0 && <span className="muted">sponsor {money(amounts.sponsorCents)}</span>}
    </span>
  );
}
