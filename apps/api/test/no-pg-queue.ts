import { afterAll, expect } from "vitest";

// Two queries sent together on one connection (a transaction) make pg 8 warn, and pg 9 refuses them: a test file that causes one fails.
// The way out is readTogether (src/core/tx.ts).
const seen: string[] = [];
process.on("warning", (warning) => {
  if (warning.message.includes("already executing a query")) seen.push(warning.message);
});
afterAll(() => {
  expect(seen, "queries sent together inside a transaction: read them with readTogether (src/core/tx.ts)").toEqual([]);
});
