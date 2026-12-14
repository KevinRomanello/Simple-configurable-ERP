import type { ReactNode, Ref } from "react";
import { createPortal } from "react-dom";
import { useInAction } from "./inAction";
import { Info } from "./Info";
import { rowClick } from "../rowClick";

/**
 * A section of the page: everything about one thing (title, selectors, tables, charts) stays in one section.
 * `title` is the heading and `help` what the section is for, behind an ⓘ beside it (shown on a click); with `actions` the heading gets
 * a row with the commands on the right; `head` replaces that row entirely (for a heading that is edited in place). Inside the panel of
 * an action (`RowAction`) it draws no frame and no title, which the panel has: only its commands and its contents, and its ⓘ goes beside
 * the title of the panel. `onHead`: a click anywhere on `head` (it opens and closes the section).
 */
export function Panel({ title, help, actions, head, onHead, children, ref, className }: {
  className?: string;
  title?: ReactNode;
  help?: ReactNode;
  actions?: ReactNode;
  head?: ReactNode;
  onHead?: () => void;
  children?: ReactNode;
  ref?: Ref<HTMLElement>;
}) {
  const inAction = useInAction();
  const info = help && <Info label={typeof title === "string" ? `About ${title}` : "About this section"}>{help}</Info>;
  if (inAction) {
    return (
      <div className="stack tight">
        {info && inAction.info && createPortal(info, inAction.info)}
        {head ? (
          <div className="panel-head">{head}</div>
        ) : (
          (actions || (info && !inAction.info)) && (
            <div className="panel-head">
              {!inAction.info && info}
              <span className="spacer" />
              {actions}
            </div>
          )
        )}
        {children}
      </div>
    );
  }
  const heading = (title || info) && (
    <div className="panel-title">
      {title && <h2>{title}</h2>}
      {info}
    </div>
  );
  return (
    <section ref={ref} className={className ? `panel ${className}` : "panel"}>
      {head ? (
        <div className={onHead ? "panel-head group-head" : "panel-head"} onClick={onHead && rowClick(onHead)}>{head}</div>
      ) : actions ? (
        <div className="panel-head">
          {heading}
          <span className="spacer" />
          {actions}
        </div>
      ) : (
        heading
      )}
      {children}
    </section>
  );
}
