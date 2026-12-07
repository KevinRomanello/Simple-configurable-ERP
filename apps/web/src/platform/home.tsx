import { faChevronRight } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { Fragment, type ReactNode } from "react";
import { Link, Navigate } from "react-router";
import { Eagle, PageHeader, Panel } from "../core/ui";
import { useMe } from "./auth";
import { byOrder, useManifests, type HomePart, type Manifest } from "./manifest";
import type { Me } from "./types";

/** What this person sees on HOME: the parts of the modules and bridges that are on, in their order. */
export function homeParts(manifests: Manifest[], me: Me, place: HomePart["place"]): HomePart[] {
  return manifests.flatMap((m) => m.home ?? []).filter((part) => part.place === place && (part.shown?.(me) ?? true)).sort(byOrder);
}

/**
 * HOME, the first page of the site: what is waiting for whoever opens it, then the figures and the tools of their work. It has nothing of
 * its own: each module and bridge brings its parts (docs/moduli-architettura.md, §7.2), so one that is off takes its own away. With every
 * module off there is nothing to show, and the first page is Settings.
 */
export function HomePage() {
  const me = useMe();
  const manifests = useManifests();
  const todo = homeParts(manifests, me, "todo");
  const sections = homeParts(manifests, me, "section");
  if (todo.length + sections.length === 0) return <Navigate to="/settings" replace />;
  const draw = (parts: HomePart[]) => parts.map((part) => <Fragment key={part.key}>{part.element}</Fragment>);
  return (
    <>
      <PageHeader title="HOME" description="What is waiting for you, and the figures and tools of your work. It shows only what you can use." />
      <div className="home">
        {todo.length > 0 && (
          <Panel title="To do">
            <ul className="todo">{draw(todo)}</ul>
            <p className="muted todo-none"><Eagle /> Nothing is waiting for you.</p>
          </Panel>
        )}
        {sections.length > 0 && <div className="stack">{draw(sections)}</div>}
      </div>
    </>
  );
}

/** A row of «To do»: how many, of what, a detail, and the page where it is done. */
export function HomeTodo({ count, label, detail, to }: { count: number; label: string; detail?: ReactNode; to: string }) {
  if (count === 0) return null;
  return (
    <li>
      <Link to={to} className="todo-row">
        <strong className="todo-count">{count}</strong>
        <span className="todo-text">
          {label}
          {detail && <span className="muted">{detail}</span>}
        </span>
        <FontAwesomeIcon icon={faChevronRight} />
      </Link>
    </li>
  );
}
