import { describe, expect, it } from "vitest";
import { oneAtATime } from "./oneAtATime";

/** A save that ends when told to. */
function slow() {
  let end!: (failed?: boolean) => void;
  const promise = new Promise<void>((resolve, reject) => {
    end = (failed) => (failed ? reject(new Error("no")) : resolve());
  });
  return { promise, end };
}

describe("oneAtATime", () => {
  it("does nothing while the save before is going, and runs again once it ends", async () => {
    const heard: boolean[] = [];
    const run = oneAtATime((busy) => heard.push(busy));
    const first = slow();
    let saves = 0;
    const save = () => (saves++, first.promise);
    const going = run(save);
    run(save);
    run(save);
    expect(saves).toBe(1);
    expect(heard).toEqual([true]);
    first.end();
    await going;
    expect(heard).toEqual([true, false]);
    run(save);
    expect(saves).toBe(2);
  });

  it("is free again after a save that fails", async () => {
    const run = oneAtATime(() => undefined);
    const first = slow();
    const going = run(() => first.promise) as Promise<void>;
    first.end(true);
    await expect(going).rejects.toThrow("no");
    let ran = false;
    run(() => (ran = true));
    expect(ran).toBe(true);
  });

  it("waits for nothing when the work returns no promise", () => {
    const heard: boolean[] = [];
    const run = oneAtATime((busy) => heard.push(busy));
    let clicks = 0;
    run(() => void clicks++);
    run(() => void clicks++);
    expect(clicks).toBe(2);
    expect(heard).toEqual([]);
  });
});
