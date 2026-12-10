import type { PriceChoice } from "./types";
import { BASES, METHODS } from "./price";
import { Field } from "../../core/ui";
import { SearchSelect } from "../../core/SearchSelect";

/**
 * Which price to show: before VAT, with VAT or what the team pays; the latest purchase or the
 * average of them; and, where it matters, on which day (the price of that day, from the
 * purchases made until then).
 */
export function PriceSelector({
  value, onChange, method = true, date = false,
}: {
  value: PriceChoice;
  onChange: (change: Partial<PriceChoice>) => void;
  method?: boolean;
  date?: boolean;
}) {
  return (
    <div className="inline-form">
      <Field label="Price" htmlFor="price-basis">
        <SearchSelect id="price-basis" className="input small" value={String(value.basis)} onChange={(picked) => onChange({ basis: picked as PriceChoice["basis"] })} choices={[...BASES.map((b) => ({ value: b.value, label: b.label }))]} />
      </Field>
      {method && (
        <Field label="Taken from" htmlFor="price-method">
          <SearchSelect id="price-method" className="input small" value={String(value.method)} onChange={(picked) => onChange({ method: picked as PriceChoice["method"] })} choices={[...METHODS.map((m) => ({ value: m.value, label: m.label }))]} />
        </Field>
      )}
      {date && (
        <Field label="On day" htmlFor="price-date">
          <input id="price-date" className="input small" type="date" min="2000-01-01" max="2100-12-31" value={value.on ?? ""} onChange={(e) => onChange({ on: e.target.value || undefined })} />
        </Field>
      )}
    </div>
  );
}
