import { CASH_ACCOUNTS, CASH_CATEGORIES, CASH_METHODS } from "../src/modules/treasury/defaults";
import { eq, sql } from "drizzle-orm";
import pg from "pg";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app";
import { loadAuthConfig } from "../src/core/auth-config";
import type { RateLimits } from "../src/core/security";
import { db, pool } from "../src/db/client";
import { fund } from "../src/db/schema/budget";
import { appUser, area, userArea, userFlag } from "../src/db/schema/platform";
import type { User } from "../src/platform/auth/auth.service";
import { SESSION_COOKIE } from "../src/platform/auth/auth.routes";
import type { GoogleClient } from "../src/platform/auth/google";
import { signSessionToken } from "../src/platform/auth/tokens";
import { LOOKUP_DEFAULTS } from "../src/platform/lookups/defaults";
import { PRIORITY_DEFAULTS } from "../src/modules/budget/priorities.service";
import { testOwnerUrl } from "./db-urls";

export interface Reply {
  status: number;
  body: any;
  headers: Record<string, any>;
}

export const testConfig = loadAuthConfig({
  NODE_ENV: "test",
  JWT_SECRET: "test-secret-test-secret-test-secret-123456",
  PUBLIC_URL: "http://localhost:5173",
  ADMIN_EMAILS: "boss@team.test",
});

/** A person to sign in as, described by role and by the codes of the areas they may change. */
export interface Person {
  email: string;
  role: User["role"];
  areas?: string[];
  /** A project manager who also keeps the money of the team. */
  treasury?: boolean;
  /** A project manager who also keeps the sponsors. */
  sponsors?: boolean;
}

export const ADMIN: Person = { email: "admin@team.test", role: "admin" };

/** Creates (or updates) a user directly in the database and returns it. */
export async function createUser(person: Person): Promise<User & { active: boolean }> {
  const email = person.email.toLowerCase();
  const [existing] = await db.select().from(appUser).where(sql`lower(${appUser.email}) = ${email}`);
  const [row] = existing
    ? await db.update(appUser).set({ role: person.role, active: true }).where(eq(appUser.id, existing.id)).returning()
    : await db.insert(appUser).values({ email, name: email.split("@")[0]!, role: person.role }).returning();

  await db.delete(userFlag).where(eq(userFlag.userId, row!.id));
  const flags = [person.treasury ? "treasury" : null, person.sponsors ? "sponsors" : null].filter((flag): flag is string => flag !== null);
  if (flags.length > 0) await db.insert(userFlag).values(flags.map((flag) => ({ userId: row!.id, flag })));

  await db.delete(userArea).where(eq(userArea.userId, row!.id));
  const areaIds: number[] = [];
  for (const code of person.areas ?? []) {
    const [found] = await db.select().from(area).where(eq(area.code, code));
    await db.insert(userArea).values({ userId: row!.id, areaId: found!.id });
    areaIds.push(found!.id);
  }
  return { id: row!.id, email, name: row!.name, role: row!.role, flags, areaIds, active: true };
}

/** The Cookie header of a signed-in user. */
export async function cookieFor(userId: number): Promise<string> {
  return `${SESSION_COOKIE}=${await signSessionToken(userId, testConfig.jwtSecret)}`;
}

/**
 * An app plus a tiny JSON client. By default it is signed in as an admin; `as(person)` gives a
 * client for somebody else, `anonymous()` one that is not signed in.
 */
export function testApp(
  options: { google?: GoogleClient | null; config?: typeof testConfig; rateLimits?: RateLimits; trustProxy?: boolean } = {},
) {
  // The request limit is off unless a test asks for it: tests send far more than a person would.
  const app: FastifyInstance = buildApp({
    config: options.config ?? testConfig,
    google: options.google ?? null,
    rateLimits: options.rateLimits ?? false,
    trustProxy: options.trustProxy ?? false,
  });

  function client(person: Person | null) {
    let cookie: Promise<string | null> | undefined;
    const cookieOnce = () => (cookie ??= person ? createUser(person).then((u) => cookieFor(u.id)) : Promise.resolve(null));

    async function call(
      method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
      url: string,
      body?: unknown,
      headers: Record<string, string> = {},
    ): Promise<Reply> {
      const signedIn = await cookieOnce();
      const response = await app.inject({
        method,
        url,
        headers: { ...(signedIn ? { cookie: signedIn } : {}), ...headers },
        ...(body === undefined ? {} : { payload: body as object }),
      });
      let parsed: any = null;
      try {
        parsed = response.body ? response.json() : null;
      } catch {
        parsed = response.body; // a redirect has no JSON body
      }
      return { status: response.statusCode, body: parsed, headers: response.headers };
    }

    return {
      get: (url: string, headers?: Record<string, string>) => call("GET", url, undefined, headers),
      post: (url: string, body: unknown, headers?: Record<string, string>) => call("POST", url, body, headers),
      patch: (url: string, body: unknown, headers?: Record<string, string>) => call("PATCH", url, body, headers),
      put: (url: string, body: unknown, headers?: Record<string, string>) => call("PUT", url, body, headers),
      del: (url: string, headers?: Record<string, string>) => call("DELETE", url, undefined, headers),
      /** A request with an arbitrary Cookie header (expired, forged...). */
      withCookie: (url: string, cookieHeader: string) =>
        app.inject({ method: "GET", url, headers: { cookie: cookieHeader } }).then((r) => ({
          status: r.statusCode,
          body: r.body ? r.json() : null,
        })),
    };
  }

  return {
    ...client(ADMIN),
    as: (person: Person) => client(person),
    anonymous: () => client(null),
    app,
    async close() {
      await app.close();
      await pool.end();
      await ownerPool.end();
    },
  };
}

// The tests run as the API's limited user, which cannot truncate: emptying the tables is done as the owner.
const ownerPool = new pg.Pool({ connectionString: testOwnerUrl });

/** Many rows for one insert: `($1, $2), ($3, $4)` and their values. */
const values = (rows: unknown[][]) => {
  const params = rows.flat();
  const width = rows[0]!.length;
  return { text: rows.map((_, i) => `(${Array.from({ length: width }, (_, j) => `$${i * width + j + 1}`).join(", ")})`).join(", "), params };
};

/** Empties everything a test can create, keeping the seed (season, areas, team fund) and the users. */
/** Puts back the lists and the switches of the Settings page as they start (a test may have changed them). */
async function restoreSettings() {
  const d = LOOKUP_DEFAULTS;
  await ownerPool.query("truncate table category, category_field, vat_rate, unit, location, setting restart identity cascade");
  const categories = values(d.categories.map((c, i) => [c.name, i + 1]));
  await ownerPool.query(`insert into category (name, position) values ${categories.text}`, categories.params);
  const fields = values([
    ...d.categories.flatMap((c, i) => c.fields.map((f) => [i + 1, f])),
    ...d.uncategorizedFields.map((f) => [null, f]),
  ]);
  await ownerPool.query(`insert into category_field (category_id, field) values ${fields.text}`, fields.params);
  const rates = values(d.vatRates.map((r) => [r]));
  await ownerPool.query(`insert into vat_rate (rate) values ${rates.text}`, rates.params);
  // the units of pieces take no decimals, as migration 0051 says
  const units = values(d.units.map((u) => [u, ["pcs", "set", "box"].includes(u)]));
  await ownerPool.query(`insert into unit (name, whole) values ${units.text}`, units.params);
  const places = values(d.locations.map((l, i) => [l.code, l.room, l.shelf, l.level, i + 1]));
  await ownerPool.query(`insert into location (code, room, shelf, level, position) values ${places.text}`, places.params);
  // the priorities and their colours, as migration 0046 writes them
  await ownerPool.query("truncate table priority, label restart identity cascade");
  const priorities = values(PRIORITY_DEFAULTS.map((name, i) => [name, i + 1]));
  await ownerPool.query(`insert into priority (name, position) values ${priorities.text}`, priorities.params);
  await ownerPool.query("insert into label (kind, key, color) values ('priority', '1', 'red'), ('priority', '2', 'amber'), ('priority', '3', 'green')");
  const s = d.settings;
  await ownerPool.query(
    "insert into setting (id, variance_threshold, vat_base_when_total_sponsor, inflow_vat_rate, bank_compare_summary, bank_compare_timeline) values (1, $1, $2, $3, $4, $5)",
    [s.varianceThreshold, s.vatBaseWhenTotalSponsor, s.inflowVatRate, s.bankCompare.summary, s.bankCompare.timeline],
  );
}

export async function resetData() {
  // the register's lists first: the categories of the budget point to them (their default Voce), so emptying them
  // takes the categories along (truncate ... cascade); the settings are put back right after
  await ownerPool.query("truncate table cash_entry, cash_opening, cash_category, cash_method, cash_year, cash_account restart identity cascade");
  for (const [index, c] of CASH_CATEGORIES.entries()) {
    await ownerPool.query("insert into cash_category (name, position, sponsorship, scope) values ($1, $2, $3, $4)", [c.name, index + 1, c.sponsorship, c.scope]);
  }
  for (const [index, m] of CASH_METHODS.entries()) await ownerPool.query("insert into cash_method (name, position) values ($1, $2)", [m.name, index + 1]);
  for (const [index, a] of CASH_ACCOUNTS.entries()) {
    await ownerPool.query("insert into cash_account (key, name, position, in_total) values ($1, $2, $3, $4)", [a.key, a.name, index + 1, a.inTotal]);
  }
  await restoreSettings(); // its history rows go with the truncate below
  // the colours of the sheet for the lists of the register, as migration 0049 writes them (after the settings, which empty the labels)
  const colours = [["account", CASH_ACCOUNTS], ["voce", CASH_CATEGORIES], ["cash-method", CASH_METHODS]] as const;
  const rows = values(colours.flatMap(([kind, list]) => list.map((entry: { color: string }, index: number) => [kind, String(index + 1), entry.color])));
  await ownerPool.query(`insert into label (kind, key, color) values ${rows.text}`, rows.params);
  await ownerPool.query(
    "truncate table line_figures, budget_line, project, fund_contract, team_inflow, bank_snapshot, supplier, audit_log, stock_movement, component_part, item_image, inventory_item, item_type, purchase_order restart identity cascade",
  );
  await db.delete(fund).where(eq(fund.kind, "external"));
  // the seasons a test added go, with their team fund; the seed season is put back as it starts,
  // and the history of all that goes too
  await ownerPool.query("delete from fund where season_id in (select id from season where name <> '2026-2027')");
  await ownerPool.query("delete from season where name <> '2026-2027'");
  await ownerPool.query("update season set car = 'Car 2026-2027', read_only = false where name = '2026-2027' and (car <> 'Car 2026-2027' or read_only)");
  // the registry: its tables take fields, views, records, links, files and webhooks along, and the two
  // one-row tables of settings, which start again empty
  await ownerPool.query("truncate table reg_table, api_token, app_secret, app_module restart identity cascade");
  await ownerPool.query("insert into reg_settings (id) values (1) on conflict do nothing");
  await ownerPool.query("insert into role_sync (id) values (1) on conflict do nothing");
  await ownerPool.query("truncate table audit_log restart identity");
}

type Client = Pick<ReturnType<typeof testApp>, "get" | "post" | "put">;

/** The id of the sponsor called `name` (any case): created as a virtual fund of 22% if it is new. */
export async function sponsorId(api: Client, name: string, extra: object = {}): Promise<number> {
  const existing = (await api.get("/api/budget/funds")).body.find((f: { name: string }) => f.name.toLowerCase() === name.toLowerCase());
  if (existing) return existing.id;
  const created = await api.post("/api/budget/funds", { name, vatRate: 22, ...extra });
  if (created.status !== 201) throw new Error(`Could not create the sponsor "${name}": ${JSON.stringify(created.body)}`);
  return created.body.id;
}

/** Sets the money of the sponsor `fundName` in a phase (default: the estimate); the sponsor is created first if it is new. */
export async function addContract(
  api: Client,
  body: { fundName: string; phase?: "estimate" | "actual"; amount?: string; inflowDate?: string | null },
) {
  const { fundName, phase = "estimate", ...rest } = body;
  return api.put(`/api/budget/funds/${await sponsorId(api, fundName)}/contracts/${phase}`, { amount: "1000", ...rest });
}
