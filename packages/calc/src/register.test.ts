import { describe, expect, it } from "vitest";
import { balancesAt, balancesAtEnd, balancesAtStart, matchRegister, normalizeText, registerTimeline, registerWindow, totalOf, type Opening, type RegisterEntry, type SheetEntry, type SiteEntry } from "./register";

/** The three accounts the register started with; the total counts the first two (the sheet leaves Paypal apart). */
const ACCOUNTS = ["cash", "bank", "paypal"];
const COUNTED = ["cash", "bank"];

let nextId = 1;
const entry = (on: string, account: RegisterEntry["account"], cents: number, extra: Partial<RegisterEntry> = {}): RegisterEntry => ({
  id: nextId++, on, description: "", categoryId: null, methodId: null, account, cents, invoiceChecked: false, sponsorship: false, ...extra,
});

describe("registerTimeline", () => {
  const openings: Opening[] = [{ year: 2026, account: "cash", cents: 38_500 }, { year: 2026, account: "bank", cents: 6_059_926 }];

  it("runs each account on its own, by day and then by order of entry, from the opening balances", () => {
    const entries = [entry("2026-01-08", "bank", -25), entry("2026-01-02", "bank", -851), entry("2026-01-08", "paypal", 2_800), entry("2026-01-08", "cash", 2_500)];
    const { rows } = registerTimeline(entries, openings, ACCOUNTS);
    expect(rows.map((r) => [r.entry.on, r.entry.account])).toEqual([["2026-01-02", "bank"], ["2026-01-08", "bank"], ["2026-01-08", "paypal"], ["2026-01-08", "cash"]]);
    expect(rows.at(-1)!.balances).toEqual({ cash: 41_000, bank: 6_059_050, paypal: 2_800 });
    expect(totalOf(rows.at(-1)!.balances, COUNTED)).toBe(41_000 + 6_059_050); // Paypal stays apart
  });

  it("a year starts where the one before ended; an opening typed for an account replaces that account's carry-over only", () => {
    const entries = [entry("2025-06-01", "bank", 1_000), entry("2025-06-01", "cash", 500), entry("2026-02-01", "bank", -100)];
    const { years } = registerTimeline(entries, [{ year: 2025, account: "bank", cents: 10_000 }, { year: 2026, account: "cash", cents: 0 }], ACCOUNTS);
    expect(years.get(2025)).toEqual({ carried: null, opening: { cash: 0, bank: 10_000, paypal: 0 }, closing: { cash: 500, bank: 11_000, paypal: 0 } });
    expect(years.get(2026)).toEqual({ carried: { cash: 500, bank: 11_000, paypal: 0 }, opening: { cash: 0, bank: 11_000, paypal: 0 }, closing: { cash: 0, bank: 10_900, paypal: 0 } });
  });

  it("has nothing for no movements and no openings", () => {
    expect(registerTimeline([], [], ACCOUNTS).rows).toEqual([]);
  });
});

describe("a stretch of the register (a calendar year or a season)", () => {
  // invented movements: two seasons and the 1 January between them
  const entries = [
    entry("2025-06-10", "bank", 2_000),
    entry("2025-09-01", "bank", -300),
    entry("2025-11-20", "cash", 700),
    entry("2026-01-01", "bank", -50),
    entry("2026-03-15", "bank", 1_200),
    entry("2026-08-31", "cash", -100),
    entry("2026-09-01", "bank", -400),
  ];
  const opened: Opening[] = [{ year: 2025, account: "bank", cents: 10_000 }];
  const timeline = registerTimeline(entries, opened, ACCOUNTS);
  const balanceOf = (rows: { entry: RegisterEntry; balances: object }[], id: number) => rows.find((r) => r.entry.id === id)?.balances;

  it("for a calendar year gives what the year starts and ends with, and its movements, as the years of the timeline", () => {
    for (const year of [2025, 2026]) {
      const window = registerWindow(timeline, `${year}-01-01`, `${year}-12-31`);
      expect(window.opening).toEqual(timeline.years.get(year)!.opening);
      expect(window.closing).toEqual(timeline.years.get(year)!.closing);
      expect(window.rows).toEqual(timeline.rows.filter((r) => r.entry.on.startsWith(String(year))));
    }
  });

  it("for a season starts with the balance of 31 August, and every movement keeps the balances it has in its calendar year", () => {
    const season = registerWindow(timeline, "2025-09-01", "2026-08-31");
    expect(season.opening).toEqual(balancesAtEnd(timeline, "2025-08-31"));
    expect(season.opening).toEqual({ cash: 0, bank: 12_000, paypal: 0 });
    expect(season.rows.map((r) => r.entry.on)).toEqual(["2025-09-01", "2025-11-20", "2026-01-01", "2026-03-15", "2026-08-31"]);
    const year = registerWindow(timeline, "2026-01-01", "2026-12-31");
    for (const r of season.rows.filter((x) => x.entry.on >= "2026-01-01")) expect(r.balances).toEqual(balanceOf(year.rows, r.entry.id));
    expect(season.closing).toEqual({ cash: 600, bank: 12_850, paypal: 0 });
  });

  it("starts from an opening typed for 1 January inside a season, not from the carry-over", () => {
    const typed = registerTimeline(entries, [...opened, { year: 2026, account: "bank", cents: 5_000 }], ACCOUNTS);
    const season = registerWindow(typed, "2025-09-01", "2026-08-31");
    expect(season.closing).toEqual({ cash: 600, bank: 6_150, paypal: 0 }); // 5.000 - 50 + 1.200
    expect(balancesAtStart(typed, "2026-01-01")).toEqual({ cash: 700, bank: 5_000, paypal: 0 });
    expect(balancesAtEnd(typed, "2025-12-31")).toEqual({ cash: 700, bank: 11_700, paypal: 0 });
  });

  it("starts at zero in a year with nothing before it, and counts the opening of 1 January of the next year", () => {
    const later = registerTimeline([entry("2026-02-01", "cash", 100)], [{ year: 2026, account: "cash", cents: 1_000 }], ACCOUNTS);
    const season = registerWindow(later, "2025-09-01", "2026-08-31");
    expect(season.opening).toEqual({ cash: 0, bank: 0, paypal: 0 });
    expect(season.closing).toEqual({ cash: 1_100, bank: 0, paypal: 0 });
  });

  it("sees an opening typed in a year without movements, inside the window", () => {
    const quiet = registerTimeline([entry("2025-10-01", "bank", 100)], [{ year: 2026, account: "bank", cents: 900 }], ACCOUNTS);
    expect(registerWindow(quiet, "2025-09-01", "2026-08-31").closing).toEqual({ cash: 0, bank: 900, paypal: 0 });
    // a year the timeline does not have carries the last one before it
    expect(balancesAtEnd(quiet, "2028-05-01")).toEqual({ cash: 0, bank: 900, paypal: 0 });
    expect(balancesAtStart(quiet, "2028-01-01")).toEqual({ cash: 0, bank: 900, paypal: 0 });
  });

  it("knows what each year carried from the one before, skipping the years without anything", () => {
    const { years } = registerTimeline([entry("2023-05-01", "cash", 300), entry("2026-02-01", "cash", 5)], [{ year: 2026, account: "cash", cents: 50 }], ACCOUNTS);
    expect(years.get(2023)!.carried).toBeNull();
    expect(years.get(2026)!.carried).toEqual({ cash: 300, bank: 0, paypal: 0 });
    expect(years.get(2026)!.opening).toEqual({ cash: 50, bank: 0, paypal: 0 });
  });

  it("counts the movements of a day at its end, not at its start", () => {
    expect(balancesAtStart(timeline, "2026-03-15")).toEqual({ cash: 700, bank: 11_650, paypal: 0 });
    expect(balancesAtEnd(timeline, "2026-03-15")).toEqual({ cash: 700, bank: 12_850, paypal: 0 });
  });
});

describe("balancesAt", () => {
  const entries = [entry("2026-01-05", "bank", 1_000), entry("2026-03-01", "bank", -300), entry("2026-03-01", "cash", 50)];
  const openings: Opening[] = [{ year: 2026, account: "bank", cents: 5_000 }];

  it("is what the accounts held at the end of the day, movements of that day included", () => {
    expect(balancesAt(entries, openings, "2026-01-04", ACCOUNTS)).toEqual({ cash: 0, bank: 5_000, paypal: 0 });
    expect(balancesAt(entries, openings, "2026-03-01", ACCOUNTS)).toEqual({ cash: 50, bank: 5_700, paypal: 0 });
    expect(balancesAt(entries, openings, "2030-01-01", ACCOUNTS)).toEqual({ cash: 50, bank: 5_700, paypal: 0 });
  });

  it("is null when the register cannot say, so a BANK written by hand stays in charge: before its first opening balance, or with none", () => {
    expect(balancesAt(entries, openings, "2025-12-31", ACCOUNTS)).toBeNull();
    expect(balancesAt([], [], "2026-01-01", ACCOUNTS)).toBeNull();
    expect(balancesAt(entries, [], "2026-06-01", ACCOUNTS)).toBeNull(); // movements with no opening balance are not a balance
    expect(balancesAt([entry("2025-05-18", "bank", -999), ...entries], openings, "2025-12-31", ACCOUNTS)).toBeNull(); // a stray movement of the year before
    expect(balancesAt([], openings, "2026-01-01", ACCOUNTS)).toEqual({ cash: 0, bank: 5_000, paypal: 0 });
  });
});

describe("an account added to the register (docs/registro-di-cassa.md, §4.1)", () => {
  const FOUR = [...ACCOUNTS, "satispay"];
  const entries = [entry("2025-03-01", "bank", 1_000), entry("2026-02-01", "satispay", 400), entry("2026-02-02", "bank", -100)];
  const openings: Opening[] = [{ year: 2025, account: "bank", cents: 2_000 }, { year: 2026, account: "satispay", cents: 50 }];

  it("is in every balance, with 0 while it has nothing, and does not change the others", () => {
    const { years, rows } = registerTimeline(entries, openings, FOUR);
    expect(years.get(2025)!.closing).toEqual({ cash: 0, bank: 3_000, paypal: 0, satispay: 0 });
    // its opening typed for a year halfway through the history, the others carry over
    expect(years.get(2026)!.opening).toEqual({ cash: 0, bank: 3_000, paypal: 0, satispay: 50 });
    expect(rows.at(-1)!.balances).toEqual({ cash: 0, bank: 2_900, paypal: 0, satispay: 450 });
    const three = registerTimeline(entries.filter((e) => e.account !== "satispay"), openings.filter((o) => o.account !== "satispay"), ACCOUNTS);
    expect(three.years.get(2026)!.closing).toEqual({ cash: 0, bank: 2_900, paypal: 0 });
  });

  it("counts in the total only when it is one of the accounts that count", () => {
    const last = registerTimeline(entries, openings, FOUR).rows.at(-1)!.balances;
    expect(totalOf(last, COUNTED)).toBe(2_900);
    expect(totalOf(last, [...COUNTED, "satispay"])).toBe(3_350);
    expect(totalOf(last, [])).toBe(0);
  });

  it("starts the windows and the days with no movement at 0 too", () => {
    const timeline = registerTimeline(entries, openings, FOUR);
    expect(registerWindow(timeline, "2024-09-01", "2025-02-28").opening).toEqual({ cash: 0, bank: 0, paypal: 0, satispay: 0 });
    expect(balancesAt(entries, openings, "2025-12-31", FOUR)).toEqual({ cash: 0, bank: 3_000, paypal: 0, satispay: 0 });
    expect(balancesAt(entries, [], "2026-06-01", FOUR)).toBeNull();
  });
});

describe("normalizeText", () => {
  it("ignores case, extra spaces and the kind of apostrophe", () => {
    expect(normalizeText("  Entrate  da ATTIVITA’ commerciali ")).toBe(normalizeText("entrate da attivita' commerciali"));
    expect(normalizeText(null)).toBe("");
  });
});

describe("matchRegister", () => {
  let row = 5;
  const sheet = (on: string, account: SheetEntry["account"], cents: number, description: string, extra: Partial<SheetEntry> = {}): SheetEntry => ({
    row: row++, on, description, category: null, method: null, account, cents, invoiceChecked: false, ...extra,
  });
  const site = (id: number, on: string, account: SiteEntry["account"], cents: number, description: string, extra: Partial<SiteEntry> = {}): SiteEntry => ({
    id, on, description, category: null, method: null, account, cents, invoiceChecked: false, ...extra,
  });

  it("knows what is already there, what is new, what differs and what only the site has", () => {
    row = 5;
    const rows = [
      sheet("2026-01-02", "bank", -851, "Bollo"), // same
      sheet("2026-01-08", "bank", -10_085, "Provini"), // same day, account and amount, another text
      sheet("2026-01-09", "cash", 2_500, "Felpa"), // new
    ];
    const entries = [site(1, "2026-01-02", "bank", -851, "bollo "), site(2, "2026-01-08", "bank", -10_085, "Provini per prova"), site(3, "2026-01-20", "bank", 100, "Only here")];
    expect(matchRegister(rows, entries)).toEqual({
      same: 1,
      changed: [{ row: 6, entryId: 2, fields: ["description"] }],
      added: [7],
      onlySite: [3],
    });
  });

  it("counts repetitions: two identical fees on a day are two movements, and a third in the sheet is new", () => {
    row = 5;
    const fee = (extra = {}) => sheet("2026-01-13", "bank", -25, "Commissione sepa", extra);
    expect(matchRegister([fee(), fee()], [site(1, "2026-01-13", "bank", -25, "Commissione sepa"), site(2, "2026-01-13", "bank", -25, "Commissione sepa")])).toMatchObject({ same: 2, added: [], onlySite: [] });
    row = 5;
    expect(matchRegister([fee(), fee(), fee()], [site(1, "2026-01-13", "bank", -25, "Commissione sepa"), site(2, "2026-01-13", "bank", -25, "Commissione sepa")])).toMatchObject({ same: 2, added: [7] });
    row = 5;
    expect(matchRegister([fee()], [site(1, "2026-01-13", "bank", -25, "Commissione sepa"), site(2, "2026-01-13", "bank", -25, "Commissione sepa")])).toMatchObject({ same: 1, onlySite: [2] });
  });

  it("a different Voce, method or invoice box makes the movement 'changed', not new", () => {
    row = 5;
    const rows = [sheet("2026-02-01", "bank", -500, "Acquisto", { category: "1.1 Attrezzature", method: "Paypal", invoiceChecked: true })];
    const entries = [site(9, "2026-02-01", "bank", -500, "Acquisto", { category: "1.4 Altro", method: "Paypal", invoiceChecked: false })];
    expect(matchRegister(rows, entries)).toEqual({ same: 0, changed: [{ row: 5, entryId: 9, fields: ["category", "invoiceChecked"] }], added: [], onlySite: [] });
  });

  it("running it twice over what it added finds nothing new (the import can be repeated)", () => {
    row = 5;
    const rows = [sheet("2026-02-01", "cash", 100, "A"), sheet("2026-02-02", "bank", -50, "B", { category: "7.1 Commissioni" })];
    const added = rows.map((r, i) => site(i + 1, r.on, r.account, r.cents, r.description, { category: r.category }));
    expect(matchRegister(rows, added)).toEqual({ same: 2, changed: [], added: [], onlySite: [] });
  });
});
