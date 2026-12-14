import { faMagnifyingGlass } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useDeferredValue, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router";
import { byOrder, useManifests, type Found } from "./manifest";
import { FOUND_LIMIT, pagesOfMenu } from "./findMatches";

const MAC = /mac|iphone|ipad/i.test(navigator.platform);

/**
 * The quick search: a button in the menu, and Ctrl+K (⌘K on a Mac) anywhere. It finds the pages of the menu and what each module looks
 * through (the lines of the budget, the items of the inventory); Enter opens the one that is lit, the arrows choose another.
 */
export function QuickFind() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      event.preventDefault(); // the browser's own search bar
      setOpen((now) => !now);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  // the browser's dialog: it takes the focus, gives it back, and closes with Esc
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);

  return (
    <>
      <button type="button" className="find-button" onClick={() => setOpen(true)}>
        <FontAwesomeIcon icon={faMagnifyingGlass} fixedWidth />
        Search
        <kbd>{MAC ? "⌘K" : "Ctrl K"}</kbd>
      </button>
      {/* outside the menu, which may be hidden */}
      {createPortal(
        <dialog ref={dialog} className="find" aria-label="Search" onClose={() => setOpen(false)} onClick={(e) => e.target === dialog.current && setOpen(false)}>
          {open && <FindBox onDone={() => setOpen(false)} />}
        </dialog>,
        document.body,
      )}
    </>
  );
}

function FindBox({ onDone }: { onDone: () => void }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const finders = useManifests().flatMap((m) => m.finders ?? []).sort(byOrder);
  const [text, setText] = useState("");
  const [at, setAt] = useState(0);
  const typed = useDeferredValue(text.trim());
  const pages = pagesOfMenu(typed);
  const things = useQuery({
    queryKey: ["quick-find", typed],
    queryFn: () => Promise.all(finders.map(async (finder) => ({ title: finder.title, found: await finder.find(typed, queryClient) }))),
    enabled: typed.length >= 2,
    placeholderData: (before) => before,
  });
  const groups = [{ title: "Pages", found: pages }, ...(typed.length >= 2 ? (things.data ?? []) : [])]
    .map((group) => ({ ...group, found: group.found.slice(0, FOUND_LIMIT) }))
    .filter((group) => group.found.length > 0);
  const all = groups.flatMap((group) => group.found);
  const chosen = Math.min(at, all.length - 1);

  const go = (found: Found | undefined) => {
    if (!found) return;
    onDone();
    void navigate(found.to);
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") setAt(Math.min(chosen + 1, all.length - 1));
    else if (e.key === "ArrowUp") setAt(Math.max(chosen - 1, 0));
    else if (e.key === "Enter") go(all[chosen]);
    else return;
    e.preventDefault();
  };

  return (
    <div className="find-box">
      <input
        className="input" autoFocus role="combobox" aria-expanded aria-controls="find-list" aria-activedescendant={all[chosen] ? `find-${chosen}` : undefined}
        aria-label="Search pages, budget lines and items" placeholder="Search pages, budget lines, items…" value={text}
        onChange={(e) => {
          setText(e.target.value);
          setAt(0);
        }}
        onKeyDown={keys}
      />
      <ul id="find-list" className="find-list" role="listbox" aria-label="What was found">
        {groups.map((group) => (
          <Fragment key={group.title}>
            <li className="find-title" role="presentation">{group.title}</li>
            {group.found.map((found) => {
              const index = all.indexOf(found);
              return (
                <li key={found.key} id={`find-${index}`} role="option" aria-selected={index === chosen} className={index === chosen ? "on" : undefined}
                  ref={index === chosen ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
                  onMouseMove={() => setAt(index)} onClick={() => go(found)}>
                  <span>{found.label}</span>
                  {found.detail && <span className="muted">{found.detail}</span>}
                </li>
              );
            })}
          </Fragment>
        ))}
        {all.length === 0 && <li className="find-none muted">{things.isFetching ? "Searching…" : "Nothing found."}</li>}
      </ul>
    </div>
  );
}
