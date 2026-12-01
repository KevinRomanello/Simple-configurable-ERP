import { faCheck, faPalette } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import type { CustomCellEditorProps } from "ag-grid-react";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import { createPortal } from "react-dom";
import { scrollToReveal } from "./listScroll";
import { Swatches } from "./Swatches";
import { Tag } from "./Tag";

/** The width of the list of a grid cell, as in `.search-editor` (theme/components.css). */
const EDITOR_WIDTH = 220;

/** One thing to choose: what is stored, and what the person reads. */
export interface Choice {
  value: string;
  label: string;
  /** The colour of its label, when it has one. */
  color?: string | null;
  /** Changes that colour from the menu itself, for who may («Edit colours»). */
  recolor?: Recolor;
}

/** The colours a choice can have, what not choosing one is called, and how the one chosen is saved. */
export interface Recolor {
  colors: string[];
  none: string;
  save: (color: string | null) => void;
}

/** The colours of a menu being changed: while they are, a choice opens its colours instead of being chosen. */
function useRecolor(choices: Choice[]) {
  const [on, setOn] = useState(false);
  const [opened, setOpened] = useState<string | null>(null);
  return {
    can: choices.some((c) => c.recolor),
    on,
    opened,
    toggle: () => {
      setOn(!on);
      setOpened(null);
    },
    open: (choice: Choice) => setOpened(choice.recolor && choice.value !== opened ? choice.value : null),
    stop: () => setOn(false),
  };
}

/** The choices whose text contains what was typed (any case), in their own order. */
function matching(choices: Choice[], query: string): Choice[] {
  const wanted = query.trim().toLowerCase();
  return wanted === "" ? choices : choices.filter((c) => c.label.toLowerCase().includes(wanted));
}

/** Scrolls the list (and only the list, not the page) by the least that shows its `index`-th option. */
function reveal(list: HTMLElement, index: number) {
  const option = list.children[index] as HTMLElement | undefined;
  if (!option) return;
  // the position inside the list's content: from the screen positions, because the option's offsetTop
  // depends on which ancestor is positioned (the list is absolute in a form and static in a grid cell)
  const top = option.getBoundingClientRect().top - list.getBoundingClientRect().top - list.clientTop + list.scrollTop;
  // «Edit colours» covers the bottom of the list
  const covered = list.querySelector<HTMLElement>(".recolor")?.offsetHeight ?? 0;
  list.scrollTop = scrollToReveal(list.scrollTop, list.clientHeight - covered, top, top + option.offsetHeight);
}

/**
 * The list under the box: the arrows move, Enter and a click choose. The highlighted option always stays in
 * sight: when the arrows (or a new search) move it out of the visible part, the list scrolls to it. Under the choices, for who may
 * change their colours, «Edit colours» (with the keyboard they are changed in Settings).
 */
function Options({ shown, active, query, value, onPick, onHover, listId, recolor, floating }: {
  shown: Choice[];
  active: number;
  query: string;
  value: string;
  onPick: (choice: Choice) => void;
  onHover: (index: number) => void;
  listId: string;
  recolor: ReturnType<typeof useRecolor>;
  /** Where to draw it on the screen, when it floats over the page instead of sitting under its box. */
  floating?: CSSProperties;
}) {
  const list = useRef<HTMLUListElement>(null);
  // Set when the mouse moves the highlight: that option is under the pointer, so it is in sight, and scrolling
  // would slide the options from under the pointer (the highlight would run down the list by itself).
  const byMouse = useRef(false);
  useEffect(() => {
    if (byMouse.current) byMouse.current = false;
    else if (list.current) reveal(list.current, active);
  }, [active, query]);
  // the colours that open under a choice are in sight too
  const colouring = shown.findIndex((c) => c.value === recolor.opened);
  useEffect(() => {
    if (list.current && colouring >= 0) reveal(list.current, colouring);
  }, [colouring]);
  return (
    // mouse-down on the list itself (its scroll bar) must not take the focus from the box either: the list would close
    <ul id={listId} ref={list} role="listbox" className={`search-list${floating ? " floating" : ""}`} style={floating} onMouseDown={(e) => e.preventDefault()}>
      {shown.map((c, i) => (
        <li
          key={c.value}
          role="option"
          aria-selected={c.value === value}
          className={`${i === active ? "active " : ""}${c.value === value ? "selected" : ""}`}
          // mouse-down, not click: the box would lose focus (and close the list) before a click arrived
          onMouseDown={(e) => {
            e.preventDefault();
            onPick(c);
          }}
          // mouse-move, not enter: when the list scrolls under a resting pointer the browser sends an "enter" for the
          // option now beneath it, and the highlight would jump away from the one the arrows have just chosen
          onMouseMove={() => {
            if (i === active) return; // nothing changes, so no effect would run to clear the flag
            byMouse.current = true;
            onHover(i);
          }}
        >
          {c.label ? <Tag color={c.color}>{c.label}</Tag> : "—"}
          {c.recolor && c.value === recolor.opened && (
            // a press on a colour is not a press on the choice, and leaves the focus in the box
            <div
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
            >
              <Swatches colors={c.recolor.colors} value={c.color} name={c.label} none={c.recolor.none} onChoose={c.recolor.save} />
            </div>
          )}
        </li>
      ))}
      {shown.length === 0 && <li className="none">Nothing found</li>}
      {recolor.can && (
        <li role="presentation" className="recolor">
          <button type="button" tabIndex={-1} aria-pressed={recolor.on} onClick={recolor.toggle}>
            <FontAwesomeIcon icon={recolor.on ? faCheck : faPalette} /> {recolor.on ? "Done" : "Edit colours"}
          </button>
        </li>
      )}
    </ul>
  );
}

/**
 * Where the list of a box goes on the screen: under the box, or over it when there is more room there. It is drawn over the page
 * (`position: fixed`, in the body), not inside the box's own container: a container that scrolls or hides what overflows (a table,
 * the record that opens over the page) would cut it off. It follows the box when the page or a container scrolls.
 */
function useFloatingPlace(open: boolean, box: RefObject<HTMLElement | null>): CSSProperties | null {
  const [place, setPlace] = useState<CSSProperties | null>(null);
  useLayoutEffect(() => {
    if (!open) {
      setPlace(null);
      return;
    }
    const update = () => {
      const r = box.current?.getBoundingClientRect();
      if (!r) return;
      const below = window.innerHeight - r.bottom - 8;
      const above = r.top - 8;
      const up = below < 180 && above > below;
      const next: CSSProperties = {
        left: r.left,
        minWidth: r.width,
        maxWidth: Math.max(r.width, window.innerWidth - r.left - 8),
        maxHeight: Math.max(120, Math.min(240, up ? above : below)),
        ...(up ? { top: "auto", bottom: window.innerHeight - r.top + 2 } : { top: r.bottom + 2 }),
      };
      setPlace((now) => (now && JSON.stringify(now) === JSON.stringify(next) ? now : next));
    };
    update();
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [open, box]);
  return place;
}

/** Moves the highlighted option with the arrows; Enter chooses it. Returns true when the key was used. */
function useKeys(shown: Choice[], active: number, setActive: (n: number) => void, pick: (c: Choice) => void) {
  return (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") setActive(Math.min(active + 1, shown.length - 1));
    else if (e.key === "ArrowUp") setActive(Math.max(active - 1, 0));
    else if (e.key === "Enter" && shown[active]) pick(shown[active]);
    else return false;
    e.preventDefault();
    return true;
  };
}

/**
 * A box to choose one of a list, with a search: type to narrow the list down. For long lists, and for the ones
 * with labels (a plain `<select>` shows no colours); a short one without colours stays a plain `<select>`.
 */
export function SearchSelect({ id, value, choices, onChange, disabled, label, className = "input small", autoFocus, onClose }: {
  id?: string;
  value: string;
  choices: Choice[];
  onChange: (value: string) => void;
  disabled?: boolean;
  label?: string;
  className?: string;
  autoFocus?: boolean;
  /** The box is left, with or without a choice (a cell of a table goes back to its text). */
  onClose?: () => void;
}) {
  const [open, setOpen] = useState(autoFocus ?? false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const place = useFloatingPlace(open, input);
  const shown = useMemo(() => matching(choices, query), [choices, query]);
  const current = choices.find((c) => c.value === value);
  const recolor = useRecolor(choices);

  const pick = (choice: Choice) => {
    if (recolor.on) return recolor.open(choice);
    onChange(choice.value);
    setOpen(false);
    setQuery("");
  };
  const onKey = useKeys(shown, active, setActive, pick);
  // The box keeps the focus after a choice, so a click on it does not focus it again: it opens the list by itself.
  const openList = () => {
    if (open) return;
    setOpen(true);
    setQuery("");
    setActive(0);
  };

  const tagged = !open && Boolean(current?.color);
  return (
    <div className="search-select">
      <input
        ref={input}
        id={id}
        autoFocus={autoFocus}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={label}
        className={tagged ? `${className} tagged` : className}
        disabled={disabled}
        autoComplete="off"
        value={open ? query : (current?.label ?? "")}
        placeholder={open ? (current?.label ?? "Search…") : ""}
        onFocus={openList}
        onClick={openList}
        onBlur={() => {
          setOpen(false);
          recolor.stop();
          onClose?.();
        }}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") e.currentTarget.blur();
          // the arrows open a closed list (the box has the focus after a choice)
          else if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            openList();
          } else onKey(e);
        }}
      />
      {/* a box of text cannot show a label: it is drawn over it */}
      {tagged && <span className="search-tag"><Tag color={current!.color}>{current!.label}</Tag></span>}
      {open && place && createPortal(<Options shown={shown} active={active} query={query} value={value} onPick={pick} onHover={setActive} listId={listId} recolor={recolor} floating={place} />, document.body)}
    </div>
  );
}

/** While the search box of a cell of a grid is open, Enter and the arrows belong to its list, not to the grid. */
export const keysForSearch = (p: { editing: boolean; event: KeyboardEvent | null }) =>
  p.editing && ["Enter", "ArrowUp", "ArrowDown"].includes(p.event?.key ?? "");

/**
 * The same search, as the editor of a cell of the budget grid (the free version of the grid has
 * only a plain list). `values` come from the column, or `choices` with their colours; an empty one means "nothing".
 */
export function SearchSelectEditor({ value, values, choices: given, onValueChange, stopEditing, eGridCell }: CustomCellEditorProps & { values?: string[]; choices?: Choice[] }) {
  const choices = useMemo(() => given ?? (values ?? []).map((v) => ({ value: v, label: v })), [given, values]);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const shown = useMemo(() => matching(choices, query), [choices, query]);
  useEffect(() => input.current?.focus(), []);
  // The list opens right under the cell. It is as tall as the screen allows below it (the box, the margins and
  // a little air take about 80px), and if the cell is near the right edge it moves left by what would
  // stick out: the grid cannot do either, because it places the list before the list has been drawn.
  const [place] = useState(() => {
    const cell = eGridCell.getBoundingClientRect();
    return {
      height: Math.max(120, Math.min(240, window.innerHeight - cell.bottom - 80)),
      shift: Math.max(0, cell.left + EDITOR_WIDTH + 8 - window.innerWidth),
    };
  });

  const recolor = useRecolor(choices);
  const pick = (choice: Choice) => {
    if (recolor.on) return recolor.open(choice);
    onValueChange(choice.value);
    // the grid reads the value when the editor closes: let it take this one first
    setTimeout(() => stopEditing(), 0);
  };
  const onKey = useKeys(shown, active, setActive, pick);

  return (
    <div className="search-editor" style={{ "--search-list-max": `${place.height}px`, "--search-editor-shift": `${place.shift}px` } as CSSProperties}>
      <input
        ref={input}
        className="input small"
        placeholder={value ? String(value) : "Search…"}
        autoComplete="off"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
        }}
        onKeyDown={onKey}
      />
      <Options shown={shown} active={active} query={query} value={String(value ?? "")} onPick={pick} onHover={setActive} listId={listId} recolor={recolor} />
    </div>
  );
}
