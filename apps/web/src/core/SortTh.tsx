import { faSort, faSortDown, faSortUp } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import type { ThHTMLAttributes } from "react";
import type { SortControl } from "./sort";
import { useHoverTip } from "./ui/HoverTip";

/**
 * The header you click to sort by: its title and a small arrow (grey while the column is not the
 * one sorted by). Every table and the budget grid draw it with this, so it looks the same everywhere.
 */
export function SortButton({ label, direction, onClick, titled = true }: {
  label: string;
  direction: 1 | -1 | 0;
  onClick: () => void;
  /** False where the heading has an explanation of its own: two popups would cover each other. */
  titled?: boolean;
}) {
  return (
    <button type="button" className="th-sort" onClick={onClick} title={titled ? `Sort by ${label.toLowerCase()}` : undefined}>
      {label}
      <FontAwesomeIcon icon={direction === 1 ? faSortUp : direction === -1 ? faSortDown : faSort} className={direction === 0 ? "faint" : ""} />
    </button>
  );
}

/**
 * A table header you can click to sort by its column; click again to turn the order round, once more for the original order. `help` is
 * what the column is, shown when the pointer rests on it.
 */
export function SortTh({
  sort, by, help, children, ...th
}: { sort: SortControl; by: string; help?: string; children: string } & Omit<ThHTMLAttributes<HTMLTableCellElement>, "children">) {
  const direction = sort.state?.key === by ? sort.state.direction : 0;
  const { props, tip } = useHoverTip(help);
  return (
    <th {...th} {...props} aria-sort={direction === 1 ? "ascending" : direction === -1 ? "descending" : "none"}>
      <SortButton label={children} direction={direction} onClick={() => sort.toggle(by)} titled={!help} />
      {tip}
    </th>
  );
}

/** A table header with nothing to sort by (the name of a group of columns), and what it is when the pointer rests on it. */
export function HelpTh({ help, children, ...th }: { help?: string } & ThHTMLAttributes<HTMLTableCellElement>) {
  const { props, tip } = useHoverTip(help);
  return (
    <th {...th} {...props}>
      {children}
      {tip}
    </th>
  );
}
