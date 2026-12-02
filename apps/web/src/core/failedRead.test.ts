import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { failedRead } from "./failedRead";

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

/** Somebody on screen watching a read, until `stop`. */
function watch(queries: QueryClient, key: string, queryFn: () => Promise<unknown>) {
  const observer = new QueryObserver(queries, { queryKey: [key], queryFn });
  const stop = observer.subscribe(() => undefined);
  return { observer, stop };
}
const settled = () => new Promise((done) => setTimeout(done, 5));
const refused = () => Promise.reject(new Error("no"));
const never = () => new Promise<never>(() => undefined);

describe("failedRead", () => {
  it("is the read on screen that failed with nothing to show", async () => {
    const queries = client();
    watch(queries, "broken", refused);
    watch(queries, "fine", () => Promise.resolve(1));
    await settled();
    expect(failedRead(queries)?.queryKey).toEqual(["broken"]);
  });

  it("says nothing while something is still being read", async () => {
    const queries = client();
    watch(queries, "broken", refused);
    watch(queries, "slow", never);
    await settled();
    expect(failedRead(queries)).toBeUndefined();
  });

  it("leaves out a read nobody watches any more", async () => {
    const queries = client();
    const { stop } = watch(queries, "broken", refused);
    await settled();
    stop();
    expect(failedRead(queries)).toBeUndefined();
  });

  it("leaves out a read that failed again but still has the data of before", async () => {
    const queries = client();
    let fail = false;
    const { observer } = watch(queries, "kept", () => (fail ? refused() : Promise.resolve(1)));
    await settled();
    fail = true;
    await observer.refetch();
    expect(observer.getCurrentResult().isError).toBe(true);
    expect(failedRead(queries)).toBeUndefined();
  });
});
