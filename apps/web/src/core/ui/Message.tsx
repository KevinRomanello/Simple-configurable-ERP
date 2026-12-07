import type { ReactNode } from "react";
import { ApiError } from "../api";
import { Button } from "../Button";
import { useFailedRead } from "../failedRead";
import { Eagle } from "./Eagle";

/** A line in place of the content: loading, not found, nothing there yet. */
export function Message({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

/** The shape of what is coming, in its place while it loads: it shows only when the wait is long enough to be seen. */
export const Skeleton = () => (
  <div className="skeleton" role="status" aria-label="Loading">
    <span className="skeleton-title" />
    <span className="skeleton-box"><Eagle /></span>
  </div>
);

/** What could not be read, where it was waited for: the words of the server when it answered, and a Retry. */
export function NotRead({ failed }: { failed: NonNullable<ReturnType<typeof useFailedRead>> }) {
  const why = failed.error instanceof ApiError ? failed.error.message : "The server cannot be reached.";
  return (
    <p className="empty not-read" role="alert">
      This could not be loaded. {why} <Button variant="ghost" small onClick={failed.retry}>Retry</Button>
    </p>
  );
}

/** Data a page is waiting for: their shape, and `NotRead` when a read failed and nothing more is on its way. */
export function Loading() {
  const failed = useFailedRead();
  return failed ? <NotRead failed={failed} /> : <Skeleton />;
}
