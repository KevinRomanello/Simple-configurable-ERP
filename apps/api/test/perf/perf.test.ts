import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ALL_ACTIVE, contracts, definePort } from "../../src/core/contracts";
import { ownerDb, ownerPool } from "../../src/db/owner";
import { budgetLine } from "../../src/db/schema/budget";
import { cashEntry } from "../../src/db/schema/treasury";
import { loadSnapshot } from "../../src/modules/budget/snapshot";
import { ensureFixedTables } from "../../src/modules/registry/fixed.service";
import { ADMIN, cookieFor, createUser, resetData, testApp } from "../helpers";
import { buildSeason, SIZES } from "./dataset";
import { buildRegistry } from "./registry-dataset";

// How fast the server answers, on a season of a made-up size (`dataset.ts`). Run it with `pnpm bench` before and after a change of the
// structure of the server (docs/prestazioni.md): it prints, for each page that does real work, how long it takes and whether the answer is
// still the very same one. The numbers of the baseline are in `baseline.json`; `BENCH_SAVE=1` writes the ones of this run there.
// It runs only when asked (`BENCH=1`): the normal tests skip it.

const RUNS = 15;
const WARMUP = 3;
/** The day the benchmark pretends it is, so that what depends on today (days waiting, late inflows) is the same on every run. */
const TODAY = new Date("2026-11-26T12:00:00Z");

/** What is measured: a name that stays the same when the address moves (G4–G6 change the addresses) and the address of today. */
const PAGES: { name: string; url: string }[] = [
  { name: "me (every page starts here)", url: "/api/me" },
  { name: "core: seasons", url: "/api/seasons" },
  { name: "core: settings", url: "/api/settings" },
  { name: "core: users", url: "/api/users" },
  { name: "core: history", url: "/api/audit" },
  { name: "core: history of a table", url: "/api/audit?table=budget_line" },
  { name: "core: areas", url: "/api/areas" },
  { name: "core: categories", url: "/api/lookups/categories" },
  { name: "inventory: units", url: "/api/inventory/units" },
  { name: "inventory: places", url: "/api/inventory/locations" },
  { name: "core: settings of the calculation", url: "/api/budget/lookups/settings" },
  { name: "budget: area sheet", url: "/api/budget/areas/mt-dmt/sheet" },
  { name: "budget: funds", url: "/api/budget/funds" },
  { name: "budget: CASH FLOW", url: "/api/budget/views/cashflow" },
  { name: "budget: gantt expected", url: "/api/budget/views/gantt?phase=estimate" },
  { name: "budget: gantt actual", url: "/api/budget/views/gantt?phase=actual" },
  { name: "budget: TOTAL", url: "/api/budget/views/totals" },
  { name: "budget: funds summary", url: "/api/budget/views/funds-summary?phase=actual" },
  { name: "budget: analysis of the funds", url: "/api/budget/views/analysis/funds" },
  { name: "budget: analysis of the suppliers", url: "/api/budget/views/analysis/suppliers" },
  { name: "budget: items view", url: "/api/budget/views/items" },
  { name: "budget: inflows", url: "/api/budget/inflows?phase=estimate" },
  { name: "treasury: register", url: "/api/treasury/register?year=2026" },
  { name: "treasury: financial statement", url: "/api/treasury/statement?year=2026" },
  { name: "treasury×budget: TO PAY", url: "/api/treasury-budget/to-pay" },
  { name: "treasury×budget: payments to tie", url: "/api/treasury-budget/to-link" },
  { name: "treasury×budget: lines to pay", url: "/api/treasury-budget/payable-lines" },
  { name: "inventory: items", url: "/api/inventory/items" },
  { name: "inventory×budget: PENDING", url: "/api/inventory-budget/pending" },
  { name: "inventory: components", url: "/api/inventory/components" },
  { name: "inventory: statistics", url: "/api/inventory/stats" },
  { name: "inventory: lists of Settings", url: "/api/inventory/lists" },
  { name: "registry: movements", url: "/api/registry/tables/Movements/records?limit=1000" },
  { name: "registry: budget lines", url: "/api/registry/tables/Budget%20lines/records?limit=1000" },
];

interface Result {
  medianMs: number;
  p95Ms: number;
  minMs: number;
  bytes: number;
  /** A fingerprint of the answer: the same data must give the same one before and after a change of the code. */
  hash: string;
}
type Results = Record<string, Result>;

const ms = (n: number) => Math.round(n * 100) / 100;
function summarize(times: number[], body: string): Result {
  const sorted = [...times].sort((a, b) => a - b);
  return { medianMs: ms(sorted[Math.floor(sorted.length / 2)]!), p95Ms: ms(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]!), minMs: ms(sorted[0]!), bytes: Buffer.byteLength(body), hash: createHash("sha1").update(body).digest("hex").slice(0, 10) };
}

/** The snapshot as text with each list of rows sorted: the database may give the rows of a query that has no ORDER BY in another order, and that is no change. */
const inAnyOrder = (snapshot: object) =>
  JSON.stringify(Object.fromEntries(Object.entries(snapshot).map(([key, value]) => [key, Array.isArray(value) ? value.map((row) => JSON.stringify(row)).sort() : value])));

/** Times `run`; `body` turns what it gave into the text that is fingerprinted (after the clock has stopped). */
async function measure<T>(run: () => Promise<T>, body: (value: T) => string): Promise<Result> {
  for (let i = 0; i < WARMUP; i++) await run();
  const times: number[] = [];
  const hashes = new Set<string>();
  let last = "";
  for (let i = 0; i < RUNS; i++) {
    const start = performance.now();
    const value = await run();
    times.push(performance.now() - start);
    last = body(value);
    hashes.add(createHash("sha1").update(last).digest("hex"));
  }
  // an answer that is not the same twice on the same data cannot be compared: it is said, and the comparison skips it
  const result = summarize(times, last);
  return hashes.size === 1 ? result : { ...result, hash: "unstable" };
}

const FILE = new URL("./baseline.json", import.meta.url).pathname;
const baseline: Record<string, Results> = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {};
const now: Record<string, Results> = {};

const api = testApp();
let cookie = "";
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(TODAY);
  cookie = await cookieFor((await createUser(ADMIN)).id);
});
afterAll(async () => {
  vi.useRealTimers();
  await api.close();
  await ownerPool.end();
  if (process.env.BENCH_SAVE) writeFileSync(FILE, JSON.stringify({ ...baseline, ...now }, null, 2) + "\n");
});

/** A page as the admin sees it, or as somebody else (`as`: their cookie; "" for nobody signed in). */
const get = async (url: string, as = cookie) => {
  const reply = await api.app.inject({ method: "GET", url, headers: as ? { cookie: as } : {} });
  if (reply.statusCode !== 200) throw new Error(`${url} answered ${reply.statusCode}: ${reply.body.slice(0, 200)}`);
  return reply.body;
};

/** A write, whose answer is not compared (it has new ids and versions): a page reads its data again after it, which is measured above. */
const send = async (method: "PATCH" | "POST" | "PUT", url: string, payload: object, as = cookie) => {
  const reply = await api.app.inject({ method, url, headers: as ? { cookie: as } : {}, payload });
  if (reply.statusCode >= 300) throw new Error(`${method} ${url} answered ${reply.statusCode}: ${reply.body.slice(0, 200)}`);
  return reply.json();
};

/** The writes made all day: a cell of the register, a new movement, a cell of the budget. They change the data, so they come after the pages. */
async function measureWrites(): Promise<Results> {
  const unstable = (value: { id?: number }) => `${value.id ?? ""} ${Math.random()}`;
  const [movement] = await ownerDb.select().from(cashEntry).limit(1);
  let [line] = await ownerDb.select().from(budgetLine).limit(1);
  let n = 0;
  return {
    "save: a cell of the register": await measure(() => send("PATCH", `/api/treasury/entries/${movement!.id}`, { description: `Changed ${++n}` }), unstable),
    "save: a new movement": await measure(
      () => send("POST", "/api/treasury/entries", { on: "2026-11-26", description: "Measured", categoryId: null, methodId: null, account: "bank", direction: "out", amount: "1.00", invoiceChecked: false, sponsorship: false }),
      unstable,
    ),
    "save: a cell of the budget": await measure(async () => (line = await send("PATCH", `/api/budget/lines/${line!.id}`, { version: line!.version, item: `Changed ${++n}` })), unstable),
  };
}

/**
 * REGISTRY on a table of people like the team's (`registry-dataset.ts`): made after the pages above, so that their answers stay the
 * same as before it was measured. Read as the admin, as a member through the rules, and a public form as nobody.
 */
async function measureRegistry(people: number): Promise<Results> {
  const bench = await buildRegistry(people, send);
  const member = await cookieFor((await createUser({ email: bench.memberEmail, role: "viewer" })).id);
  const list = (query: string) => `/api/registry/tables/People/records?${query}`;
  const where = encodeURIComponent("(State,eq,Active Member)");
  const pages: [string, string, string?][] = [
    ["registry: people, the first 100", list("limit=100")],
    ["registry: people, 1000", list("limit=1000")],
    ["registry: people, filtered", list(`where=${where}&limit=100`)],
    ["registry: people, searched", list("q=Surname12&limit=100")],
    ["registry: people, sorted by a formula", list(`sort=${encodeURIComponent("-Full Name")}&limit=100`)],
    ["registry: people, grouped", list("groupBy=State&limit=100")],
    ["registry: a person", `/api/registry/tables/People/records/${bench.personId}`],
    ["registry: the table of people", "/api/registry/tables/People"],
    ["registry: people, a member through the rules", list("limit=100"), member],
    ["registry: a public form", "/api/registry/public/forms/join", ""],
  ];
  const results: Results = {};
  for (const [name, url, as] of pages) results[name] = await measure(() => get(url, as), (text) => text);
  const unstable = () => String(Math.random());
  let n = 0;
  results["registry save: a cell of a person"] = await measure(() => send("PATCH", `/api/registry/tables/People/records/${bench.personId}`, { fields: { "Info 20": `Changed ${++n}` } }), unstable);
  const project = bench.projectIds[0]!;
  results["registry save: a public form sent"] = await measure(
    () => send("POST", "/api/registry/public/forms/join", { answers: { Name: "Bench", Surname: "Person", Email: `sent${++n}@team.test`, Area: [project.area], Projects: [project.id] } }, ""),
    unstable,
  );
  results["registry: import check of every person"] = await measure(() => send("POST", "/api/registry/tables/People/import", { csv: bench.csv, mode: "upsert", keys: ["Email"], dryRun: true }), unstable);
  return results;
}

function report(scale: string, results: Results) {
  const old = baseline[scale] ?? {};
  const rows = Object.entries(results).map(([name, r]) => {
    const before = old[name];
    const change = !before ? "new" : before.medianMs === 0 ? "" : `${r.medianMs / before.medianMs >= 1 ? "+" : ""}${Math.round((r.medianMs / before.medianMs - 1) * 100)}%`;
    const same = !before ? "" : r.hash === "unstable" || before.hash === "unstable" ? "(unstable)" : r.hash === before.hash ? "same answer" : "DIFFERENT ANSWER";
    return `${name.padEnd(40)} ${String(r.medianMs).padStart(9)} ms  p95 ${String(r.p95Ms).padStart(9)}  ${String(Math.round(r.bytes / 1024)).padStart(6)} KB  ${change.padStart(6)}  ${same}`;
  });
  console.log(`\n=== ${scale} (${SIZES[scale]!.lines} lines, ${SIZES[scale]!.entries} movements, ${SIZES[scale]!.items} items, ${SIZES[scale]!.people} people) ===\n${rows.join("\n")}\n`);
}

describe.skipIf(!process.env.BENCH)("how fast the server answers", () => {
  for (const scale of (process.env.BENCH_SCALES ?? Object.keys(SIZES).join(",")).split(",")) {
    it(`on a season of size ${scale}`, async () => {
      await resetData();
      // the tables of the site are listed in the registry, as at the start of the server, and leave no trace in the history
      await ensureFixedTables();
      await ownerPool.query("truncate table audit_log restart identity");
      await buildSeason(SIZES[scale]!);
      const results: Results = {};
      // the calculation on its own: what every budget page does first
      results["calculation: snapshot of the season"] = await measure(() => loadSnapshot(), (snapshot) => inAnyOrder(snapshot));
      for (const page of PAGES) results[page.name] = await measure(() => get(page.url), (text) => text);
      Object.assign(results, await measureWrites());
      Object.assign(results, await measureRegistry(SIZES[scale]!.people));
      now[scale] = results;
      report(scale, results);
      // the pages must at least answer something that is not nothing
      expect(results["budget: area sheet"]!.bytes).toBeGreaterThan(1000);
    }, 900_000);
  }

  it("what the contracts between the owners cost: a call is a loop over a few functions, not a request", async () => {
    const port = definePort<number, number>("bench", "budget", (n) => n);
    contracts.fill(port, "treasury-budget", (_tx, n) => n + 1);
    const tx = undefined as never;
    const calls = 200_000;
    const direct = (n: number) => n + 1;
    let sum = 0;
    let start = performance.now();
    for (let i = 0; i < calls; i++) sum += direct(i);
    const plain = ((performance.now() - start) / calls) * 1e6;
    start = performance.now();
    for (let i = 0; i < calls; i++) sum += await contracts.ask(port, ALL_ACTIVE, tx, i);
    const asked = ((performance.now() - start) / calls) * 1e6;
    console.log(`\ncontracts: a port answered in ${Math.round(asked)} ns per call (a plain call: ${Math.round(plain)} ns); a query of the database takes about 100000 ns or more\n`);
    expect(sum).toBeGreaterThan(0);
    // the cost that matters: well under what one query to the database costs (a tenth of a millisecond at the very least)
    expect(asked).toBeLessThan(20_000);
  });
});
