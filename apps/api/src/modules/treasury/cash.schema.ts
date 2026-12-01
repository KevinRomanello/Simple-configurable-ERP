import { CASH_SCOPES } from "@erp/calc";
import { z } from "zod";
import { decimal, id, isoDate, LIMITS, longText, shortText } from "../../core/validation";

// Input shapes of the register endpoints (docs/registro-di-cassa.md). An amount is always typed
// positive; `direction` says whether the money comes in or goes out.

/** The key of an account ("cash", "bank"…): the services check that it exists (accounts.service.ts). */
const account = shortText(40);
const direction = z.enum(["in", "out"]);
const amount = decimal(2, LIMITS.money).refine((value) => Number(value) > 0, "The amount must be above zero");
const text = longText.pipe(z.string().max(500));

export const createEntryInput = z.object({
  on: isoDate,
  description: text.default(""),
  categoryId: id.nullable().default(null),
  methodId: id.nullable().default(null),
  account,
  direction,
  amount,
  invoiceChecked: z.boolean().default(false),
  sponsorship: z.boolean().default(false),
});
export type CreateEntryInput = z.infer<typeof createEntryInput>;

export const updateEntryInput = z
  .object({
    on: isoDate,
    description: text,
    categoryId: id.nullable(),
    methodId: id.nullable(),
    account,
    direction,
    amount,
    invoiceChecked: z.boolean(),
    sponsorship: z.boolean(),
  })
  .partial();
export type UpdateEntryInput = z.infer<typeof updateEntryInput>;

/** An amount of money as typed for a balance: at most 2 decimals, signed. An opening balance can be negative. */
const balanceAmount = z
  .union([z.string().max(20), z.number()])
  .transform(String)
  .pipe(z.string().max(20).regex(/^-?\d{1,12}(\.\d{1,2})?$/, "Expected a number with at most 2 decimals"));

const registerYear = z.number().int().min(2000).max(2100);

export const openingInput = z.object({ year: registerYear, account, amount: balanceAmount.nullable() });

/** The period of the register or of the statement: a calendar year (`year`, default this one) or the season chosen in the site. */
export const registerQuery = z
  .object({ by: z.enum(["year", "season"]).default("year"), year: z.coerce.number().int().min(2000).max(2100).optional() })
  .refine((q) => q.by === "year" || q.year === undefined, { message: "A season is the one chosen in the site: it takes no year", path: ["year"] });

/** A year added to the register, with the balances of its 1 January for the accounts that have one (the others carry over). */
export const yearInput = z.object({ year: registerYear, openings: z.record(account, balanceAmount).optional() });
export const yearParam = z.object({ year: z.coerce.number().int().min(2000).max(2100) });

export const entryParam = z.object({ id });
export const listInput = z.object({ name: shortText(100), sponsorship: z.boolean().optional(), scope: z.enum(CASH_SCOPES).optional() });
export const updateListInput = z.object({ name: shortText(100), sponsorship: z.boolean(), scope: z.enum(CASH_SCOPES) }).partial();
export const orderInput = z.object({ ids: z.array(id).max(500) });
export const accountInput = z.object({ name: shortText(40), inTotal: z.boolean().optional() });
export const updateAccountInput = z.object({ name: shortText(40), inTotal: z.boolean(), closed: z.boolean() }).partial();

// --- the import of the sheet of the treasury ----------------------------------------------------------
// The browser reads the .xlsx and sends the rows it found; the API never opens the file.

const sheetRow = z.object({
  row: z.number().int().min(1).max(1_000_000),
  on: isoDate,
  description: z.string().max(2_000),
  category: z.string().max(200).nullable(),
  method: z.string().max(100).nullable(),
  invoiceChecked: z.boolean(),
  /** The title of the columns of its account in the sheet ("Cassa contanti"): the API finds the account by it. */
  account: z.string().max(200),
  cents: z.number().int().refine((n) => n !== 0 && Math.abs(n) <= LIMITS.money * 100, "The amount is out of range"),
});

/** The opening balance of each account of the sheet, by the title of its columns. */
const openingCents = z.record(z.string().max(200), z.number().int().min(-LIMITS.money * 100).max(LIMITS.money * 100));

export const sheetInput = z.object({
  sheetName: z.string().max(200),
  opening: z.object({ label: z.string().max(200).nullable(), cents: openingCents }).nullable(),
  rows: z.array(sheetRow).max(5_000),
});
export type SheetInput = z.infer<typeof sheetInput>;
export type SheetRowInput = SheetInput["rows"][number];

const importOptions = z.object({
  /** The year the sheet is for; without it, the one most of its rows are in. */
  year: z.number().int().min(2000).max(2100).optional(),
  /**
   * Rows dated in another year (a typo, most likely): `skip` leaves them out, `own` loads them in their
   * own year, `year` counts them in the year of the sheet (the same day and month).
   */
  outside: z.enum(["skip", "own", "year"]).default("skip"),
  /** For a title of the sheet that is no account of the register: the key of the account it is, or ":new" to create it. */
  accountMap: z.record(z.string().max(200), z.string().max(40)).default({}),
});
export const previewInput = sheetInput.and(importOptions);

/** Voci and methods the site does not have: by default they are created, or they are mapped to one it has. */
const mapTo = z.record(z.string().max(200), z.number().int().nullable());

export const applyInput = sheetInput.and(importOptions).and(
  z.object({
    mode: z.enum(["add", "replace"]),
    /** Replace only: the year typed again to confirm, because it deletes that year's movements. */
    confirmYear: z.number().int().optional(),
    /** Add only: also change the rows that are there with something written differently. */
    updateChanged: z.boolean().default(false),
    categoryMap: mapTo.default({}),
    methodMap: mapTo.default({}),
  }),
);
export type ApplyInput = z.infer<typeof applyInput>;
