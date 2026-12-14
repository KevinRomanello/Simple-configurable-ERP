import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { recordPermission, tablePermission, viewerFor } from "./access";
import { openRegistry } from "./compute";
import { parseCsv, toCsv } from "./csv";
import { matches } from "./filter";
import { slowPattern } from "./pattern";
import { teamRegistry } from "./testing";
import { isComputed, type AccessLevel, type AccessRule, type Condition, type Filter } from "./types";
import { normalizeValue } from "./values";

// Rules that hold for every input, checked on hundreds of generated ones (fast-check, docs/collaudo.md, «Le prove con input
// generati»). When one breaks, fast-check shrinks it to the smallest input that breaks it and prints it.

const { snapshot, f, PEOPLE } = teamRegistry();

describe("CSV, for any cells", () => {
  it("what is exported comes back the same when it is imported", () => {
    // a cell that a spreadsheet would run as a formula is written with a ' in front on purpose (csv.ts): left out here
    const cell = fc.string({ unit: fc.constantFrom("a", "B", "1", " ", ",", '"', "\n", "\r\n", "é", ";", "'") }).filter((c) => !/^[=+\-@\t\r]/.test(c));
    const rows = fc.array(fc.array(cell, { minLength: 1, maxLength: 5 }), { minLength: 1, maxLength: 5 });
    fc.assert(
      fc.property(rows, (rs) => {
        // empty lines at the end are not rows (a file often ends with one)
        const kept = [...rs];
        while (kept.length > 0 && kept[kept.length - 1]!.every((c) => c === "")) kept.pop();
        expect(parseCsv(toCsv(rs))).toEqual(kept);
      }),
    );
  });
});

describe("values, for anything typed", () => {
  const fields = [f.name, f.uniEmail, f.phone, f.entry, f.state, f.roles, f.determination, f.privacy, f.validity, f.cf];
  const raw = fc.oneof(fc.string({ maxLength: 30 }), fc.integer(), fc.double({ noNaN: true }), fc.boolean(), fc.array(fc.string({ maxLength: 10 }), { maxLength: 3 }), fc.constant(null), fc.constantFrom("Active Member", "CT", "2026-02-30", "+39 333 1234567", "  Mario  rossi "));

  it("a value already cleaned does not change when it is cleaned again", () => {
    fc.assert(
      fc.property(fc.constantFrom(...fields), raw, (field, value) => {
        const first = normalizeValue(field, value);
        if (!first.ok) return;
        const again = normalizeValue(field, first.value);
        expect(again).toEqual(first);
      }),
      { numRuns: 1000 },
    );
  });
});

describe("permissions, for any rules", () => {
  const ids = snapshot.fields.filter((x) => x.tableId === PEOPLE).map((x) => x.id);
  const rule: fc.Arbitrary<AccessRule> = fc.record(
    {
      who: fc.oneof(fc.constant({ kind: "everyone" as const }), fc.constantFrom(1, 2, 3).map((groupId) => ({ kind: "group" as const, groupId })), fc.constant({ kind: "self" as const })),
      level: fc.constantFrom<AccessLevel>("read", "edit", "manage"),
      hidden: fc.subarray(ids),
      readOnly: fc.subarray(ids),
      where: fc.constantFrom("Active Member", "In trial", "Waiting").map((value): Filter => ({ join: "and", items: [{ field: f.state.id, op: "eq", value }] })),
    },
    { requiredKeys: ["who", "level"] },
  );
  const RANK = { read: 1, edit: 2, manage: 3 };
  const rank = (level: AccessLevel | null) => (level ? RANK[level] : 0);
  const emails = ["anna.bianchi@team.test", "luca.verdi@team.test", "sara.neri@team.test", "marco.gialli@team.test", "stranger@else.test"];

  it("a field one may change is always one they see and never a worked-out one, and a record gives at least what the table gives", () => {
    fc.assert(
      fc.property(fc.array(rule, { maxLength: 4 }), fc.constantFrom(...emails), (rules, email) => {
        const reg = openRegistry({ ...snapshot, tables: snapshot.tables.map((t) => (t.id === PEOPLE ? { ...t, access: rules } : t)) });
        const table = reg.table(PEOPLE)!;
        const viewer = viewerFor(reg, { id: 5, email, isAdmin: false });
        const whole = tablePermission(reg, table, viewer);
        for (const record of reg.recordsOf(PEOPLE)) {
          const p = recordPermission(reg, table, record, viewer);
          for (const id of p.writable) {
            expect(p.visible.has(id)).toBe(true);
            expect(isComputed(reg.field(id)!.type)).toBe(false);
          }
          if (p.level === null) expect(p.visible.size).toBe(0);
          expect(rank(p.level)).toBeGreaterThanOrEqual(rank(whole.level));
          // only a rule on the whole table may manage it
          if (p.level === "manage") expect(whole.level).toBe("manage");
        }
      }),
      { numRuns: 300 },
    );
  });
});

describe("filters, for any conditions", () => {
  const reg = openRegistry(snapshot);
  const env = { today: snapshot.today, peopleTableId: PEOPLE, me: { email: null, personId: null } };
  const condition: fc.Arbitrary<Condition> = fc.oneof(
    fc.record({ field: fc.constant(f.name.id), op: fc.constantFrom("eq", "neq", "contains", "notContains", "startsWith", "endsWith", "empty", "notEmpty" as const), value: fc.constantFrom("Anna", "a", "", "Luca", "x") }),
    fc.record({ field: fc.constant(f.state.id), op: fc.constantFrom("eq", "neq", "anyOf", "noneOf", "empty", "notEmpty" as const), value: fc.constantFrom("Active Member", ["In trial", "Waiting"], "Alumno") }),
    fc.record({ field: fc.constant(f.roles.id), op: fc.constantFrom("anyOf", "allOf", "noneOf", "notAllOf", "empty" as const), value: fc.constantFrom(["CT"], ["CT", "TL"], ["HR"]) }),
    fc.record({ field: fc.constant(f.determination.id), op: fc.constantFrom("lt", "lte", "gt", "gte", "eq", "empty" as const), value: fc.integer({ min: 0, max: 10 }) }),
    fc.record({ field: fc.constant(f.privacy.id), op: fc.constantFrom("checked", "notChecked" as const) }),
  );

  it("NOT gives the opposite of the same filter, on every record", () => {
    fc.assert(
      fc.property(fc.array(condition, { minLength: 1, maxLength: 3 }), fc.constantFrom("and", "or" as const), (items, join) => {
        const filter: Filter = { join, items };
        for (const record of reg.recordsOf(PEOPLE)) expect(matches(reg, record, { ...filter, not: true }, env)).toBe(!matches(reg, record, filter, env));
      }),
      { numRuns: 500 },
    );
  });
});

describe("patterns, for any pattern", () => {
  // made from a small grammar (atoms, repetitions, groups, choices, anchors): plain random text hardly ever builds the dangerous
  // shapes, this does (without slowPattern it finds one such as "(a|((a|a)+))$" in a few hundred tries)
  const q = fc.constantFrom("", "", "+", "*", "?", "{2,}", "{1,3}");
  const atom = fc.constantFrom("a", "b", ".", "\\d", "[ab]", "a?");
  const { pattern } = fc.letrec((tie) => ({
    piece: fc.oneof(
      { depthSize: "small", withCrossShrink: true },
      fc.tuple(atom, q).map(([a, r]) => a + r),
      fc.tuple(tie("seq"), q, fc.boolean(), tie("seq")).map(([s, r, alt, s2]) => `(${alt ? `${s}|${s2}` : s})${r}`),
    ),
    seq: fc.array(tie("piece"), { minLength: 1, maxLength: 3 }).map((xs) => (xs as string[]).join("")),
    pattern: fc.tuple(fc.boolean(), tie("seq")).map(([anchor, s]) => `${anchor ? "^" : ""}${s as string}$`),
  }));
  // 20 characters: enough for an exponential pattern to take far more than 25 ms, short enough not to hang for minutes
  const texts = ["a".repeat(20) + "!", "ab".repeat(10) + "!", "1".repeat(20) + "!"];

  it("one judged safe never takes long, even on a text made to almost match", () => {
    fc.assert(
      fc.property(pattern, (source) => {
        if (slowPattern(source as string) !== null) return;
        let re: RegExp;
        try {
          re = new RegExp(source as string);
        } catch {
          return; // not a pattern at all: refused when the form is saved
        }
        for (const text of texts) {
          const start = Date.now();
          re.test(text);
          expect(Date.now() - start, `${source as string} on ${text}`).toBeLessThan(25);
        }
      }),
      { numRuns: 2000 },
    );
  });
});
