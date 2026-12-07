import { Fragment, type ReactNode } from "react";
import { Link, Navigate } from "react-router";
import { SCREEN, useMaxWidth } from "../core/screen";
import { Eagle, PageHeader } from "../core/ui";
import { useMe } from "./auth";
import { byOrder, useManifests, type HomePart, type Manifest } from "./manifest";
import type { Me } from "./types";

/** What this person sees on HOME: the parts of the modules and bridges that are on, in their order (their own order on a phone). */
export function homeParts(manifests: Manifest[], me: Me, place: HomePart["place"], phone = false): HomePart[] {
  const parts = manifests.flatMap((m) => m.home ?? []).filter((part) => part.place === place && (part.shown?.(me) ?? true));
  return parts.map((part) => (phone ? { ...part, order: part.phoneOrder ?? part.order } : part)).sort(byOrder);
}

/**
 * HOME, the first page of the site: what is waiting for whoever opens it, then a grid of tiles with the figures and the tools of their
 * work. It has nothing of its own: each module and bridge brings its parts and says who sees them (docs/moduli-architettura.md, §7.2),
 * so one that is off takes its own away. With every module off there is nothing to show, and the first page is Settings.
 */
export function HomePage() {
  const me = useMe();
  const manifests = useManifests();
  const todo = homeParts(manifests, me, "todo");
  const sections = homeParts(manifests, me, "section", useMaxWidth(SCREEN.phone));
  if (todo.length + sections.length === 0) return <Navigate to="/settings" replace />;
  return (
    <>
      <PageHeader title="HOME" description="What is waiting for you, and the figures and tools of your work. It shows only what you can use." />
      <div className="home">
        {todo.length > 0 && (
          <section aria-label="To do">
            <ul className="todo">{todo.map((part) => <Fragment key={part.key}>{part.element}</Fragment>)}</ul>
            <p className="muted todo-none"><Eagle /> Nothing is waiting for you.</p>
          </section>
        )}
        {sections.map((part) => <div key={part.key} className={`home-tile ${part.size ?? "full"}`}>{part.element}</div>)}
      </div>
    </>
  );
}

/** A tile of «To do»: how many, of what, a detail, and the page where it is done. `warn` marks what is late. */
export function HomeTodo({ count, label, detail, to, warn }: { count: number; label: string; detail?: ReactNode; to: string; warn?: boolean }) {
  if (count === 0) return null;
  return (
    <li>
      <Link to={to} className={warn ? "todo-tile warn" : "todo-tile"}>
        <strong className="todo-count">{count}</strong>
        <span>{label}</span>
        {detail && <span className="muted">{detail}</span>}
      </Link>
    </li>
  );
}
