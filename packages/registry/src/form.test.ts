import { describe, expect, it } from "vitest";
import { openRegistry } from "./compute";
import { offeredRecords, planSubmission, validationError, type FormEnv } from "./form";
import { field, teamRegistry } from "./testing";
import type { FormConfig, FormField } from "./types";

// What a form writes, case by case: the special values by the kind of field, the checks of an answer, the defaults of a new record,
// the required fields it does not ask, the records a link offers. Written from what the mutation testing found unchecked.
const { snapshot, f, PEOPLE, CERTS } = teamRegistry();
const reg = openRegistry(snapshot);
const anonymous: FormEnv = { viewer: { userId: null, email: null, isAdmin: false, personId: null, groups: [] }, today: "2026-11-21", now: "2026-11-21T09:30:00.000Z" };
const luca: FormEnv = { ...anonymous, viewer: { userId: 5, email: "luca.verdi@team.test", isAdmin: false, personId: 11, groups: [1] } };

describe("values a form sets by itself", () => {
  const at = field(CERTS, "At", "datetime");
  const by = field(CERTS, "By", "user");
  const mail = field(CERTS, "Mail", "email");
  const snap = { ...snapshot, fields: [...snapshot.fields, at, by, mail] };
  const set = (fieldId: number, value: unknown, who = luca) => {
    const form: FormConfig = { access: { kind: "members" }, mode: "create", fields: [{ fieldId: f.certDate.id }], set: [{ fieldId, value }] };
    const plan = planSubmission(snap, reg.table(CERTS)!, form, { [f.certDate.id]: "2026-11-01" }, null, who);
    return plan.ok ? plan.changes[fieldId] : plan.errors;
  };

  it.each<[string, number, unknown, unknown]>([
    ["today in a day", f.certDate.id, "today", "2026-11-21"],
    ["today in a moment", at.id, "today", "2026-11-21T09:30:00.000Z"],
    ["now in a moment", at.id, "now", "2026-11-21T09:30:00.000Z"],
    ["now in a day", f.certDate.id, "now", "2026-11-21"],
    ["@me in a link to the people", f.member.id, "@me", [11]],
    ["@me in a person of the ERP", by.id, "@me", [5]],
    ["@me in an email", mail.id, "@me", "luca.verdi@team.test"],
    ["a fixed value", f.certType.id, "Fire", "Fire"],
  ])("%s", (_name, fieldId, value, expected) => expect(set(fieldId, value)).toEqual(expected));

  it("@me of nobody signed in is nothing", () => {
    expect(set(f.member.id, "@me", anonymous)).toBeNull();
    expect(set(by.id, "@me", anonymous)).toBeNull();
  });

  it("a value that does not fit its field is said, a worked-out field is skipped", () => {
    expect(set(f.certType.id, "Water")).toEqual([{ fieldId: f.certType.id, message: 'Type: "Water" is not one of the choices' }]);
    expect(set(f.expiry.id, "x")).toBeUndefined();
  });
});

describe("the checks of an answer", () => {
  const text = field(PEOPLE, "T", "text");
  const num = field(PEOPLE, "N", "number");
  const day = field(PEOPLE, "D", "date");
  const q = (validate: FormField["validate"], label?: string): FormField => ({ fieldId: 1, validate, ...(label ? { label } : {}) });

  it.each<[string, FormField, typeof text, unknown, string | null]>([
    ["long enough", q({ minLength: 2 }), text, "ab", null],
    ["too short", q({ minLength: 3 }), text, "ab", "T: at least 3 characters"],
    ["short enough", q({ maxLength: 2 }), text, "ab", null],
    ["too long", q({ maxLength: 1 }), text, "ab", "T: at most 1 characters"],
    ["with its own message", q({ maxLength: 1, message: "Keep it short" }), text, "ab", "Keep it short"],
    ["with the label of the question", q({ maxLength: 1 }, "Your text"), text, "ab", "Your text: at most 1 characters"],
    ["a pattern that fits", q({ pattern: "^\\d+$" }), text, "123", null],
    ["a pattern that does not", q({ pattern: "^\\d+$" }), text, "12a", "T: not in the expected form"],
    ["a broken pattern is no check", q({ pattern: "(" }), text, "x", null],
    ["a number at the minimum", q({ min: 3 }), num, 3, null],
    ["a number under it", q({ min: 3 }), num, 2, "T: at least 3"],
    ["a number at the maximum", q({ max: 3 }), num, 3, null],
    ["a number over it", q({ max: 3 }), num, 4, "T: at most 3"],
    ["a day from today", q({ min: "today" }), day, "2026-11-21", null],
    ["a day before today", q({ min: "today" }), day, "2026-11-20", "T: at least 2026-11-21"],
    ["a day up to a date", q({ max: "2026-12-31" }), day, "2026-12-31", null],
    ["a day after it", q({ max: "2026-12-31" }), day, "2027-01-01", "T: at most 2026-12-31"],
    ["a moment on the last day", q({ max: "2026-12-31" }), day, "2026-12-31T23:00:00Z", null],
    ["an empty answer is no check", q({ minLength: 5 }), text, "", null],
  ])("%s", (_name, question, fieldDef, value, expected) => expect(validationError(question, fieldDef, value, "2026-11-21")).toBe(expected?.replace(/^T:/, `${question.label ?? fieldDef.name}:`) ?? null));
});

describe("a new record from a form", () => {
  it("gets the defaults of the fields not asked, and must have the required ones, even if not asked", () => {
    const since = field(PEOPLE, "Since", "date", { default: "today" });
    const required = field(PEOPLE, "Must", "text", {}, { required: true });
    const snap = { ...snapshot, fields: [...snapshot.fields, since, required] };
    const form: FormConfig = { access: { kind: "public" }, mode: "create", fields: [{ fieldId: f.name.id }] };
    const missing = planSubmission(snap, reg.table(PEOPLE)!, form, { [f.name.id]: "Ada" }, null, anonymous);
    expect(missing).toEqual({ ok: false, errors: [{ fieldId: required.id, message: "Must is required" }] });
    const asked = { ...form, fields: [...form.fields, { fieldId: required.id }] };
    const plan = planSubmission(snap, reg.table(PEOPLE)!, asked, { [f.name.id]: "Ada", [required.id]: "x" }, null, anonymous);
    // the default is not written by the form (the API puts it when the record is made): it only counts for what is required
    expect(plan).toEqual({ ok: true, changes: { [f.name.id]: "Ada", [required.id]: "x" } });
  });

  it("a question on a worked-out field or a field that is gone is not asked", () => {
    const form: FormConfig = { access: { kind: "public" }, mode: "create", fields: [{ fieldId: f.name.id }, { fieldId: f.fullName.id }, { fieldId: 99_999 }] };
    expect(planSubmission(snapshot, reg.table(PEOPLE)!, form, { [f.name.id]: "Ada", [f.fullName.id]: "x", 99999: "y" }, null, anonymous)).toEqual({ ok: true, changes: { [f.name.id]: "Ada" } });
  });

  it("a required file is not checked here: the files come with the request", () => {
    const cv = field(PEOPLE, "CV", "attachment", {}, { required: true });
    const form: FormConfig = { access: { kind: "public" }, mode: "create", fields: [{ fieldId: f.name.id }, { fieldId: cv.id, required: true }] };
    expect(planSubmission({ ...snapshot, fields: [...snapshot.fields, cv] }, reg.table(PEOPLE)!, form, { [f.name.id]: "Ada" }, null, anonymous).ok).toBe(true);
  });
});

describe("the records a link offers", () => {
  it("the ones of the view that limits the field, or all", () => {
    const env = { today: "2026-11-21", peopleTableId: PEOPLE };
    const limited = { ...f.member, options: { ...f.member.options, limitViewId: 1 } }; // Current Members: In trial, Active Member
    const r = openRegistry({ ...snapshot, fields: snapshot.fields.map((x) => (x.id === f.member.id ? limited : x)) });
    expect(offeredRecords(r, { fieldId: f.member.id }, limited, null, env).map((x) => x.id)).toEqual([10, 11]);
    expect(offeredRecords(r, { fieldId: f.member.id }, f.member, null, env).map((x) => x.id)).toEqual([10, 11, 12, 13]);
    expect(offeredRecords(r, { fieldId: f.member.id }, { ...f.member, options: { ...f.member.options, limitViewId: 999 } }, null, env).map((x) => x.id)).toEqual([10, 11, 12, 13]);
  });
});
