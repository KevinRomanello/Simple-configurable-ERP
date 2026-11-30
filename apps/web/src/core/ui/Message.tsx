import type { ReactNode } from "react";

/** A line in place of the content: loading, not found, nothing there yet. */
export function Message({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

/** The shape of what is coming, in its place while it loads: it shows only when the wait is long enough to be seen. */
export const Loading = () => (
  <div className="skeleton" role="status" aria-label="Loading">
    <span className="skeleton-title" />
    <span className="skeleton-box" />
  </div>
);
