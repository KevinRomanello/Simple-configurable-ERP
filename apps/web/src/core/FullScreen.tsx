import { faCompress, faExpand } from "@fortawesome/free-solid-svg-icons";
import { useEffect, useState } from "react";
import { Button } from "./Button";

/**
 * A part of a page that fills the window, for a long table (docs/stile-interfaccia.md): its element takes `className`, and
 * `FullScreenButton` turns it on and off. Not the full screen of the browser, which would hide the lists that open from the cells
 * (they are drawn outside the table): a layer over the page, inside the window. Esc leaves it, unless a box or a dialog has it.
 */
export function useFullScreen() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!on) return;
    const leave = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement;
      if (e.key === "Escape" && !typing && !document.querySelector('[aria-modal="true"]')) setOn(false);
    };
    document.addEventListener("keydown", leave);
    // the page under it does not scroll
    document.body.classList.add("has-full-screen");
    return () => {
      document.removeEventListener("keydown", leave);
      document.body.classList.remove("has-full-screen");
    };
  }, [on]);
  return { on, toggle: () => setOn((now) => !now), className: on ? "full-screen" : "" };
}

export function FullScreenButton({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <Button small variant="ghost" icon={on ? faCompress : faExpand} aria-pressed={on} onClick={onToggle} title={on ? "Back to the page (Esc)" : "The table over the whole window"}>
      {on ? "Exit full screen" : "Full screen"}
    </Button>
  );
}
