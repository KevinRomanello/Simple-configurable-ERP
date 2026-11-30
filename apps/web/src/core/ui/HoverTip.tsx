import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type FocusEvent, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { popoverPlace } from "../rowAction";

/** How long the pointer rests on a heading or a cell before its explanation shows, in milliseconds: the same in the tables and in the grid. */
export const TIP_DELAY = 1000;

/**
 * An explanation that shows when the pointer rests on something (a heading of a table), or the keyboard is on it: give `props` to that
 * thing and draw `tip` inside it. It goes away when the pointer leaves, on a press, and when the page scrolls. Not on a touch screen,
 * where nothing rests. Without a text there is nothing.
 */
export function useHoverTip(text: string | undefined): { props: object; tip: ReactNode } {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const timer = useRef(0);
  const id = useId();
  const hide = () => {
    window.clearTimeout(timer.current);
    setAnchor(null);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (!anchor) return;
    window.addEventListener("scroll", hide, true);
    return () => window.removeEventListener("scroll", hide, true);
  }, [anchor]);
  if (!text) return { props: {}, tip: null };

  const wait = (el: HTMLElement) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setAnchor(el), TIP_DELAY);
  };
  return {
    props: {
      "aria-describedby": anchor ? id : undefined,
      onPointerEnter: (e: PointerEvent<HTMLElement>) => e.pointerType !== "touch" && wait(e.currentTarget),
      onPointerLeave: hide,
      onPointerDown: hide,
      // reached with the keyboard, not pressed with the mouse
      onFocus: (e: FocusEvent<HTMLElement>) => e.target.matches(":focus-visible") && wait(e.currentTarget),
      onBlur: hide,
    },
    tip: anchor && createPortal(<Tip id={id} anchor={anchor} text={text} />, document.body),
  };
}

function Tip({ id, anchor, text }: { id: string; anchor: HTMLElement; text: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<CSSProperties>({ visibility: "hidden" });
  useLayoutEffect(() => {
    const el = box.current!;
    const { left, top } = popoverPlace(anchor.getBoundingClientRect(), { width: el.offsetWidth, height: el.offsetHeight }, { width: window.innerWidth, height: window.innerHeight }, 6, 8, "start");
    setPlace({ left, top });
  }, [anchor]);
  return (
    <div ref={box} id={id} role="tooltip" className="hover-tip" style={place}>
      {text}
    </div>
  );
}
