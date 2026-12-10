import { faPlus, faThumbtack, faTrash } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import type { Condition, ConditionOp, Filter, Sort } from "@erp/registry";
import { useState } from "react";
import type { RegField } from "./api";
import { Button, IconButton } from "../../core/Button";
import { Chips } from "../../core/Chips";
import { opsFor, WITHIN_PERIODS } from "./registry";
import { SearchSelect } from "../../core/SearchSelect";

// The tools of a view: the conditions of a filter, the sorts, the fields shown. One level of conditions joined
// by AND or OR is what the page edits; the API takes groups inside groups too (docs/anagrafiche.md, §6).

const flatConditions = (filter: Filter | undefined): Condition[] => (filter?.items ?? []).filter((i): i is Condition => !("items" in i));

/** A value of a condition as the person types it: lists as "a, b". */
const valueText = (v: unknown) => (Array.isArray(v) ? v.join(", ") : v === undefined || v === null ? "" : String(v));
const LIST_OPS: ConditionOp[] = ["anyOf", "allOf", "noneOf", "notAllOf"];

/** The period of an "is within" condition: a name, with its number of days or its two days when it needs them. */
function WithinValue({ value, onChange }: { value: unknown; onChange: (v: unknown) => void }) {
  const [name, a, b] = Array.isArray(value) ? value : [value];
  const period = WITHIN_PERIODS.find((p) => p.value === name) ?? WITHIN_PERIODS[0]!;
  const make = (next: string, x?: unknown, y?: unknown) => {
    const p = WITHIN_PERIODS.find((q) => q.value === next)!;
    onChange(p.days ? [next, Number(x ?? 7)] : p.range ? [next, x ?? "", y ?? ""] : next);
  };
  return (
    <>
      <SearchSelect className="input small" label="Period" value={String(period.value)} onChange={(picked) => make(picked)} choices={[...WITHIN_PERIODS.map((p) => ({ value: p.value, label: p.label }))]} />
      {period.days && <input className="input small" type="number" min={0} aria-label="Days" value={String(a ?? 7)} onChange={(e) => make(period.value, e.target.value)} />}
      {period.range && (
        <>
          <input className="input small" type="date" aria-label="From" value={String(a ?? "")} onChange={(e) => make(period.value, e.target.value, b)} />
          <input className="input small" type="date" aria-label="To" value={String(b ?? "")} onChange={(e) => make(period.value, a, e.target.value)} />
        </>
      )}
    </>
  );
}

export function FilterEditor({ fields, filter, onChange, idPrefix }: { fields: RegField[]; filter: Filter | undefined; onChange: (filter: Filter) => void; idPrefix: string }) {
  const join = filter?.join ?? "and";
  const not = filter?.not === true;
  const conditions = flatConditions(filter);
  const usable = fields.filter((f) => f.type !== "button");
  const set = (items: Condition[], j = join, n = not) => onChange({ join: j, items, ...(n ? { not: true } : {}) });
  const update = (i: number, change: Partial<Condition>) => set(conditions.map((c, k) => (k === i ? { ...c, ...change } : c)));

  return (
    <div className="stack tight">
      {conditions.length > 0 && (
        <div className="inline-form">
          {conditions.length > 1 && <Chips label="Join the conditions" value={join} onChange={(j) => set(conditions, j)} options={[{ value: "and", label: "All of them" }, { value: "or", label: "Any of them" }]} />}
          <label className="checkbox">
            <input type="checkbox" checked={not} onChange={(e) => set(conditions, join, e.target.checked)} />
            The records that do not match
          </label>
        </div>
      )}
      {conditions.map((c, i) => {
        const field = fields.find((f) => f.id === c.field);
        const ops = field ? opsFor(field.type) : [];
        const op = ops.find((o) => o.op === c.op);
        return (
          <div key={i} className="inline-form">
            <SearchSelect className="input small" label="Field" value={String(c.field)} onChange={(picked) => update(i, { field: Number(picked), op: opsFor(fields.find((f) => f.id === Number(picked))!.type)[0]!.op, value: undefined })} choices={[...usable.map((f) => ({ value: String(f.id), label: f.name }))]} />
            <SearchSelect className="input small" label="Condition" value={String(c.op)} onChange={(picked) => update(i, { op: picked as ConditionOp, value: picked === "within" ? "pastWeek" : c.op === "within" ? undefined : c.value })} choices={[...ops.map((o) => ({ value: o.op, label: o.label }))]} />
            {c.op === "within" ? (
              <WithinValue value={c.value} onChange={(value) => update(i, { value })} />
            ) : op?.value && field?.type === "select" && !LIST_OPS.includes(c.op) ? (
              <SearchSelect className="input small" label="Value" value={String(valueText(c.value))} onChange={(picked) => update(i, { value: picked })} choices={[{ value: "", label: "\u2014" }, ...(field.options.choices ?? []).map((ch) => ({ value: ch.name, label: ch.name }))]} />
            ) : op?.value ? (
              <input
                id={`${idPrefix}-value-${i}`}
                className="input small"
                aria-label="Value"
                placeholder={LIST_OPS.includes(c.op) ? "a, b, c" : field?.type === "date" ? "YYYY-MM-DD or today-7" : field?.type.includes("link") ? "a name, or @me" : ""}
                value={valueText(c.value)}
                onChange={(e) => update(i, { value: LIST_OPS.includes(c.op) ? e.target.value.split(",").map((s) => s.trim()).filter(Boolean) : e.target.value })}
              />
            ) : null}
            <IconButton icon={faTrash} label="Remove the condition" onClick={() => set(conditions.filter((_, k) => k !== i))} />
          </div>
        );
      })}
      {usable.length > 0 && (
        <div>
          <Button small variant="ghost" icon={faPlus} onClick={() => set([...conditions, { field: usable[0]!.id, op: opsFor(usable[0]!.type)[0]!.op }])}>Add a condition</Button>
        </div>
      )}
    </div>
  );
}

export function SortEditor({ fields, sorts, onChange }: { fields: RegField[]; sorts: Sort[]; onChange: (sorts: Sort[]) => void }) {
  const usable = fields.filter((f) => !["button", "attachment", "json"].includes(f.type));
  return (
    <div className="stack tight">
      {sorts.map((s, i) => (
        <div key={i} className="inline-form">
          <SearchSelect className="input small" label="Sort by" value={String(s.field)} onChange={(picked) => onChange(sorts.map((x, k) => (k === i ? { ...x, field: Number(picked) } : x)))} choices={[...usable.map((f) => ({ value: String(f.id), label: f.name }))]} />
          <Chips label="Direction" value={s.dir} onChange={(dir) => onChange(sorts.map((x, k) => (k === i ? { ...x, dir } : x)))} options={[{ value: "asc", label: "A → Z" }, { value: "desc", label: "Z → A" }]} />
          <IconButton icon={faTrash} label="Remove the sort" onClick={() => onChange(sorts.filter((_, k) => k !== i))} />
        </div>
      ))}
      {usable.length > 0 && (
        <div>
          <Button small variant="ghost" icon={faPlus} onClick={() => onChange([...sorts, { field: usable[0]!.id, dir: "asc" }])}>Add a sort</Button>
        </div>
      )}
    </div>
  );
}

/** The fields to show, ticked; with `onPin`, a pin beside each keeps its column still when the grid scrolls sideways. */
export function FieldsChooser({ fields, hidden, onChange, pinned, onPin }: { fields: RegField[]; hidden: number[]; onChange: (hidden: number[]) => void; pinned?: number[]; onPin?: (pinned: number[]) => void }) {
  // with many fields, a search and «all» or «none» of the ones found (People has more than sixty)
  const [q, setQ] = useState("");
  const found = q.trim() ? fields.filter((f) => f.name.toLowerCase().includes(q.trim().toLowerCase())) : fields;
  const shown = fields.filter((f) => !hidden.includes(f.id)).length;
  return (
    <div className="stack tight">
      {fields.length > 12 && (
        <div className="inline-form">
          <input className="input small" type="search" placeholder="Find a field" aria-label="Find a field" value={q} onChange={(e) => setQ(e.target.value)} />
          <Button small variant="ghost" onClick={() => onChange(hidden.filter((id) => !found.some((f) => f.id === id)))}>Show all</Button>
          <Button small variant="ghost" onClick={() => onChange([...new Set([...hidden, ...found.map((f) => f.id)])])}>Hide all</Button>
          <span className="muted">{shown} of {fields.length} shown</span>
        </div>
      )}
      <div className="checks">
        {found.map((f) => (
          <span key={f.id} className="field-check">
            <label className="checkbox">
              <input type="checkbox" checked={!hidden.includes(f.id)} onChange={(e) => onChange(e.target.checked ? hidden.filter((id) => id !== f.id) : [...hidden, f.id])} />
              {f.name}
            </label>
            {onPin && (
              <button type="button" className={`pin${pinned?.includes(f.id) ? " on" : ""}`} aria-pressed={pinned?.includes(f.id) ?? false} title={pinned?.includes(f.id) ? "Let it scroll" : "Keep the column still"} aria-label={`Keep ${f.name} still`} onClick={() => onPin(pinned?.includes(f.id) ? pinned.filter((id) => id !== f.id) : [...(pinned ?? []), f.id])}>
                <FontAwesomeIcon icon={faThumbtack} />
              </button>
            )}
          </span>
        ))}
      </div>
    </div>
  );
}

/** The sort of a list as the API reads it: `-12,15` (field ids: names may hold commas). */
export const sortParam = (sorts: Sort[]) => sorts.map((s) => `${s.dir === "desc" ? "-" : ""}${s.field}`).join(",");
