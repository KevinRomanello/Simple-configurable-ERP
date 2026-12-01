import { useSaving } from "./useSaving";

/** A tick in a table that saves as soon as it is clicked: it changes at once, and goes back by itself if the change is refused. */
export function CheckCell({ label, checked, disabled, onCommit }: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  /** Saves the tick; until it is done the box shows the new one. */
  onCommit: (checked: boolean) => unknown;
}) {
  const [shown, save] = useSaving(checked, onCommit);
  return <input type="checkbox" aria-label={label} checked={shown} disabled={disabled} onChange={(e) => save(e.target.checked)} />;
}
