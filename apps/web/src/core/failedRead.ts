import { notifyManager, useQueryClient, type Query, type QueryClient } from "@tanstack/react-query";
import { useCallback, useSyncExternalStore } from "react";

// What a page waits for and is not coming (docs/stile-interfaccia.md): where its shape was, it says so, with a Retry.

/**
 * A read of what is on screen that failed and has nothing to show, once nothing more is being read (while something is on its way the
 * shape of it is still right). Only the reads somebody watches now.
 */
export function failedRead(client: QueryClient): Query | undefined {
  if (client.isFetching() > 0) return undefined;
  return client.getQueryCache().findAll({ type: "active" }).find((query) => query.state.status === "error" && query.state.data === undefined);
}

/** `failedRead` for a component: what failed and how to read it again, or nothing. */
export function useFailedRead() {
  const client = useQueryClient();
  const subscribe = useCallback((changed: () => void) => client.getQueryCache().subscribe(notifyManager.batchCalls(changed)), [client]);
  const failed = useSyncExternalStore(subscribe, () => failedRead(client));
  const retry = () => client.refetchQueries({ type: "active", predicate: (query) => query.state.status === "error" });
  return failed && { error: failed.state.error, retry };
}
