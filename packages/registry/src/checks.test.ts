import { describe, expect, it } from "vitest";
import { fieldProblem } from "./checks";
import { field, teamRegistry } from "./testing";
import type { Field, FieldOptions, FieldType } from "./types";

// Whether a field can be saved as it is described, type by type: one right and one wrong description each, with the sentence
// that says why. Written from what the mutation testing found unchecked (docs/collaudo.md, «Quanto sono buone le prove»).
const { snapshot, f, PEOPLE, AREAS } = teamRegistry();
const problem = (type: FieldType, options: FieldOptions = {}, extra: Partial<Field> = {}) => fieldProblem(snapshot, field(PEOPLE, "New", type, options, extra));

describe("the description of a field", () => {
  it.each<[string, FieldType, FieldOptions, string | null, Partial<Field>?]>([
    ["a name", "text", {}, null],
    ["a name taken by another field", "text", {}, 'There is already a field called "name"', { name: "name" }],
    ["a name with braces", "text", {}, "A field name cannot contain { or }", { name: "a{b}" }],
    ["a worked-out field that is required", "formula", { expression: "1" }, "New is worked out: it cannot be required", { required: true }],
    ["a unique tick", "checkbox", {}, "A field of type checkbox cannot be unique", { unique: true }],
    ["a unique text", "text", {}, null, { unique: true }],
    ["a duration format", "duration", { durationFormat: "h:mm:ss" }, null],
    ["an unknown duration format", "duration", { durationFormat: "days" as never }, "Unknown duration format"],
    ["a text up to 1000", "text", { maxLength: 1000 }, null],
    ["a text over its limit", "text", { maxLength: 1001 }, "The maximum length is from 1 to 1000"],
    ["a text of 0", "text", { maxLength: 0 }, "The maximum length is from 1 to 1000"],
    ["a long text over its limit", "longtext", { maxLength: 100_001 }, "The maximum length is from 1 to 100000"],
    ["a length that is not whole", "text", { maxLength: 2.5 }, "The maximum length is from 1 to 1000"],
    ["6 decimals", "number", { precision: 6 }, null],
    ["7 decimals", "number", { precision: 7 }, "Decimals go from 0 to 6"],
    ["-1 decimals", "number", { precision: -1 }, "Decimals go from 0 to 6"],
    ["a minimum above the maximum", "number", { min: 5, max: 4 }, "The minimum is above the maximum"],
    ["a minimum equal to the maximum", "number", { min: 4, max: 4 }, null],
    ["a rating up to 10", "rating", { max: 10 }, null],
    ["a rating up to 11", "rating", { max: 11 }, "A rating goes up to 1–10"],
    ["a rating up to 0", "rating", { max: 0 }, "A rating goes up to 1–10"],
    ["a choice", "select", { choices: [{ name: "A" }] }, null],
    ["no choices", "select", { choices: [] }, "Add at least one choice"],
    ["a choice without a name", "multiselect", { choices: [{ name: " " }] }, "A choice needs a name of at most 100 characters"],
    ["a choice with a long name", "select", { choices: [{ name: "x".repeat(101) }] }, "A choice needs a name of at most 100 characters"],
    ["two choices with one name", "select", { choices: [{ name: "A" }, { name: " a " }] }, "Two choices have the same name"],
    ["501 choices", "select", { choices: Array.from({ length: 501 }, (_, i) => ({ name: `C${i}` })) }, "At most 500 choices"],
    ["a link to a table", "link", { tableId: AREAS }, null],
    ["a link to no table", "link", { tableId: 999 }, "Choose the table to link to"],
    ["a lookup", "lookup", { linkFieldId: f.area.id, fieldId: f.tag.id }, null],
    ["a lookup through a field that is not a link", "lookup", { linkFieldId: f.name.id, fieldId: f.tag.id }, "Choose a link field of this table"],
    ["a lookup of a field of another table", "lookup", { linkFieldId: f.area.id, fieldId: f.cf.id }, "Choose a field of the linked table"],
    ["a count needs no field", "rollup", { linkFieldId: f.certificates.id }, null],
    ["a sum needs a field", "rollup", { linkFieldId: f.certificates.id, fn: "sum" }, "Choose a field of the linked table"],
    ["an unknown summary", "rollup", { linkFieldId: f.certificates.id, fn: "median" as never, fieldId: f.validity.id }, "Unknown summary"],
    ["a formula", "formula", { expression: `{#${f.name.id}} & "!"` }, null],
    ["a formula that cannot be read", "formula", { expression: "1 +" }, "Formula: "],
    ["a formula with a field of another table", "formula", { expression: `{#${f.tag.id}}` }, `Formula: there is no field "#${f.tag.id}"`],
    ["a button that opens an address", "button", { url: `"https://x.test/" & {#${f.name.id}}` }, null],
    ["a button with a broken address", "button", { url: "(" }, "Formula: "],
    ["a code of a field", "qrcode", { fieldId: f.name.id }, null],
    ["a code of nothing", "qrcode", {}, "Choose the field of this table the code shows"],
    ["a code of a field of another table", "barcode", { fieldId: f.tag.id }, "Choose the field of this table the code shows"],
    ["a code of a tick", "qrcode", { fieldId: f.privacy.id }, null],
    ["a code of a code", "barcode", { fieldId: -1 }, "Choose the field of this table the code shows"],
    ["an unknown kind of barcode", "barcode", { fieldId: f.name.id, barcodeFormat: "QR" as never }, "Unknown kind of barcode"],
    ["files up to 50 MB", "attachment", { maxSizeMb: 50, maxFiles: 50 }, null],
    ["files over 50 MB", "attachment", { maxSizeMb: 51 }, "A file can be at most 50 MB"],
    ["files of 0 MB", "attachment", { maxSizeMb: 0 }, "A file can be at most 50 MB"],
    ["51 files", "attachment", { maxFiles: 51 }, "From 1 to 50 files"],
    ["no files", "attachment", { maxFiles: 0 }, "From 1 to 50 files"],
  ])("%s", (_name, type, options, expected, extra) => {
    const found = problem(type, options, extra);
    if (expected === null) expect(found).toBeNull();
    else expect(found).toContain(expected);
  });

  it("a code cannot show a file, a button or another code", () => {
    const pic = field(PEOPLE, "Pic", "attachment");
    const code = field(PEOPLE, "Code", "qrcode", { fieldId: f.name.id });
    const withThem = { ...snapshot, fields: [...snapshot.fields, pic, code] };
    expect(fieldProblem(withThem, field(PEOPLE, "Of a file", "barcode", { fieldId: pic.id }))).toBe("A code shows a value: not a file, a button or another code");
    expect(fieldProblem(withThem, field(PEOPLE, "Of a code", "qrcode", { fieldId: code.id }))).toBe("A code shows a value: not a file, a button or another code");
    expect(fieldProblem(withThem, { ...code, options: { fieldId: code.id } })).toBe("Choose the field of this table the code shows");
  });

  it("a formula that, through other formulas, uses itself is refused", () => {
    const a = field(PEOPLE, "A", "formula", { expression: "1" });
    const b = field(PEOPLE, "B", "formula", { expression: `{#${a.id}} + 1` });
    const loop = { ...a, options: { expression: `{#${b.id}} + 1` } };
    expect(fieldProblem({ ...snapshot, fields: [...snapshot.fields, a, b] }, loop)).toBe("Formula: it ends up using itself");
    expect(fieldProblem({ ...snapshot, fields: [...snapshot.fields, a, b] }, { ...a, options: { expression: `{#${f.name.id}}` } })).toBeNull();
  });
});
