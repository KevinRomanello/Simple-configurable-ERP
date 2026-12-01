import { useRef, useState, type ReactNode } from "react";
import { SearchSelect, type Choice } from "./SearchSelect";
import { Tag } from "./Tag";
import { useSaving } from "./useSaving";

/**
 * A cell of a table that reads as plain text and turns into its box on a click, like the cells of the
 * budget grid. Enter or leaving the box saves (only if it changed), Esc leaves it as it was. A `choice`
 * saves as soon as one is picked. While it is being saved the cell reads the new value.
 */
export function EditCell({ kind, value, display, label, options, onCommit }: {
  kind: "text" | "date" | "amount" | "choice";
  /** What the box holds: the text, the day (YYYY-MM-DD), the amount as typed, or the value of the choice. */
  value: string;
  /** How a value is read while the cell is not being changed; by default as it is, or the label of the choice, or a dash when empty. */
  display?: (value: string) => ReactNode;
  label: string;
  /** The choices of a `choice` cell. */
  options?: Choice[];
  /** Saves the new value; until it is done the cell shows it. */
  onCommit: (value: string) => unknown;
}) {
  const [editing, setEditing] = useState(false);
  const [shown, save] = useSaving(value, onCommit);
  const cancelled = useRef(false);

  const finish = (next: string) => {
    setEditing(false);
    if (!cancelled.current && next.trim() !== shown) void save(next.trim());
    cancelled.current = false;
  };
  const keys = (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.key === "Enter") event.currentTarget.blur();
    if (event.key === "Escape") {
      cancelled.current = true;
      event.currentTarget.blur();
    }
  };

  if (!editing) {
    const chosen = options?.find((o) => o.value === shown);
    const read = display ? display(shown) : chosen ? <Tag color={chosen.color}>{chosen.label}</Tag> : shown;
    return (
      <button type="button" className="edit-cell" title="Click to change" aria-label={`Change ${label}`} onClick={() => setEditing(true)}>
        {shown === "" ? <span className="faint">—</span> : read}
      </button>
    );
  }
  if (kind === "choice") {
    return (
      <SearchSelect autoFocus label={label} value={shown} choices={options ?? []} onChange={finish} onClose={() => setEditing(false)} />
    );
  }
  return (
    <input
      autoFocus
      className="input small"
      type={kind === "date" ? "date" : kind === "amount" ? "number" : "text"}
      min={kind === "amount" ? "0" : kind === "date" ? "2000-01-01" : undefined}
      max={kind === "date" ? "2100-12-31" : undefined}
      step={kind === "amount" ? "0.01" : undefined}
      maxLength={kind === "text" ? 500 : undefined}
      defaultValue={shown}
      aria-label={label}
      onFocus={(e) => kind !== "date" && e.currentTarget.select()}
      onBlur={(e) => finish(e.target.value)}
      onKeyDown={keys}
    />
  );
}
